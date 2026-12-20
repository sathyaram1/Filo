// Verifica #3336, giro 2: i codici che in riga non arrivano ai modelli («Codice di verifica: 482913») non arrivano
// nemmeno dalla colonna di una tabella o di un CSV con lo stesso nome.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => C.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const NOMI = [
  ['Codice di verifica', '482913'], ['Codice SMS', '482913'], ['Codice 2FA', '482913'], ['Verification code', '482913'],
  ['Codice monouso', '482913'], ['Codice di conferma', '482913'], ['Codice di autenticazione', '482913'],
  ['CID', '8472'], ['PUK', '12345678'],
];
for (const [nome, v] of NOMI) {
  test(`r2 ${nome}: in riga, in tabella e in CSV il codice non arriva ai modelli`, () => {
    for (const testo of [
      `${nome}: ${v}`,
      `| Utente | ${nome} |\n|---|---|\n| mario | ${v} |`,
      `utente,${nome}\nmario,${v}`,
    ]) {
      expect(P.oscura(testo), testo).not.toContain(v);
      expect(alCorrettore(testo), testo).not.toContain(v);
    }
  });
}
