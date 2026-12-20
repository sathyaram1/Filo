// Verifica #3346, giro 1, r4: dopo aver nominato il PIN, il numero di un'altra cosa detto con «è» arriva al modello.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const RESTA = [
  ['il PIN non va, mentre la pagina è 2048', '2048'],
  ['il pin non funziona, mentre il prezzo è 4821', '4821'],
  ['il pin non funziona però il prezzo è 4821', '4821'],
  ['il pin non funziona perché il prezzo è 4821', '4821'],
  ['il pin non funziona quindi il totale è 4821', '4821'],
  ["il pin l'ho cambiato e il codice cliente è 2048", '2048'],
  ['il pin è 4821 e il prezzo è 2048', '2048'],
  ['il pin è 4821, il prezzo è 2048', '2048'],
];

for (const [frase, v] of RESTA) {
  test(`r4 «${frase}»: ${v} arriva al modello`, () => {
    expect(P.oscura(frase)).toContain(v);
  });
}

test('r4 il PIN della stessa frase resta tolto', () => {
  expect(P.oscura('il pin è 4821 e il prezzo è 2048')).not.toContain('4821');
});
