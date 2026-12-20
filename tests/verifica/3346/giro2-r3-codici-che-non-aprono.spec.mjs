// Verifica #3346, giro 2, r3: il codice con le lettere di una cosa che non si sblocca (corso, abbonamento, voucher) arriva al modello.
// Su main arrivava; il ramo legge ogni «codice del mio …» come quello di un apparecchio.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');

for (const cosa of ['del mio corso', 'del mio abbonamento', 'del mio voucher', 'del mio esame', 'del mio progetto']) {
  const frase = `Il codice ${cosa} è Mela77`;
  test(`r3 «${frase}»: il codice arriva al modello`, () => {
    expect(P.oscura(frase)).toContain('Mela77');
  });
}
