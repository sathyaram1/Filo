import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';

const require = createRequire(import.meta.url);
require('../../../src/shared/datiPersonali.js');
require('../../../src/shared/limiteFile.js');
const D = globalThis.SN_DATI_PERSONALI;
const L = globalThis.SN_LIMITE_FILE;

test('r4: un limite scritto in byte si legge intero', () => {
  expect(L.pesi('Dimensione massima consentita 2097152 byte')).toEqual([2097152]);
  expect(L.pesi('Max. file size: 10485760 bytes')).toEqual([10485760]);
});

test('r4: un limite scritto coi segni si legge', () => {
  expect(['JPG ≤ 4 MB', 'File < 4 MB'].filter((s) => L.pesi(s)[0] !== 4e6)).toEqual([]);
});

test('r5: un telefono col prefisso fra parentesi e un’email con l’accento si trovano interi', () => {
  const letti = ['(02) 1234 5678', '(06) 12 34 56 78', 'josé@example.it'].map((s) => D.trova(s).map((x) => s.slice(x.da, x.a)).join());
  expect(letti).toEqual(['(02) 1234 5678', '(06) 12 34 56 78', 'josé@example.it']);
});
