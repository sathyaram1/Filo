// Verifica #1829 giro 2: uno screenshot di Android scaricato o copiato due volte («… (1)») resta un nome di serie, come
// succede già per «CamScanner … (1).pdf».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/nomiFile.js');

test('r2 «Screenshot_20260301-101233_Chrome (1).jpg» è un nome che non dice niente', () => {
  const N = globalThis.SN_NOMI_FILE;
  expect(N.nomeSenzaSenso('CamScanner 03-01-2026 10.12 (1).pdf')).toBe(true);
  expect(N.nomeSenzaSenso('Screenshot_20260301-101233_Chrome (1).jpg')).toBe(true);
  expect(N.nomeSenzaSenso('Screenshot_20260301-101233_Samsung Internet (2).jpg')).toBe(true);
});
