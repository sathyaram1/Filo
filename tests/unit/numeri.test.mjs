// Il formattatore unico dei numeri che l'utente legge (#1261): importi, dimensioni, durate e percentuali in italiano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/numeri.js');
const N = globalThis.SN_NUMERI;

test('importi: punto delle migliaia, virgola dei decimali, simbolo dopo', () => {
  assert.equal(N.euro(1234.5), '1.234,50 €');
  assert.equal(N.euro(1500, 0), '1.500 €');
  assert.equal(N.euro(-12.5), '-12,50 €');
  assert.equal(N.euro(0.0012, 4), '0,0012 €');
  assert.equal(N.euro(1234567.891), '1.234.567,89 €');
  assert.equal(N.dollari(0.15), '0,15 $');
  assert.equal(N.dollari(2500), '2.500,00 $');
});

test('un residuo che arrotonda a zero non si legge «-0,00»', () => {
  assert.equal(N.euro(-0.001), '0,00 €');
  assert.equal(N.cifra(-0.4), '0');
});

test('cifra: decimali fissi o un intervallo, e il trattino per un numero che non c\'è', () => {
  assert.equal(N.cifra(1500), '1.500');
  assert.equal(N.cifra(40.5, 2), '40,50');
  assert.equal(N.cifra(2.5, { min: 0, max: 3 }), '2,5');
  assert.equal(N.cifra(2, { min: 0, max: 3 }), '2');
  assert.equal(N.cifra('1234.5', 1), '1.234,5');
  for (const vuoto of [null, undefined, '', NaN, Infinity, 'abc']) assert.equal(N.cifra(vuoto), '—');
});

test('dimensioni: B, KB, MB e GB con la virgola, e per eccesso dove si confronta con un tetto', () => {
  const MB = 1024 * 1024;
  assert.equal(N.byte(0), '0 B');
  assert.equal(N.byte(512), '512 B');
  assert.equal(N.byte(300 * 1024), '300 KB');
  assert.equal(N.byte(12.3 * MB), '12,3 MB');
  assert.equal(N.byte(2.5 * MB), '2,5 MB');
  assert.equal(N.byte(1.25 * 1024 * MB), '1,25 GB');
  assert.equal(N.byte(1500 * 1024 * MB), '1.500,00 GB');
  assert.equal(N.byte(4 * MB + 1, { perEccesso: true }), '4,1 MB');
  assert.equal(N.byte(4 * MB + 1), '4,0 MB');
  assert.equal(N.byte(-5), '0 B');
  assert.equal(N.byte('abc'), '0 B');
});

test('durate e percentuali', () => {
  assert.equal(N.secondi(1500), '1,5 s');
  assert.equal(N.secondi(1234500), '1.234,5 s');
  assert.equal(N.secondi(250, 2), '0,25 s');
  assert.equal(N.percento(12.34), '12,3%');
  assert.equal(N.percento(100), '100,0%');
});

test('migliaia: «1.500» scritto si legge millecinquecento, «0.500» no', () => {
  assert.equal(N.migliaia('1.500'), 1500);
  assert.equal(N.migliaia(' 12.000 '), 12000);
  assert.equal(N.migliaia('1.234.567'), 1234567);
  assert.equal(N.migliaia("2'000"), 2000);
  assert.equal(N.migliaia('-2.500'), -2500);
  for (const t of ['0.500', '00.500', '1.50', '1.5000', '1500', '1,500', '', null, 'tanto']) {
    assert.ok(Number.isNaN(N.migliaia(t)), String(t));
  }
});
