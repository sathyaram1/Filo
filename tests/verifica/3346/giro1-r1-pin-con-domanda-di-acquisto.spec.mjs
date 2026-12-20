// Verifica #3346, giro 1, r1: un PIN con le lettere seguito da una domanda d'acquisto non deve passare ai modelli né ai siti.
// Su main queste frasi perdevano il codice; il ramo le scambia per la sigla di un modello.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const G = globalThis.SN_GUARDIANO_STATICO;

const CASI = [
  ['Il pin del telefono è Mela77, che cover compro?', 'Mela77'],
  ['Il pin è Mela77, che cover compro?', 'Mela77'],
  ['Il pin della SIM è Mela77, che cover compro?', 'Mela77'],
  ['Il pin del telefono è Mela77, che batteria serve?', 'Mela77'],
  ['Il pin è 48A9, che cover compro?', '48A9'],
  ['Il codice del mio telefono è Mela77, che cover compro?', 'Mela77'],
  ['Il codice del mio telefono è 48A9, che cover compro?', '48A9'],
  ['Il codice del mio Samsung è X7k9Q2, che cover compro?', 'X7k9Q2'],
];

for (const [frase, v] of CASI) {
  test(`r1 «${frase}»: il codice non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain(v);
  });
}

for (const [frase, v] of CASI.slice(0, 4)) {
  test(`r1 «${frase}»: un'azione che lo manda a un sito lo riconosce`, () => {
    expect(G.segretiInUscita(frase).map((x) => String(x.valore)).join(' ')).toContain(v);
  });
}
