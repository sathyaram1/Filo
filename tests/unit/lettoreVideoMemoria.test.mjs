// #3491 — cancellata la cronologia di un sito, Filo non ricorda più il punto e i pezzi dei suoi video: nemmeno di quello
// ancora aperto, e nemmeno se la visita cancellata non era l'ultima della scheda.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const base = cartellaTemporanea('filo-video-visti-');
process.env.FILO_USER_DATA = base;
require('../../src/shared/lettoreVideo.js');
const Lettore = require('../../src/main/services/lettoreVideo.js');

const punti = () => { Lettore.scrivi(); return JSON.parse(readFileSync(join(base, 'video-visti.json'), 'utf8')).video.map((v) => v.stato.t).sort((a, b) => a - b); };
const guarda = (id, url, t) => Lettore.salva({ id, url, incognito: false }, { t, durata: 3600 });

test('cancellare un sito dimentica i suoi video, e solo quelli', () => {
  guarda('w:1', 'https://video.corso.it/uno.mp4', 100);
  guarda('w:2', 'https://altro.example/due.mp4', 200);
  guarda('f:3', 'file:///home/anna/festa.mp4', 300);
  assert.deepEqual(punti(), [100, 200, 300]);
  Lettore.dimentica({ t0: -Infinity, t1: Infinity, sito: 'corso.it' });
  assert.deepEqual(punti(), [200, 300]);
  assert.ok(!readFileSync(join(base, 'video-visti.json'), 'utf8').includes('altro'), 'il nome di un sito non si scrive in chiaro');
  Lettore.dimentica({ t0: 0, t1: Date.now() + 1000 });
  assert.deepEqual(punti(), []);
});

// Dalla cancellazione vera, quella della cronologia: se il collegamento si rompe, la traccia resta sul computer.
test('cancellate le pagine dalla cronologia, i ricordi dei loro video se ne vanno', async () => {
  for (const m of ['../../src/shared/constants.js', '../../src/main/shim/storage.js', '../../src/main/shim/chrome-api.js', '../../src/shared/filoEventi.js', '../../src/main/services/archivedTabs.js']) require(m);
  const A = globalThis.SN_ARCHIVED_TABS;
  const [uno, due, tre, quattro] = ['https://video.corso.it/uno.mp4', 'https://altro.example/due.mp4', 'https://terzo.example/tre.mp4', 'https://quarto.example/quattro.mp4'];
  [uno, due, tre, quattro].forEach((url, i) => guarda(`w:${url}`, url, i + 1));
  await A.dimenticaPagine({ sito: 'corso.it' });
  assert.deepEqual(punti(), [2, 3, 4]);
  await A.dimenticaPagine({ url: due });
  assert.deepEqual(punti(), [3, 4]);
  await A.remove((await A.archive({ url: tre, title: 'Tre' })).id);
  assert.deepEqual(punti(), [4]);
  await A.archive({ url: quattro, title: 'Quattro' });
  await A.clear();
  assert.deepEqual(punti(), []);
});

// Uno scaricamento da un sito vuole un gesto: l'unica eccezione è la copia chiesta in chat, di quel video e una volta.
test('senza un gesto sulla pagina esce solo la copia chiesta in chat', async () => {
  globalThis.SN_MSG = { MSG: { LETTORE_VIDEO_COMANDO: 'x' } };
  const url = 'https://video.corso.it/uno.mp4';
  const wc = { isDestroyed: () => false, getURL: () => url, once() {}, on() {}, send() {}, mainFrame: {} };
  const sender = { wc, frame: wc.mainFrame, tab: { id: 1 }, win: {} };
  assert.equal((await Lettore.apri(sender)).ok, true);
  const a = Lettore.aperto(wc);
  assert.equal(Lettore.copiaChiestaInChat(sender, url), false, 'nessuno l’ha chiesta');
  const chiesto = (cosa) => Lettore.comanda(a, { cosa });
  const vai = chiesto('vai');
  assert.equal(Lettore.copiaChiestaInChat(sender, url), false, 'un altro comando non basta');
  const copia = chiesto('salva_copia');
  assert.equal(Lettore.copiaChiestaInChat(sender, 'https://altro.example/file.exe'), false);
  assert.equal(Lettore.copiaChiestaInChat({ ...sender, frame: {} }, url), false, 'un riquadro della pagina no');
  assert.equal(Lettore.copiaChiestaInChat(sender, url), true);
  assert.equal(Lettore.copiaChiestaInChat(sender, url), false, 'una volta sola');
  assert.equal(Lettore.chiestoInChat(wc, 'foto'), false, 'nessun comando ha chiesto un fotogramma');
  const foto = chiesto('fotogramma');
  assert.deepEqual(['chiedi', 'esce', 'foto', 'foto'].map((op) => Lettore.chiestoInChat(wc, op)), [false, false, true, false]);
  for (const id of [1, 2, 3]) Lettore.esito(wc, { id, esito: { ok: true } });
  await Promise.all([vai, copia, foto]);
});

// La pagina che ha aperto il video di un sito può scrivere nel suo documento: da lì alla chat non arriva un testo.
test('dal video di un sito si apre la chat, ma non parte un messaggio', () => {
  const arrivati = [];
  const win = { _filoTabs: { chatAccanto: { apri: (x) => { arrivati.push(x); return { ok: true }; } } } };
  const sito = { id: 'w:1', url: 'https://video.corso.it/uno.mp4', percorso: null, win };
  assert.equal(Lettore.chiedi(sito, 'scritto dal sito', {}).ok, false);
  assert.equal(Lettore.chiedi(sito, undefined, { t: 65 }).ok, true);
  assert.equal(Lettore.chiedi({ id: 'f:1', url: 'file:///home/anna/festa.mp4', percorso: '/home/anna/festa.mp4', win }, 'chi balla?', {}).ok, true);
  assert.deepEqual(arrivati.map((x) => x.invia), ['', 'chi balla?']);
});
