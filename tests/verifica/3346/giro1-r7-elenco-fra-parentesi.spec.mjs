// Verifica #3346, giro 1, r7: il secondo PIN di un elenco scritto fra parentesi non arriva al modello (il correttore lo toglie già).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

for (const [frase, v] of [['Il pin è Mela77 (oppure Pera88)', 'Pera88'], ['Il pin è 4821 (oppure 4822)', '4822']]) {
  test(`r7 «${frase}»: il secondo codice non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain(v);
  });
}
