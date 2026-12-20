// Verifica #3346, giro 2, r4: un codice di sblocco di sole lettere scritto in minuscolo non arriva al modello, come la password.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');

for (const [frase, v] of [
  ['Il codice di sblocco è melaverde', 'melaverde'],
  ['Il codice del telefono è gattonero', 'gattonero'],
  ['il pin del telefono è perarossa', 'perarossa'],
]) {
  test(`r4 «${frase}»: il codice non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain(v);
  });
}

test('r4 una parola che descrive il codice resta', () => {
  expect(P.oscura('Il codice di sblocco è sbagliato')).toContain('sbagliato');
});
