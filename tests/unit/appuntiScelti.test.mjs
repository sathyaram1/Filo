// #1257 — quali voci degli appunti intende chi chiede a Filo di toglierle, e come si nominano senza dirne il contenuto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/i18n.js');
const { scegli, nomina } = require('../../src/main/services/appuntiScelti.js');
require('../../src/shared/autonomia.js');
require('../../src/shared/actionLevels.js');
require('../../src/shared/righeAttivita.js');
const AL = globalThis.SN_ACTION_LEVELS;

const ORA = new Date(2026, 11, 24, 15, 0).getTime();
const min = (n) => ORA - n * 60000;
const testo = (text, ts, extra = {}) => ({ type: 'text', text, ts, ...extra });
const foto = (ts, extra = {}) => ({ type: 'image', dataUrl: `data:image/png;base64,${ts}`, description: 'un gatto sul divano', ts, ...extra });

const LISTA = [
  testo('Domani alle nove dal dentista', min(1)),
  foto(min(5)),
  testo('https://example.org/listino', min(10)),
  testo('Kx82mPq!vZ', min(20)),
  testo('self-service', min(25)),
  testo('la password del wifi è gattonero', min(30)),
  testo('Tr7#kq29Lm', min(40), { nascosta: min(3) }),
  testo('vecchia', min(50), { nascosta: min(9) }),
];
const quali = (a, o) => scegli(LISTA, a, o).voci.map((v) => LISTA.indexOf(v));

test('«la password che ho copiato» è una voce sola: l\'ultima con la forma di una password, non l\'ultima copiata', () => {
  const r = scegli(LISTA, { tipo: 'password' });
  assert.deepEqual(r.voci, [LISTA[3]]);
  assert.equal(r.altre, 1, 'quella scritta in una frase resta, e si dice');
  assert.equal(r.incerta, false);
});

test('per tipo, per parole, per quante, tutto', () => {
  assert.deepEqual(quali({}), [0]);
  assert.deepEqual(quali({ quante: 3 }), [0, 1, 2]);
  assert.deepEqual(quali({ tipo: 'immagine' }), [1]);
  assert.deepEqual(quali({ tipo: 'indirizzo' }), [2]);
  assert.deepEqual(quali({ query: 'GATTO divano' }), [1], 'un\'immagine si trova dalla sua descrizione');
  assert.deepEqual(quali({ query: 'dentista' }), [0]);
  assert.deepEqual(quali({ query: 'inesistente' }), []);
  assert.deepEqual(quali({ tutto: true }), [0, 1, 2, 3, 4, 5], 'le nascoste lo sono già');
  assert.deepEqual(quali({ tipo: 'password', tutto: true }), [3, 5]);
});

test('per sempre guarda anche le nascoste, o solo quelle', () => {
  assert.deepEqual(quali({ tutto: true, per_sempre: true }), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(quali({ tutto: true, per_sempre: true, nascoste: true }), [6, 7]);
});

test('una password fatta di una parola sola si nasconde e si dice che è un\'ipotesi; per sempre no', () => {
  const lista = [testo('due parole', min(1)), testo('https://a.it', min(2)), testo('gattonero', min(3))];
  const r = scegli(lista, { tipo: 'password' });
  assert.deepEqual([r.voci, r.incerta], [[lista[2]], true]);
  assert.deepEqual(scegli(lista, { tipo: 'password', per_sempre: true }).voci, []);
});

test('«rimettile»: quelle dell\'ultima volta insieme, o tutte', () => {
  const lista = [testo('a', min(1), { nascosta: 200 }), testo('b', min(2), { nascosta: 100 }), testo('c', min(3), { nascosta: 200 }), testo('d', min(4))];
  assert.deepEqual(scegli(lista, {}, { rimette: true }).voci.map((v) => v.text), ['a', 'c']);
  assert.deepEqual(scegli(lista, { tutto: true }, { rimette: true }).voci.length, 3);
  assert.deepEqual(scegli([lista[3]], {}, { rimette: true }).voci, []);
});

test('le voci si nominano per tipo e ora, mai per contenuto', () => {
  assert.equal(nomina([LISTA[3]], ORA), 'una password copiata alle 14:40');
  assert.equal(nomina([testo('ciao a tutti', ORA - 86400000)], ORA), 'un testo copiato ieri alle 15:00');
  assert.equal(nomina([testo('ciao a tutti', new Date(2026, 11, 3, 9, 5).getTime())], ORA), 'un testo copiato il 3 dicembre alle 09:05');
  assert.equal(nomina(LISTA.slice(0, 4), ORA), '4 voci (un testo, un\'immagine, un indirizzo e una password)');
  assert.equal(nomina([LISTA[0], LISTA[4]], ORA), '2 voci (tutti testi)');
  assert.equal(nomina([LISTA[1], LISTA[1]], ORA), '2 voci (tutte immagini)');
  for (const v of LISTA) assert.ok(!nomina([v], ORA).includes(v.text || v.description));
});

test('togliere costa 1 e parte da sé a Normale; «per sempre» costa 4 e vuole «conferma»', () => {
  assert.equal(AL.costoFor({ type: 'TOGLI_APPUNTI', tipo: 'password' }), 1);
  assert.equal(AL.costoFor({ type: 'TOGLI_APPUNTI', per_sempre: true }), 4);
  assert.equal(AL.costoFor({ type: 'RIMETTI_APPUNTI' }), 1);
  const svuota = AL.describe({ type: 'TOGLI_APPUNTI', per_sempre: true, tutto: true, _tutto: true, _quali: '3 voci (tutte testi)' });
  assert.match(svuota, /^Svuotare per sempre la cronologia degli appunti: 3 voci/);
  assert.match(AL.describe({ type: 'TOGLI_APPUNTI', _quali: 'una password copiata alle 14:40' }), /la rimetti in vista/);
});
