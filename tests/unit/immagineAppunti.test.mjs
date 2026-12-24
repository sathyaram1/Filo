// L'unica lettura dell'immagine negli appunti (#2557): quale formato vince quando un programma ne mette più d'uno.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { daVoci } = createRequire(import.meta.url)('../../src/main/services/immagineAppunti.js');

const voce = (parti) => ({
  types: Object.keys(parti),
  getType: async (t) => { if (parti[t] instanceof Error) throw parti[t]; return new Blob([parti[t]]); },
});
const letta = async (voci, opzioni) => { const r = await daVoci(voci, opzioni); return r && [r.tipo, r.byte.toString()]; };

test('il PNG vince sugli altri formati, dovunque stia', async () => {
  assert.deepEqual(await letta([voce({ 'text/plain': 'x', 'image/jpeg': 'jpg' }), voce({ 'image/png': 'png' })]), ['image/png', 'png']);
});

test('un formato vuoto, illeggibile o troppo pesante lascia il posto al successivo, col suo tipo', async () => {
  assert.deepEqual(await letta([voce({ 'image/png': '', 'image/jpeg': 'jpg' })]), ['image/jpeg', 'jpg']);
  assert.deepEqual(await letta([voce({ 'image/png': new Error('no'), 'image/bmp': 'bmp' })]), ['image/bmp', 'bmp']);
  assert.deepEqual(await letta([voce({ 'image/png': 'dieci byte', 'image/jpeg': 'jpg' })], { max: 5 }), ['image/jpeg', 'jpg']);
});

test('senza un\'immagine leggibile non c\'è niente', async () => {
  assert.equal(await daVoci([]), null);
  assert.equal(await daVoci([voce({ 'text/plain': 'x' }), voce({ 'image/png': '' })]), null);
});
