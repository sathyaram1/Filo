// #1974 — gli scaricamenti a tempo delle regole di YouTube, veri, con la rete e l'orologio finti: all'avvio se la copia
// su disco ha più di un giorno (altrimenti si usa lei), ogni giorno, quando si riaccende l'interruttore, e dopo un
// ripiego subito e poi ogni ora finché la scheda aspetta regole nuove.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { svuota, scorri } from '../helpers/orologio.mjs';

process.env.NODE_ENV = 'test';
process.env.FILO_TEST_LISTE_YOUTUBE = 'https://liste.prova/';
process.env.FILO_USER_DATA = cartellaTemporanea('filo-blocco-youtube-scarica-');
const require = createRequire(import.meta.url);
const R = require('../../src/main/services/regoleYouTube.js');
const PERCORSO = require.resolve('../../src/main/services/bloccoYouTube.js');
const CACHE = join(process.env.FILO_USER_DATA, 'adblock', 'youtube.json');

const ORA = Date.UTC(2026, 10, 6, 10);
const H = 60 * 60 * 1000;
const DISCO = 'www.youtube.com##+js(set, dal.disco, undefined)';
// Una lista vuota è una lista che non è arrivata: le altre portano almeno un commento.
const NIENTE = '! niente per YouTube';
let rete = { 'filters.txt': '!#include filters-2026.txt\nwww.youtube.com##+js(set, dalla.rete, undefined)', 'filters-2026.txt': NIENTE, 'quick-fixes.txt': NIENTE };
let chieste = [];

// Un main appena acceso: il modulo da capo, con la sua copia su disco (o senza). Lo scaricamento del main di prima
// finisce prima: la sua copia scritta dopo prenderebbe il posto di questa.
let ultimo = null;
async function avvio({ copiaDi = null } = {}) {
  if (ultimo) await ultimo.aggiorna();
  delete require.cache[PERCORSO];
  rmSync(CACHE, { force: true });
  if (copiaDi !== null) {
    mkdirSync(join(process.env.FILO_USER_DATA, 'adblock'), { recursive: true });
    writeFileSync(CACHE, JSON.stringify({ formato: 1, aggiornateIl: ORA - copiaDi, insieme: R.leggi(DISCO) }));
  }
  const B = require(PERCORSO);
  ultimo = B;
  chieste = [];
  principale.url = 'https://www.youtube.com/watch?v=x';
  scheda.chiusa = false;
  B.impostaSchedePerTest({ daId: (id) => (id === scheda.id ? scheda : null), tutte: () => [scheda] });
  B.impostaPrendiPerTest(async (url) => { chieste.push(url); const t = rete[url.slice('https://liste.prova/'.length)]; return t === undefined ? null : t; });
  return B;
}

// Le letture e scritture su disco non passano dall'orologio finto: si lascia correre finché la condizione vale.
async function finché(cond) {
  for (let i = 0; i < 2000 && !cond(); i++) await svuota(1);
  return cond();
}

// La scheda finta: la sua pagina (`principale.url`) può lasciare YouTube, e la scheda si può chiudere.
const principale = { url: '', frameTreeNodeId: 1, parent: null, send() {} };
principale.framesInSubtree = [principale];
const scheda = { id: 7, chiusa: false, isDestroyed() { return this.chiusa; }, mainFrame: principale };
const regole = (B) => B.regolePer('https://www.youtube.com/watch?v=x', scheda).map((r) => r[1]);

test('all\'avvio la copia di oggi si usa dal disco senza rete; ogni giorno le regole si riscaricano', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  const B = await avvio({ copiaDi: 3 * H });
  await B.init({});
  await svuota();
  assert.deepEqual(chieste, [], 'copia di tre ore fa: niente rete');
  assert.deepEqual(regole(B), ['dal.disco']);
  await scorri(24 * H);
  assert.ok(await finché(() => regole(B)[0] === 'dalla.rete'), `il giro del giorno dopo: ${JSON.stringify(chieste)}`);
  assert.deepEqual(chieste.slice().sort(), ['filters-2026.txt', 'filters.txt', 'quick-fixes.txt'].map((n) => 'https://liste.prova/' + n));
});

test('all\'avvio con la copia di ieri, o senza copia, le regole si scaricano subito', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  for (const copiaDi of [25 * H, null]) {
    const B = await avvio({ copiaDi });
    await B.init({});
    assert.ok(await finché(() => regole(B)[0] === 'dalla.rete'), `copia di ${copiaDi}: ${JSON.stringify(chieste)}`);
  }
});

test('spento all\'avvio non scarica; riacceso, con la copia vecchia, scarica', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  const B = await avvio({ copiaDi: 2 * 24 * H });
  await B.init({ security: { youtubeAds: { enabled: false } } });
  await scorri(H);
  assert.deepEqual(chieste, []);
  B.configureFromSettings({});
  assert.ok(await finché(() => regole(B)[0] === 'dalla.rete'), JSON.stringify(chieste));
});

test('dopo un ripiego le regole si richiedono subito e poi ogni ora, finché non cambiano', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  rete = { 'filters.txt': DISCO, 'quick-fixes.txt': NIENTE };
  const B = await avvio({ copiaDi: H });
  await B.init({});
  await svuota();
  assert.equal(regole(B).length, 1);
  assert.equal(B.rotto(scheda, { url: 'https://www.youtube.com/watch?v=x', frameTreeNodeId: 1 }, 'fermo', { avvisa() {}, ricarica() {} }).fatto, true);
  assert.ok(await finché(() => chieste.length === 2), `subito: ${JSON.stringify(chieste)}`);
  // Lo scaricamento in corso finisce (la copia su disco è vera): aggiorna() restituisce quello, senza riscaricare.
  await B.aggiorna();
  assert.ok(B.spentaPerTest(scheda.id), 'le stesse regole non riaccendono la scheda');
  await scorri(H);
  assert.ok(await finché(() => chieste.length === 4), `dopo un'ora: ${JSON.stringify(chieste)}`);
  await B.aggiorna();
  rete = { 'filters.txt': `${DISCO}\nwww.youtube.com##+js(set, nuove, undefined)`, 'quick-fixes.txt': NIENTE };
  await scorri(H);
  assert.ok(await finché(() => !B.spentaPerTest(scheda.id)), 'le regole nuove riaccendono la scheda');
  const fatte = chieste.length;
  await scorri(3 * H);
  assert.equal(chieste.length, fatte, 'nessuna scheda aspetta più: niente richieste ogni ora');
});

test('dopo un falso allarme si riscarica ogni ora solo finché la scheda spenta sta su YouTube; chiusa, esce dall\'elenco', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  rete = { 'filters.txt': DISCO, 'quick-fixes.txt': NIENTE };
  const B = await avvio({ copiaDi: H });
  await B.init({});
  await svuota();
  assert.equal(regole(B).length, 1);
  assert.equal(B.rotto(scheda, principale, 'fermo', { avvisa() {}, ricarica() {} }).fatto, true);
  assert.ok(await finché(() => chieste.length === 2), `subito: ${JSON.stringify(chieste)}`);
  await B.aggiorna();

  principale.url = 'https://esempio.it/';
  await scorri(3 * H);
  await svuota();
  assert.equal(chieste.length, 2, 'la scheda è andata altrove: niente scaricamenti ogni ora');
  assert.ok(B.spentaPerTest(scheda.id), 'resta col solo «Salta» se torna su YouTube con le stesse regole');

  principale.url = 'https://www.youtube.com/watch?v=y';
  assert.deepEqual(regole(B), [], 'tornata su YouTube chiede le regole: è ancora spenta');
  await scorri(H);
  assert.ok(await finché(() => chieste.length === 4), `tornata su YouTube riprende ad aspettare: ${JSON.stringify(chieste)}`);
  await B.aggiorna();

  scheda.chiusa = true;
  await scorri(3 * H);
  await svuota();
  assert.equal(chieste.length, 4, 'chiusa, non si scarica più');
  assert.equal(B.status().spente, 0, 'e la scheda chiusa esce dall\'elenco');
});

test('spento per tutte resta spento dopo un riavvio, e chi apre YouTube cerca le regole nuove subito e poi ogni ora', async (t) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: ORA });
  t.after(() => mock.timers.reset());
  rete = { 'filters.txt': DISCO, 'quick-fixes.txt': NIENTE };
  const B = await avvio({ copiaDi: H });
  await B.init({});
  const altra = { ...scheda, id: 8 };
  for (const wc of [scheda, altra]) {
    assert.equal(B.regolePer(principale.url, wc).length, 1);
    B.rotto(wc, principale, 'fermo', { avvisa() {}, ricarica() {} });
  }
  assert.equal(B.status().perTutte, true);
  await B.aggiorna();

  // Riavvio con la stessa copia su disco: un main nuovo, e la scheda con un numero mai visto.
  const copia = await finchéSuDisco();
  delete require.cache[PERCORSO];
  const C = require(PERCORSO);
  ultimo = C;
  chieste = [];
  C.impostaSchedePerTest({ daId: () => null, tutte: () => [scheda] });
  C.impostaPrendiPerTest(async (url) => { chieste.push(url); return rete[url.slice('https://liste.prova/'.length)] ?? null; });
  await C.init({});
  assert.equal(C.status().perTutte, true, copia);
  assert.deepEqual(chieste, []);
  assert.deepEqual(regole(C), []);
  assert.ok(await finché(() => chieste.length === 2), `subito: ${JSON.stringify(chieste)}`);
  await C.aggiorna();
  assert.equal(C.status().perTutte, true, 'le stesse regole non riaccendono');
  rete = { 'filters.txt': `${DISCO}\nwww.youtube.com##+js(set, nuove, undefined)`, 'quick-fixes.txt': NIENTE };
  await scorri(H);
  assert.ok(await finché(() => regole(C).length === 2), 'le regole nuove riaccendono tutte');
  await C.aggiorna();
  assert.equal(JSON.parse(readFileSync(CACHE, 'utf8')).versioneSpenta, '');
});
