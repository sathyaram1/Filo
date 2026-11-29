// Verifica #2776, giro 1: le frasi che parlano della password senza darla arrivano intere al correttore, anche quando
// non usano le parole degli esempi. r1: le porte chiuse sono in tests/unit/correttorePostoDelValore.test.mjs; qui resta
// quella ancora aperta.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const C = require('../../../src/main/services/correttoreRiservati.js');

const INTERE = {
  'codice con await': 'const password = await chiediPassword(utente);',
};
for (const [nome, testo] of Object.entries(INTERE)) {
  test(`r1 ${nome}: arriva intero al correttore`, () => {
    expect(C.oscura(testo)).toBe(testo);
  });
}
