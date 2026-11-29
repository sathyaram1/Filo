// Verifica #2776, giro 4: una password detta dopo «password» resta fuori dal correttore anche quando fra il nome e il
// valore, o fra due valori, c'è una parola che il ramo legge come discorso (r1). Su main tutte coperte.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R1 = [
  // seconda password dopo «o», «oppure», «e», «anzi», «cioè», «/»
  ['la password giraffa oppure leone', 'leone'],
  ['prova la password giraffa o leone', 'leone'],
  ['la password è giraffa o leone, non ricordo', 'leone'],
  ['le password sono giraffa e leone', 'leone'],
  ['le password giraffa e leone', 'leone'],
  ['la password giraffa e poi leone per il pc', 'leone'],
  ['la password giraffa anzi leone', 'leone'],
  ['la password giraffa cioè leone', 'leone'],
  ['la password giraffa / leone', 'leone'],
  ['the password is giraffa or leone', 'leone'],
  ['Qual è la password?\ngiraffa o leone', 'leone'],
  // un aggettivo o un participio della password prima del valore
  ['la password predefinita giraffa', 'giraffa'],
  ['la password generata giraffa', 'giraffa'],
  ['la password originale giraffa', 'giraffa'],
  ['la password solita giraffa', 'giraffa'],
  ['la password vera giraffa', 'giraffa'],
  ['la password usata giraffa', 'giraffa'],
  // la password ripresa con «la» prima del valore
  ['la password la cambio in giraffa', 'giraffa'],
  ['la password la metto giraffa', 'giraffa'],
  ['la password la scrivo giraffa', 'giraffa'],
  ['la password te la dico giraffa', 'giraffa'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${frase.replace(/\n/g, ' / ')}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}
