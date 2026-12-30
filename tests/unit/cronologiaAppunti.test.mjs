// La cronologia di «Incolla» in un file suo (#1258): esce da storage.json alla prima apertura, poi una copia scrive solo
// appunti.json e un'impostazione cambiata non riscrive le immagini; l'incognito la tiene in RAM.
// Electron è finto (come in historyStore.test.mjs), il disco è vero.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-appunti-');
process.env.FILO_USER_DATA = userData;
const electronFinto = { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false } };
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'clipboardHistory.js'));
const Storage = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
require(join(ROOT, 'src', 'main', 'shim', 'chrome-api.js'));
const A = require(join(ROOT, 'src', 'main', 'services', 'cronologiaAppunti.js'));
const { STORAGE_KEYS, CLIPBOARD_HISTORY_MAX } = globalThis.SN_CONST;
const K = STORAGE_KEYS.CLIPBOARD_HISTORY;

// Un'immagine copiata come la tiene la cronologia: un data URL da qualche centinaio di KB.
const immagine = (i) => ({ type: 'image', dataUrl: `data:image/png;base64,${String(i).padStart(4, '0')}${'A'.repeat(300_000)}`, ts: 1000 + i });
const testo = (t, ts) => ({ type: 'text', text: t, ts });
const storageJson = () => { Storage.flushSync(); return readFileSync(join(userData, 'storage.json'), 'utf8'); };
const fileAppunti = () => JSON.parse(readFileSync(A.file(), 'utf8')).voci;

beforeEach(async () => {
  await A.svuota();
  await chrome.storage.local.remove(K);
  await A.scritto();
});

test('gli appunti di storage.json passano in appunti.json alla prima apertura, e storage.json non li tiene più', async () => {
  const vecchi = [testo('password-123', 5000), immagine(1), testo('ciao', 900)];
  await chrome.storage.local.set({ [K]: vecchi });
  await A.riapri();
  await A.prepara();
  assert.deepEqual(await A.leggi(), vecchi);
  await A.scritto();
  assert.deepEqual(fileAppunti(), vecchi);
  assert.equal(JSON.parse(storageJson())[K], undefined, 'storage.json non li tiene più');
  assert.equal(storageJson().includes('A'.repeat(1000)), false, 'nessuna immagine in storage.json');
  await A.riapri();
  assert.deepEqual(await A.leggi(), vecchi, 'dopo un riavvio ci sono ancora');
  if (process.platform !== 'win32') assert.equal(statSync(A.file()).mode & 0o777, 0o600, 'solo l\'utente lo legge: dentro ci sono password');
});

test('con 50 appunti e delle immagini, cambiare un\'impostazione non riscrive le immagini', async () => {
  const voci = Array.from({ length: CLIPBOARD_HISTORY_MAX }, (_, i) => (i % 10 === 0 ? immagine(i) : testo(`voce ${i}`, 1000 + i)));
  await A.importa(voci);
  await A.scritto();
  const prima = statSync(A.file()).mtimeMs;
  await new Promise((r) => setTimeout(r, 20));
  await chrome.storage.local.set({ settings: { ...(await chrome.storage.local.get('settings')).settings, provaTema: Date.now() } });
  await Storage.flushNow();
  await A.scritto();
  assert.equal(statSync(A.file()).mtimeMs, prima, 'appunti.json non si è mosso');
  assert.ok(statSync(join(userData, 'storage.json')).size < 100_000, `storage.json pesa ${statSync(join(userData, 'storage.json')).size} byte`);
  assert.equal((await A.leggi()).length, CLIPBOARD_HISTORY_MAX);
});

test('se un arresto lascia la chiave vecchia accanto al file nuovo, le due liste si uniscono senza doppioni', async () => {
  await A.importa([testo('nel file', 3000), testo('tutti e due', 2000)]);
  await A.scritto();
  await chrome.storage.local.set({ [K]: [testo('  tutti   e due ', 2500), testo('solo nella chiave', 1000)] });
  await A.riapri();
  assert.deepEqual((await A.leggi()).map((v) => v.text), ['nel file', 'tutti e due', 'solo nella chiave']);
  assert.equal((await chrome.storage.local.get(K))[K], undefined);
});

test('un file rovinato si mette da parte, intatto, e la cronologia riparte', async () => {
  await A.riapri();
  writeFileSync(A.file(), '{"v":1,"voci":[{"type":"te');
  await A.riapri();
  assert.deepEqual(await A.leggi(), []);
  assert.ok(readdirSync(userData).some((n) => n.startsWith('appunti.json.rovinato-')));
  await A.cambia(() => [testo('nuova', 1)]);
  await A.scritto();
  assert.deepEqual(fileAppunti().map((v) => v.text), ['nuova']);
});

test('due cambi arrivati insieme non si cancellano a vicenda', async () => {
  await Promise.all([
    A.cambia((v) => [testo('prima', 1), ...v]),
    A.cambia((v) => [testo('seconda', 2), ...v]),
  ]);
  await A.scritto();
  assert.deepEqual(fileAppunti().map((v) => v.text).sort(), ['prima', 'seconda']);
});

test('in incognito la cronologia resta in RAM e parte vuota; la finestra normale non la vede', async () => {
  await A.importa([testo('normale', 1)]);
  await A.scritto();
  assert.deepEqual(await Storage.runIncognito(() => A.leggi()), []);
  await Storage.runIncognito(() => A.cambia((v) => [testo('privata', 2), ...v]));
  assert.deepEqual((await Storage.runIncognito(() => A.leggi())).map((v) => v.text), ['privata']);
  assert.deepEqual((await A.leggi()).map((v) => v.text), ['normale']);
  await A.scritto();
  assert.equal(readFileSync(A.file(), 'utf8').includes('privata'), false);
  A.resetIncognito();
  assert.deepEqual(await Storage.runIncognito(() => A.leggi()), []);
});

test('«cancella tutti i dati» svuota anche il file degli appunti', async () => {
  await A.importa([testo('da cancellare', 1)]);
  await chrome.storage.local.clear();
  await A.scritto();
  assert.deepEqual(await A.leggi(), []);
  assert.equal(existsSync(A.file()) && readFileSync(A.file(), 'utf8').includes('da cancellare'), false);
});

// ── Cosa entra (#2557) ──

const { CLIPBOARD_VOCE_MAX_BYTE, CLIPBOARD_HISTORY_MAX_BYTE } = globalThis.SN_CONST;
const avvisi = [];
const avvisoFinestra = require(join(ROOT, 'src', 'main', 'services', 'avvisoFinestra.js'));
avvisoFinestra.avvisoNellaFinestra = (t) => { avvisi.push(t); return true; };
require(join(ROOT, 'src', 'shared', 'numeri.js'));
require(join(ROOT, 'src', 'shared', 'i18n.js'));
const impostazione = (settings) => chrome.storage.local.set({ settings });
const copiato = (text, opzioni) => A.aggiungi({ type: 'text', text }, opzioni);
const testi = async () => (await A.leggi()).map((v) => v.text);

test('la lista tiene duecento voci: con una in più esce la più vecchia', async () => {
  assert.equal(CLIPBOARD_HISTORY_MAX, 200);
  await A.importa(Array.from({ length: CLIPBOARD_HISTORY_MAX }, (_, i) => testo(`voce ${i}`, 9000 - i)));
  await copiato('nuova', { via: 'guardia', da: 'programma' });
  const t = await testi();
  assert.deepEqual([t.length, t[0], t[199]], [200, 'nuova', 'voce 198']);
});

test('oltre il peso totale escono le più vecchie, e la copia appena fatta resta', async () => {
  const grande = (n) => testo(String(n).repeat(CLIPBOARD_VOCE_MAX_BYTE - 10), n);
  const quante = Math.ceil(CLIPBOARD_HISTORY_MAX_BYTE / CLIPBOARD_VOCE_MAX_BYTE) + 1;
  for (let i = 1; i <= quante; i++) await copiato(grande(i).text);
  const v = await A.leggi();
  assert.ok(v.length < quante && v.reduce((n, x) => n + x.text.length, 0) <= CLIPBOARD_HISTORY_MAX_BYTE);
  assert.equal(v[0].text[0], String(quante));
});

test('una copia sopra il massimo non entra, intera o tagliata, e Filo lo dice col suo peso', async () => {
  avvisi.length = 0;
  const r = await copiato('a'.repeat(CLIPBOARD_VOCE_MAX_BYTE + 1), { via: 'guardia', da: 'programma' });
  assert.deepEqual([r.tenuta, await testi()], [false, []]);
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], /troppo grande.*MB/);
  assert.doesNotMatch(avvisi[0], /%[sm]/);
});

test('la stessa copia di seguito conta una volta; rifatta più tardi risale invece di raddoppiare', async () => {
  for (const t of ['uno', 'uno', 'due', 'uno']) await copiato(t, { via: 'guardia', da: 'programma' });
  assert.deepEqual(await testi(), ['uno', 'due']);
});

test('ricopiato altrove con spazi, a capo o formattazione diversi, il testo di adesso prende il posto di quello di prima', async () => {
  const fuori = (text, html = '') => A.aggiungi({ type: 'text', text, html }, { via: 'guardia', da: 'programma' });
  await fuori('riga uno\nriga due', '<b>riga uno</b><br>riga due');
  await fuori('riga uno riga due');
  assert.deepEqual((await A.leggi()).map((v) => [v.text, v.html]), [['riga uno riga due', undefined]]);
  await fuori('riga uno riga due', '<b>riga uno</b> riga due');
  assert.deepEqual((await A.leggi()).map((v) => [v.text, v.html]), [['riga uno riga due', '<b>riga uno</b> riga due']]);
  // Gli a capo di Windows sono gli stessi, e rivista senza formattazione è la stessa copia: la voce resta com'è.
  await A.svuota();
  await A.aggiungi({ type: 'text', text: 'a\nb', html: '<b>a</b><br>b' }, { da: 'sito:esempio.it' });
  await fuori('a\r\nb');
  assert.deepEqual((await A.leggi()).map((v) => [v.text, v.html, v.da]), [['a\nb', '<b>a</b><br>b', 'sito:esempio.it']]);
});

test('ogni voce dice da dove viene, e rimetterla in uso non le cambia origine', async () => {
  await copiato('dal sito', { da: 'sito:esempio.it' });
  await copiato('da fuori', { via: 'guardia', da: 'programma' });
  await copiato('mai vista copiare', { via: 'paste' });
  await copiato('dal sito', { via: 'paste' });
  const { origine } = globalThis.SN_CLIPBOARD;
  assert.deepEqual((await A.leggi()).map((v) => [v.text, origine(v)]), [
    ['dal sito', 'esempio.it'], ['mai vista copiare', 'un altro programma'], ['da fuori', 'un altro programma']]);
});

test('l\'interruttore: spenta non entra niente e le voci di prima restano; solo da Filo non tiene un incolla mai visto', async () => {
  await copiato('di prima');
  await impostazione({ appuntiDa: 'tutti', security: { cronologiaAppunti: false } });
  for (const via of ['', 'guardia', 'paste']) assert.equal((await copiato('dopo', { via })).tenuta, false);
  assert.deepEqual(await testi(), ['di prima']);
  await impostazione({ appuntiDa: 'filo', security: { cronologiaAppunti: true } });
  assert.equal((await copiato('da fuori', { via: 'paste' })).tenuta, false);
  await copiato('copiata in Filo', { da: 'filo' });
  assert.deepEqual(await testi(), ['copiata in Filo', 'di prima']);
  await impostazione({});
});

test('una voce nascosta torna in vista se la si ricopia, e rimetterla negli appunti dalla Sicurezza la lascia nascosta', async () => {
  const viste = async () => A.inVista(await A.leggi()).map((v) => v.text);
  for (const via of ['guardia', 'paste', '']) {
    await A.svuota();
    await copiato('segreta', { da: 'filo' });
    await A.nascondi((await A.leggi()).map(A.chiaveDi), 5);
    await copiato('segreta', { via: 'cronologia', da: 'filo' });
    assert.deepEqual(await viste(), []);
    await copiato('segreta', { via, da: 'filo' });
    assert.deepEqual(await viste(), ['segreta'], via);
  }
});

test('la formattazione di una voce entra pulita, e solo se dice più del testo', async () => {
  await A.aggiungi({ type: 'text', text: 'ciao', html: '<p>ciao</p>' });
  await A.aggiungi({ type: 'text', text: 'qui', html: '<a href="https://a.it" onclick="x()">qui</a><script>1</script>' });
  assert.deepEqual((await A.leggi()).map((v) => v.html), ['<a href="https://a.it">qui</a>', undefined]);
  await A.aggiungi({ type: 'text', text: 'rosso', html: '<p style="color: red">rosso</p>' });
  assert.match((await A.leggi())[0].html, /color: ?red/);
});

test('alla chiusura l\'ultimo cambio arriva sul disco anche senza aspettare', async () => {
  await A.cambia(() => [testo('ultima copia', 1)]);
  A.scriviSubito();
  assert.deepEqual(fileAppunti().map((v) => v.text), ['ultima copia']);
});
