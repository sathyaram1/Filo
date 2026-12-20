// Verifica #3346, giro 2, r2: il codice di una carta che paga, detta con un nome che l'elenco non conosce, non arriva al modello.
// Su main era tolto; il ramo tratta ogni carta fuori dall'elenco di quelle che pagano come una carta che non paga.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');

for (const carta of ['aziendale', 'business', 'platino', 'oro', 'della ditta', 'del lavoro', 'per i pagamenti', 'Cartasì',
  'Bancoposta', 'Sella', 'Buddybank', 'Illimity', 'Tinaba', 'Flowe', 'Bunq', 'Wise', 'Curve']) {
  const frase = `il codice della carta ${carta} è 4821`;
  test(`r2 «${frase}»: il codice non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain('4821');
  });
}
