// Verifica #1801.2 giro 2, rilievo 3: la riga delle Novità di #1801 ha uno spazio prima della virgola.

import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);

test('r3 la riga delle Novità sui cambi non ha uno spazio prima della virgola', () => {
  require('../../../src/shared/patchNotes.js');
  const versioni = globalThis.SN_PATCH_NOTES || globalThis.SN_PATCHNOTES;
  const testo = JSON.stringify(versioni);
  const riga = (testo.match(/Quando Filo non riesce a scaricare i cambi del giorno[^"]*/) || [''])[0];
  expect(riga).toContain('tre biglietti');
  expect(riga).not.toMatch(/ ,/);
});
