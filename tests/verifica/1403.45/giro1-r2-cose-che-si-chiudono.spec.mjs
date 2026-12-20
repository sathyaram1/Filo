// Verifica #1403.45, giro 1: il possessivo che fa passare il codice del pacco non deve far passare quello di ciò che
// si chiude a chiave. r2: su main queste frasi arrivavano al modello col segnaposto, sul ramo col numero.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const R2 = {
  'della mia banca': ['Il codice della mia banca è 482913', '482913'],
  'of my bank': ['The code of my bank is 482913', '482913'],
  'del mio ufficio': ['Il codice del mio ufficio è 4829', '4829'],
  'of my office': ['The code of my office is 4829', '4829'],
  'del mio condominio': ['Il codice del mio condominio è 4829', '4829'],
  'della mia macchina': ['Il codice della mia macchina è 4829', '4829'],
  'of my car': ['The code of my car is 4829', '4829'],
  'della mia valigia': ['Il codice della mia valigia è 4829', '4829'],
  'of my suitcase': ['The code of my suitcase is 4829', '4829'],
  'della mia bici': ['Il codice della mia bici è 4829', '4829'],
  'of my padlock': ['The code of my padlock is 4829', '4829'],
  'of my vault': ['The code of my vault is 4829', '4829'],
  'del mio router': ['Il codice del mio router è 48291375', '48291375'],
  'del mio profilo': ['Il codice del mio profilo è 482913', '482913'],
  'della mia stanza': ['Il codice della mia stanza è 4829', '4829'],
  'della mia cantina': ['Il codice della mia cantina è 4829', '4829'],
  'del mio box': ['Il codice del mio box è 4829', '4829'],
  'of my flat': ['The code of my flat is 4829', '4829'],
  'of my room': ['The code of my room is 4829', '4829'],
};
for (const [nome, [frase, valore]] of Object.entries(R2)) {
  test(`r2 il codice ${nome} non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain(valore);
  });
}
