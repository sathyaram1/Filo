// Verifica #3346, giro 1, r2: la sigla di un modello resta al modello anche quando la domanda è detta con altre parole.
// Il ramo la tiene solo con le frasi d'esempio della segnalazione.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const CASI = [
  ['Il codice del mio Lenovo è 82H8, quale RAM?', '82H8'],
  ['Il codice del mio Lenovo è 82H8. Che RAM compro?', '82H8'],
  ['Il codice del mio Lenovo è 82H8, che RAM supporta?', '82H8'],
  ['Il codice del mio Lenovo è 82H8, cerco una RAM compatibile', '82H8'],
  ['Che RAM compro? Il codice del mio Lenovo è 82H8', '82H8'],
  ['Il codice del mio Samsung è A52s, mi consigli una cover?', 'A52s'],
  ['Il codice del mio Samsung è A52s, quanto vale usato?', 'A52s'],
  ['Il codice del mio HP è 15-dw1001nl. Che batteria serve?', '15-dw1001nl'],
  ['Il codice del mio HP è 15-dw1001nl, dove trovo i driver?', '15-dw1001nl'],
  ['Il codice del mio HP è 15-dw1001nl, che caricatore uso?', '15-dw1001nl'],
  ['Il codice modello del mio iPhone è A2633', 'A2633'],
];

for (const [frase, v] of CASI) {
  test(`r2 «${frase}»: la sigla arriva al modello`, () => {
    expect(P.oscura(frase)).toContain(v);
  });
}
