// Verifica #3069, giro 1: quello che Filo sa di sé (e risponde a chi glielo chiede) dice che «Chiedi a Filo» nella
// barra laterale ha la f del logo, non più il punto di domanda.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r5 il manifesto delle capacità non descrive più l\'icona dell\'Aiuto col punto di domanda', () => {
  globalThis.self = globalThis;
  require('../../../src/shared/capabilities.js');
  const testo = JSON.stringify(globalThis.SN_CAPABILITIES || {});
  expect(testo.length).toBeGreaterThan(1000);
  const frase = (/[^.]*punto di domanda ad Aiuto chiuso[^.]*/.exec(testo) || [''])[0];
  expect(frase, 'la descrizione della barra laterale dice ancora il punto di domanda').toBe('');
});
