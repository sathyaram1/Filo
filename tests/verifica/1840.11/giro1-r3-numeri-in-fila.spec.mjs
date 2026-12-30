import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
const P = require('../../../src/shared/pavimento.js');

test('r3 una fila di numeri piccoli seguita da una data arriva intera al modello', () => {
  const testo = 'Tavolo: 91 83 54 41 37 17 50 68 89 88 73 31 16 61 07/10/2026';
  expect(P.oscura(testo)).toBe(testo);
});
