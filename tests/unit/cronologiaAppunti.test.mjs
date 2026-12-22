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

test('alla chiusura l\'ultimo cambio arriva sul disco anche senza aspettare', async () => {
  await A.cambia(() => [testo('ultima copia', 1)]);
  A.scriviSubito();
  assert.deepEqual(fileAppunti().map((v) => v.text), ['ultima copia']);
});
