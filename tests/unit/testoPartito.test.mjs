// #3727 — la richiesta che porta un testo al sito e il campo che non c'è più si incontrano nel main, in qualunque ordine
// arrivino: riuscita toglie il testo tenuto, respinta lo rimette, e tutto il resto non dice niente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const { richiesta, attende } = require('../../src/main/services/testoPartito.js');

const { essenziale: ridotto } = require('../../src/shared/testoScritto.js');

const T = 'bella ricetta della nonna';
let scheda = 0;
// `passi` riceve attesa(x) e arriva(x), che riempiono il caso comune; torna cosa è stato chiesto.
function caso(passi) {
  const id = ++scheda;
  const da = Date.now();
  const fatto = [];
  passi({
    attesa: (x) => attende(id, { da, testo: T, mandato: true, tolto: false, togli: () => fatto.push('togli'), rimetti: () => fatto.push('rimetti'), ...x }),
    arriva: (x) => richiesta(id, { partita: da + 1, testo: ridotto(`{"corpo":"${T}"}`), ...x }),
    da,
  });
  return fatto;
}

test('la richiesta riuscita toglie il testo una volta sola, arrivata prima o dopo che il campo è sparito', () => {
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva(); arriva(); }), ['togli']);
  assert.deepEqual(caso(({ attesa, arriva }) => { arriva(); attesa(); }), ['togli']);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa({ tolto: true }); arriva(); }), [], 'già tolto dal gesto');
  // Come arriva dalla rete: indirizzo e corpo.
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva({ testo: undefined, url: 'https://a.it/api', corpo: Buffer.from(`t=${encodeURIComponent(T)}`) }); }), ['togli']);
});

test('una respinta rimette il testo tolto dal gesto; quello ancora tenuto aspetta la prossima', () => {
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa({ tolto: true }); arriva({ respinto: true }); }), ['rimetti']);
  assert.deepEqual(caso(({ attesa, arriva }) => { arriva({ respinto: true }); attesa({ tolto: true }); }), ['rimetti']);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva({ respinto: true }); }), []);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva({ respinto: true }); arriva(); }), ['togli']);
});

test('non decide una partita prima del gesto (la bozza), una con altro testo, una di un\'altra scheda', () => {
  assert.deepEqual(caso(({ attesa, arriva, da }) => { attesa(); arriva({ partita: da - 1 }); }), []);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva({ testo: '{"evento":"clic"}' }); }), []);
  assert.deepEqual(caso(({ attesa, da }) => { attesa(); richiesta(9999, { partita: da + 1, testo: ridotto(T) }); }), []);
});

test('verso un altro sito vale solo dopo un gesto che dice «manda»', () => {
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); arriva({ altrove: true }); }), ['togli']);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa({ mandato: false }); arriva({ altrove: true }); }), []);
  assert.deepEqual(caso(({ attesa, arriva }) => { attesa({ mandato: false }); arriva(); }), ['togli']);
});

test('dopo dieci minuti l\'attesa è finita', () => {
  const vero = Date.now;
  try {
    assert.deepEqual(caso(({ attesa, arriva }) => { attesa(); Date.now = () => vero() + 11 * 60 * 1000; arriva(); }), []);
  } finally { Date.now = vero; }
});
