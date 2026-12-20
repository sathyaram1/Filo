// Verifica #1403.45, giro 1: chi chiede del suo pacco deve poterne dare il numero al modello, in qualunque frase.
// r1: il pacco vale come identificativo solo in «il codice del mio pacco è …»; le altre frasi comuni lo tolgono ancora.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const R1 = {
  'col «il» davanti al numero': 'Il codice del mio pacco è il 482913',
  'col nome del corriere': 'Il codice del mio pacco Amazon è 482913',
  'col verbo avere': 'Il mio pacco ha il codice 482913',
  'con «con codice»': 'Ho un pacco con codice 482913',
  'col pacco detto nella frase prima': "Dov'è il mio pacco? Il codice è 482913",
  'col codice di tracciamento del pacco': 'Il codice di tracciamento del mio pacco è 482913',
  'col genitivo inglese': "My parcel's code is 482913",
  'col genitivo inglese e «package»': "My package's code is 482913",
  'in inglese col nome del corriere': 'The code of my Amazon parcel is 482913',
  'in inglese col verbo avere': 'My parcel has the code 482913',
  'in olandese col possessivo': 'De code van mijn pakket is 482913',
  'in tedesco con «von meinem»': 'Der Code von meinem Paket ist 482913',
};
for (const [nome, frase] of Object.entries(R1)) {
  test(`r1 il numero del pacco arriva intero al modello, ${nome}`, () => {
    expect(P.oscura(frase)).toBe(frase);
  });
}
