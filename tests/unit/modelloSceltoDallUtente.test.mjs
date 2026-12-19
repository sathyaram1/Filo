// #3444: la frase che manda a cambiare modello vale solo per chi il modello l'ha scelto. Col predefinito in uso, o con
// una scelta che i predefiniti hanno superato, non c'è niente da cambiare nelle Opzioni.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const IE = require(join(ROOT, 'src', 'main', 'services', 'impostazioniEffettive.js'));
const A = globalThis.SN_CONST.ACTIONS;

test('il modello è dell’utente solo se l’ha scelto lui ed è quello che gira', () => {
  const scelto = IE.modelloSceltoDallUtente;
  assert.equal(scelto({ models: { [A.EXPLAIN]: 'anthropic/claude-opus-5.5' } }, A.EXPLAIN), false, 'predefinito in uso');
  assert.equal(scelto({ models: { [A.EXPLAIN]: 'x/y' }, modelliScelti: { [A.EXPLAIN]: 'x/y' } }, A.EXPLAIN), true);
  assert.equal(scelto({ models: { [A.EXPLAIN]: 'a/b' }, modelliScelti: { [A.EXPLAIN]: 'x/y' } }, A.EXPLAIN), false, 'scelta non in uso');
  assert.equal(scelto({ models: { [A.EXPLAIN]: 'a/b' }, modelliScelti: { [A.TRANSLATE_SEL]: 'a/b' } }, A.EXPLAIN), false, 'scelta di un’altra funzione');
  assert.equal(scelto({ useDefaultModels: false, models: {} }, A.EXPLAIN), true, 'senza predefiniti ogni modello è suo');
  assert.equal(scelto(null, A.EXPLAIN), false);
  assert.equal(scelto({ useDefaultModels: false }, ''), false);
});
