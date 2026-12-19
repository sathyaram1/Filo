// Verifica #3353, giro 2. r1: le frasi delle segnalazioni scritte tutte in maiuscolo («LA PASSWORD È STATA RUBATA!»)
// arrivano intere ai modelli e in uscita non chiedono conferma, come le stesse frasi in minuscolo.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const G = globalThis.SN_GUARDIANO_STATICO;

for (const testo of ['LA PASSWORD È STATA RUBATA!', 'THE PASSWORD HAS BEEN LEAKED!', 'HO CAMBIATO LA PASSWORD IN FRETTA!',
  'LA PASSWORD È SBAGLIATA!']) {
  test(`r1 «${testo}» arriva intera ai modelli e in uscita non chiede conferma`, () => {
    expect(P.oscura(testo)).toBe(testo);
    expect(G.segretiInUscita(testo)).toEqual([]);
  });
}
