// Ciò che i giudizi chiesti a un modello hanno in comune (#3254): i guasti per cui non si riprova e la memoria su disco.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const R = require('../../src/main/services/giudiziRicordati.js');

let disco;
let scritture;
beforeEach(() => {
  disco = {};
  scritture = 0;
  globalThis.SN_STORAGE = {
    getRaw: async (k, d) => (k in disco ? disco[k] : d),
    setRaw: async (k, v) => { scritture += 1; disco[k] = JSON.parse(JSON.stringify(v)); },
  };
});
const nuova = (extra = {}) => R.memoria({ chiave: 'prova', campo: 'voci', massimo: 3, attesaMs: 5, valida: (v) => v === 'si', ...extra });
const poi = () => new Promise((ok) => setTimeout(ok, 30));

test('un guasto di configurazione ferma, uno di rete o del momento no', () => {
  for (const code of ['NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL', 'NO_ALLOWED_HOST', 'NO_API_KEY']) assert.equal(R.inutileRiprovare({ code }), true, code);
  for (const status of [401, 402, 403, 404]) assert.equal(R.inutileRiprovare({ status }), true, String(status));
  for (const e of [null, {}, { code: 'ECONNRESET' }, { status: 429 }, { status: 500 }]) assert.equal(R.inutileRiprovare(e), false);
});

test('l\'elenco dei guasti è scritto una volta sola', () => {
  for (const f of ['precaricoGiudizio', 'schedeGiudizio', 'categorieSiti']) {
    const sorgente = readFileSync(new URL(`../../src/main/services/${f}.js`, import.meta.url), 'utf8');
    assert.match(sorgente, /require\('\.\/giudiziRicordati'\)/, f);
    assert.doesNotMatch(sorgente, /NO_OPEN_WEIGHTS_MODEL/, `${f}: usa quello comune`);
  }
});

test('carica una volta, scarta le voci non valide, salva a gruppi', async () => {
  disco.prova = { voci: { a: 'si', b: 'altro' } };
  const m = nuova();
  assert.equal(m.voci, null);
  await Promise.all([m.carica(), m.carica()]);
  assert.deepEqual([...m.voci.keys()], ['a']);
  m.metti('c', 'si'); m.salva();
  m.metti('d', 'si'); m.salva();
  await poi();
  assert.equal(scritture, 1);
  assert.deepEqual(disco.prova, { voci: { a: 'si', c: 'si', d: 'si' } });
});

test('oltre il massimo escono le più vecchie, e una rimessa torna in coda', async () => {
  const m = nuova();
  await m.carica();
  for (const k of ['a', 'b', 'c', 'a', 'd']) m.metti(k, 'si');
  m.salva();
  await poi();
  assert.deepEqual(Object.keys(disco.prova.voci), ['c', 'a', 'd']);
});

test('togli ne toglie una parte o tutte, e lo scrive subito', async () => {
  disco.prova = { voci: { a: 'si', b: 'si' } };
  const m = nuova();
  await m.togli((k) => k === 'a');
  assert.deepEqual(disco.prova, { voci: { b: 'si' } });
  await m.togli();
  assert.deepEqual(disco.prova, { voci: {} });
});

test('un contenuto rovinato sul disco vale come vuoto', async () => {
  for (const rotto of [null, 'x', { voci: 'x' }, { voci: null }]) {
    disco.prova = rotto;
    assert.equal((await nuova().carica()).size, 0);
  }
});
