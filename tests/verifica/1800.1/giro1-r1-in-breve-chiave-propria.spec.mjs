// Verifica #1800.1 giro 1: il riassunto in cima alla politica sui modelli, che Filo legge per primo quando gli si
// chiede conto di una scelta, non promette più «qualunque modello» con la propria chiave.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r1 il riassunto della politica non promette qualunque modello con la propria chiave', () => {
  require('../../../src/shared/transparency.js');
  const testo = globalThis.SN_TRANSPARENCY.asText('models');
  const i = testo.indexOf('In breve.');
  expect(i).toBeGreaterThanOrEqual(0);
  const fine = testo.indexOf('\n\n', i);
  const breve = testo.slice(i, fine < 0 ? undefined : fine);
  expect(breve).not.toMatch(/qualunque (altro )?modello con una tua chiave/i);
});
