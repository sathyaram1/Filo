// La cache delle risposte: un tetto per funzione (#1097.4) e uno in byte sopra tutti (#1258), fuori l'Aiuto e il
// correttore (chiavi mai uguali), in un file suo e non in storage.json; una lettura non scrive niente.
// Electron è finto (come in historyStore.test.mjs), il disco è vero.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-ai-cache-');
process.env.FILO_USER_DATA = userData;
const electronFinto = { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false } };
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

require(join(ROOT, 'src', 'shared', 'constants.js'));
const Storage = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
require(join(ROOT, 'src', 'main', 'shim', 'chrome-api.js'));
require(join(ROOT, 'src', 'main', 'services', 'aiCache.js'));
const C = globalThis.SN_AI_CACHE;
const { ACTIONS, AI_CACHE_MAX_PER_FUNZIONE: TETTO, AI_CACHE_MAX_BYTES, STORAGE_KEYS } = globalThis.SN_CONST;

const domanda = (i) => [{ role: 'user', content: `domanda ${i}` }];
const metti = (action, i, extra = {}) => C.set({ provider: 'openrouter', model: 'm', messages: domanda(`${action}-${i}`), text: `r${i}`, action, ...extra });
const leggi = (action, i) => C.get({ provider: 'openrouter', model: 'm', messages: domanda(`${action}-${i}`), action });
const voci = async () => Object.values(await C.esporta());
const fileCache = () => C.file();
const pesoFile = () => (existsSync(fileCache()) ? statSync(fileCache()).size : 0);
const storageJson = () => {
  Storage.flushSync();
  return JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8'));
};

beforeEach(async () => { await C.clear(); await chrome.storage.local.remove(STORAGE_KEYS.AI_CACHE); });

test('Aiuto e correttore della frase non entrano in cache, né ci leggono', async () => {
  await metti(ACTIONS.HELP, 1);
  await metti(ACTIONS.SPELLCHECK_SEMANTIC, 1);
  assert.equal((await voci()).length, 0);
  assert.equal(C.esclusa(ACTIONS.HELP), true);
  assert.equal(C.esclusa(ACTIONS.SPELLCHECK_SEMANTIC), true);
  assert.equal(C.esclusa(ACTIONS.EXPLAIN), false);
  await metti(ACTIONS.EXPLAIN, 1);
  assert.equal((await leggi(ACTIONS.EXPLAIN, 1)).text, 'r1');
});

test('una funzione dalle domande sempre nuove non butta fuori le spiegazioni già pagate', async () => {
  for (let i = 0; i < 5; i++) await metti(ACTIONS.EXPLAIN, i);
  for (let i = 0; i < TETTO + 30; i++) await metti(ACTIONS.TRANSLATE_SELECTION, i);
  for (let i = 0; i < 5; i++) assert.equal((await leggi(ACTIONS.EXPLAIN, i))?.text, `r${i}`, `spiegazione ${i}`);
  assert.equal((await voci()).filter((e) => e.action === ACTIONS.TRANSLATE_SELECTION).length, TETTO);
  // Dentro la stessa funzione esce la più vecchia.
  assert.equal(await leggi(ACTIONS.TRANSLATE_SELECTION, 0), null);
  assert.ok(await leggi(ACTIONS.TRANSLATE_SELECTION, TETTO + 29));
});

test('una lettura non scrive niente, ma l\'uso recente arriva sul disco con la scrittura dopo e resta dopo un riavvio', async () => {
  for (let i = 0; i < TETTO; i++) await metti(ACTIONS.EXPLAIN, i);
  assert.equal(await C.scritto(), true);
  const prima = statSync(fileCache());
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(await leggi(ACTIONS.EXPLAIN, 0));
  assert.ok(await leggi(ACTIONS.EXPLAIN, 0));
  await C.scritto();
  const dopo = statSync(fileCache());
  assert.deepEqual([dopo.size, dopo.mtimeMs], [prima.size, prima.mtimeMs], 'leggere non scrive');
  await metti(ACTIONS.EXPLAIN, 'nuova');
  await C.riapri();
  assert.ok(await leggi(ACTIONS.EXPLAIN, 0), 'la voce letta da poco resta');
  assert.equal(await leggi(ACTIONS.EXPLAIN, 1), null, 'esce quella usata meno di recente');
  assert.equal((await leggi(ACTIONS.EXPLAIN, 'nuova'))?.text, 'rnuova');
});

test('la cache di storage.json passa nel suo file all\'apertura, e storage.json non la tiene più', async () => {
  const k1 = await C.hashKey({ provider: 'openrouter', model: 'm', messages: domanda(`${ACTIONS.EXPLAIN}-1`) });
  const k2 = await C.hashKey({ provider: 'openrouter', model: 'm', messages: domanda(`${ACTIONS.EXPLAIN}-2`) });
  const ora = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEYS.AI_CACHE]: {
    [k1]: { text: 'r1', usage: {}, provider: 'openrouter', model: 'm', action: ACTIONS.EXPLAIN, ts: ora, lastUsed: ora },
    [k2]: { text: 'r2', usage: {}, provider: 'openrouter', model: 'm', action: ACTIONS.EXPLAIN, ts: ora, lastUsed: ora },
  } });
  await C.riapri();
  assert.equal((await leggi(ACTIONS.EXPLAIN, 1))?.text, 'r1');
  assert.equal((await leggi(ACTIONS.EXPLAIN, 2))?.text, 'r2');
  assert.equal(STORAGE_KEYS.AI_CACHE in storageJson(), false, 'storage.json non la tiene più');
  assert.match(readFileSync(fileCache(), 'utf8'), /"text":"r1"/);
  await C.riapri();
  assert.equal((await leggi(ACTIONS.EXPLAIN, 2))?.text, 'r2', 'dopo un altro riavvio c\'è ancora');
});

test('le voci scritte prima del tetto per funzione: una letta prende la sua funzione, una ferma da un mese se ne va', async () => {
  const vecchio = Date.now() - 31 * 24 * 3600 * 1000;
  const k1 = await C.hashKey({ provider: 'openrouter', model: 'm', messages: domanda('x') });
  const k2 = await C.hashKey({ provider: 'openrouter', model: 'm', messages: domanda('y') });
  await chrome.storage.local.set({ [STORAGE_KEYS.AI_CACHE]: {
    [k1]: { text: 'vecchia letta', provider: 'openrouter', model: 'm', ts: vecchio, lastUsed: vecchio },
    [k2]: { text: 'vecchia ferma', provider: 'openrouter', model: 'm', ts: vecchio, lastUsed: vecchio },
  } });
  await C.riapri();
  // All'apertura la ferma da un mese se ne va già; la letta resta perché la lettura arriva prima della scrittura.
  assert.equal((await C.get({ provider: 'openrouter', model: 'm', messages: domanda('x'), action: ACTIONS.EXPLAIN }))?.text, undefined);
});

test('una voce senza funzione letta prima che scada prende la funzione, anche dopo un riavvio', async () => {
  const quasi = Date.now() - 29 * 24 * 3600 * 1000;
  const k1 = await C.hashKey({ provider: 'openrouter', model: 'm', messages: domanda('x') });
  await chrome.storage.local.set({ [STORAGE_KEYS.AI_CACHE]: {
    [k1]: { text: 'vecchia letta', provider: 'openrouter', model: 'm', ts: quasi, lastUsed: quasi },
  } });
  await C.riapri();
  assert.equal((await C.get({ provider: 'openrouter', model: 'm', messages: domanda('x'), action: ACTIONS.EXPLAIN })).text, 'vecchia letta');
  await metti(ACTIONS.TRANSLATE_SELECTION, 1);
  await C.riapri();
  const mappa = await C.esporta();
  assert.equal(mappa[k1].action, ACTIONS.EXPLAIN);
  assert.ok(mappa[k1].lastUsed > quasi);
});

test('due risposte salvate nello stesso istante restano tutte e due', async () => {
  await Promise.all([metti(ACTIONS.EXPLAIN, 'a'), metti(ACTIONS.EXPLAIN, 'b'), metti(ACTIONS.TRANSLATE_SELECTION, 'c')]);
  assert.equal((await leggi(ACTIONS.EXPLAIN, 'a'))?.text, 'ra');
  assert.equal((await leggi(ACTIONS.EXPLAIN, 'b'))?.text, 'rb');
  assert.equal((await leggi(ACTIONS.TRANSLATE_SELECTION, 'c'))?.text, 'rc');
  await C.riapri();
  assert.equal((await leggi(ACTIONS.EXPLAIN, 'b'))?.text, 'rb');
});

test('riempita oltre il tetto totale, il file resta sotto il tetto e le risposte recenti restano', async () => {
  const funzioni = [ACTIONS.EXPLAIN, ACTIONS.TRANSLATE_SELECTION, ACTIONS.FILO_TAB_SUMMARY, ACTIONS.FILO_CHAT];
  const grande = 'x'.repeat(100 * 1024);
  const per = 100; // 4 × 100 × 100 KB = 40 MB, sopra i 32 del tetto e sotto il tetto per funzione
  let massimo = 0;
  for (let i = 0; i < per; i++) {
    for (const f of funzioni) await metti(f, i, { text: `${i}:${grande}` });
    await C.scritto();
    massimo = Math.max(massimo, pesoFile());
  }
  assert.ok(massimo <= AI_CACHE_MAX_BYTES, `il file è arrivato a ${massimo} byte`);
  for (const f of funzioni) {
    assert.ok((await leggi(f, per - 1))?.text.startsWith(`${per - 1}:`), `la più recente di ${f} c'è`);
    assert.equal(await leggi(f, 0), null, `la più vecchia di ${f} è uscita`);
  }
  await C.riapri();
  assert.ok((await leggi(funzioni[0], per - 1))?.text.startsWith(`${per - 1}:`), 'dopo un riavvio c\'è ancora');
  assert.ok(pesoFile() <= AI_CACHE_MAX_BYTES);
});

test('togliere le risposte di una chat le toglie dal file, non solo dalla memoria', async () => {
  await metti(ACTIONS.FILO_CHAT, 1, { text: 'segreto-della-chat' });
  await metti(ACTIONS.FILO_CHAT, 2, { text: 'altro' });
  await C.scritto();
  assert.match(readFileSync(fileCache(), 'utf8'), /segreto-della-chat/);
  assert.equal(await C.togli((e) => e.text.includes('segreto')), 1);
  assert.doesNotMatch(readFileSync(fileCache(), 'utf8'), /segreto-della-chat/);
  assert.equal((await leggi(ACTIONS.FILO_CHAT, 2))?.text, 'altro');
});

test('in incognito la cache resta in RAM: niente sul disco, e la finestra normale non la vede', async () => {
  await Storage.runIncognito(() => metti(ACTIONS.EXPLAIN, 'privata', { text: 'solo-incognito' }));
  assert.equal((await Storage.runIncognito(() => leggi(ACTIONS.EXPLAIN, 'privata')))?.text, 'solo-incognito');
  assert.equal(await leggi(ACTIONS.EXPLAIN, 'privata'), null);
  await C.scritto();
  assert.ok(!existsSync(fileCache()) || !readFileSync(fileCache(), 'utf8').includes('solo-incognito'));
  C.resetIncognito();
  assert.equal(await Storage.runIncognito(() => leggi(ACTIONS.EXPLAIN, 'privata')), null);
});

test('esportata e reimportata dopo averla svuotata, la cache torna', async () => {
  await metti(ACTIONS.EXPLAIN, 1);
  await metti(ACTIONS.TRANSLATE_SELECTION, 2);
  const backup = await C.esporta();
  await C.clear();
  assert.equal(await leggi(ACTIONS.EXPLAIN, 1), null);
  await C.importa(JSON.parse(JSON.stringify(backup)));
  await C.riapri();
  assert.equal((await leggi(ACTIONS.EXPLAIN, 1))?.text, 'r1');
  assert.equal((await leggi(ACTIONS.TRANSLATE_SELECTION, 2))?.text, 'r2');
});
