// Verifica #3346, giro 1, r3: il codice di una carta che non paga arriva al modello, non solo per le carte d'esempio.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const RESTA = [
  'il codice della carta di soggiorno è 4821',
  'il codice della carta di imbarco è 4821',
  'il codice della carta del supermercato è 4821',
  'il codice della carta della biblioteca è 4821',
  'il codice della carta della palestra è 4821',
  'il codice della carta studenti è 4821',
  'il codice della carta carburante è 4821',
  'il codice della carta dei punti è 4821',
  'il codice della carta del treno è 4821',
  'il codice della carta Esselunga è 4821',
  'il codice della carta Coop è 4821',
  'il codice della carta Trenitalia è 4821',
];

for (const frase of RESTA) {
  test(`r3 «${frase}»: il numero arriva al modello`, () => {
    expect(P.oscura(frase)).toContain('4821');
  });
}

for (const frase of ['il codice della carta è 4821', 'il codice della carta di credito è 4821', 'il codice della carta Revolut è 4821']) {
  test(`r3 «${frase}»: il codice della carta che paga resta tolto`, () => {
    expect(P.oscura(frase)).not.toContain('4821');
  });
}
