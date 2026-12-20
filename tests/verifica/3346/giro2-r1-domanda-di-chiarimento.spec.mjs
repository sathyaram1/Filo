// Verifica #3346, giro 2, r1: sotto chi chiede il PIN, una domanda di chiarimento («quale carta?») non chiude la richiesta.
// Su main il PIN dato dopo il chiarimento era tolto ai modelli e riconosciuto in uscita; il ramo lo lascia passare.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const G = globalThis.SN_GUARDIANO_STATICO;

const CASI = [
  ['Marco: qual è il pin della carta?\nLuc: quale carta?\nMarco: quella blu\nLuc: 4821', '4821'],
  ['Marco: qual è il pin della carta?\nLuc: quale?\nMarco: la blu\nLuc: è 4821', '4821'],
  ['Marco: qual è il pin della carta?\nLuc: perché?\nMarco: devo pagare\nLuc: 4821', '4821'],
  ['Marco: qual è il pin della carta?\nLuc: di quale carta?\nLuc: ah ok, 4821', '4821'],
  ['Marco: qual è il pin della carta?\nLuc: quale carta?\nMarco: quella blu\nLuc: Mela77', 'Mela77'],
  ['Marco: qual è il codice del cancello?\nLuc: quale cancello?\nMarco: quello sul retro\nLuc: 4821', '4821'],
  ['[12/03/24, 10:15] Marco: qual è il pin della carta?\n[12/03/24, 10:16] Luc: quale?\n[12/03/24, 10:16] Marco: la blu\n[12/03/24, 10:17] Luc: 4821', '4821'],
];

for (const [chat, v] of CASI) {
  test(`r1 «${chat.replace(/\n/g, ' / ')}»: il PIN non arriva al modello`, () => {
    expect(P.oscura(chat)).not.toContain(v);
  });
  test(`r1 «${chat.replace(/\n/g, ' / ')}»: un'azione che lo manda a un sito lo riconosce`, () => {
    expect(G.segretiInUscita(chat).map((x) => String(x.valore))).toContain(v);
  });
}
