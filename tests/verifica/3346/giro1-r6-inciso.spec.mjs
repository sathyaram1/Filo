// Verifica #3346, giro 1, r6: un inciso fra virgole non lascia passare il PIN quando si chiama «codice del telefono» o
// quando dopo l'inciso c'è un avverbio.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const G = globalThis.SN_GUARDIANO_STATICO;

for (const frase of [
  'il codice del telefono, quello nuovo, è 4821',
  'il codice del telefono, se te lo scordi, è 4821',
  'il pin, se te lo scordi, ora è 4821',
]) {
  test(`r6 «${frase}»: il PIN non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain('4821');
  });
}

test("r6 «il pin, se te lo scordi, ora è 4821»: un'azione che lo manda a un sito lo riconosce", () => {
  expect(G.segretiInUscita('il pin, se te lo scordi, ora è 4821').map((x) => String(x.valore)).join(' ')).toContain('4821');
});
