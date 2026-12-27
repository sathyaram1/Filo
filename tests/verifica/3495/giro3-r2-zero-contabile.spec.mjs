// Giro 3, rilievo 2: lo zero nel formato «Contabilità» di Excel si legge «- €», non «-0 €».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/foglioFormati.js');

test('r2 lo zero nel formato Contabilità è un trattino', () => {
  const { formatta } = globalThis.SN_FOGLIO_FORMATI;
  const pulito = (nf) => formatta(0, nf).replace(/\s+/g, ' ').trim();
  expect.soft(pulito('_-* #,##0.00\\ "€"_-;\\-* #,##0.00\\ "€"_-;_-* "-"??\\ "€"_-;_-@_-')).toBe('- €');
  expect(pulito('_-* #,##0.00_-;\\-* #,##0.00_-;_-* "-"??_-;_-@_-')).toBe('-');
});
