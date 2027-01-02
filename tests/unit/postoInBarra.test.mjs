// #4318 — dove cade un'icona trascinata nella barra laterale: la stessa regola per la linea che si vede e per l'icona posata.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { posto } = createRequire(import.meta.url)('../../src/shared/postoInBarra.js');

const VOCI = [
  { id: 'help', zona: 'bar', alto: 0, basso: 40 },
  { id: 'home', zona: 'bar', alto: 40, basso: 80 },
  { vuoto: true, alto: 80, basso: 280, nascoste: ['share'] },
  { id: 'ora', zona: 'basso', alto: 280, basso: 320 },
];

test('sopra la metà di una voce si cade davanti a lei, sotto dopo; il vuoto vale per metà', () => {
  assert.deepEqual(posto(VOCI, 10), { target: 'bar', beforeId: 'help', indice: 0 });
  assert.deepEqual(posto(VOCI, 30), { target: 'bar', beforeId: 'home', indice: 1 });
  // In fondo all'alto si va davanti alle nascoste della finestra bassa, o la voce sparirebbe con loro.
  assert.deepEqual(posto(VOCI, 120), { target: 'bar', beforeId: 'share', indice: 2 });
  assert.deepEqual(posto(VOCI, 200), { target: 'basso', beforeId: 'ora', indice: 3 });
  assert.deepEqual(posto(VOCI, 900), { target: 'basso', beforeId: null, indice: 4 });
});

test('la voce che si sta spostando non fa da riferimento a se stessa', () => {
  assert.equal(posto(VOCI, 10, 'help').beforeId, 'home');
  assert.equal(posto(VOCI, 120, 'share').beforeId, null);
});
