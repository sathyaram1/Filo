// Verifica #2776, giro 5: una password detta dopo una parola che il ramo riconosce come discorso arriva al correttore
// (r1), un PIN scritto come data arriva intero (r2), parole lontane da «password» si perdono ancora (r3). Su main r1 e r2 coperti.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R1 = [
  ['come password ho messo gattonero', 'gattonero'],
  ['come password ho scelto gattonero', 'gattonero'],
  ['come password metti gattonero', 'gattonero'],
  ['per la password ho messo gattonero', 'gattonero'],
  ['la password ho messo gattonero', 'gattonero'],
  ['la password uso gattonero', 'gattonero'],
  ['la password scrivi gattonero', 'gattonero'],
  ['as password I used gattonero', 'gattonero'],
  ['for the password I chose gattonero', 'gattonero'],
  ['la password tipo gattonero', 'gattonero'],
  ['la password cioè gattonero', 'gattonero'],
  ['la password però gattonero', 'gattonero'],
  ['la password come sempre gattonero', 'gattonero'],
  ['la password come al solito gattonero', 'gattonero'],
  ['la password del wifi tipo gattonero', 'gattonero'],
  ['la password corrente gattonero', 'gattonero'],
  ['la password condivisa gattonero', 'gattonero'],
  ['la password principale gattonero', 'gattonero'],
  ['password wifi corrente gattonero', 'gattonero'],
  ['la password è qualcosa come gattonero', 'gattonero'],
  ['la password è simile a gattonero', 'gattonero'],
  ['the password like gattonero', 'gattonero'],
  ['the password as usual gattonero', 'gattonero'],
  ['Qual è la password?\nper il wifi gattonero', 'gattonero'],
  ['Qual è la password?\nCome sempre gattonero', 'gattonero'],
  ['password netflix gattonero', 'gattonero'],
  ['password gmail gattonero', 'gattonero'],
  ['password spotify gattonero grazie', 'gattonero'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${frase.replace(/\n/g, ' / ')}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}

const R2 = [
  ['il pin del bancomat 12-05-1990', '12-05-1990'],
  ['il mio pin 12-05-1990', '12-05-1990'],
  ['il pin attuale 12-05-1990', '12-05-1990'],
  ['il pin nuovo 12-05-1990', '12-05-1990'],
  ['il pin è stato 12-05-1990', '12-05-1990'],
  ['il pin che uso 12-05-1990', '12-05-1990'],
  ['il pin del bancomat 12/05/1990', '12/05/1990'],
  ['il pin è la mia data di nascita 12-05-1990', '12-05-1990'],
];
for (const [frase, valore] of R2) {
  test(`r2 «${frase}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}

const R3 = [
  'la password è troppo corta secondo il sito',
  'quando metto la password mi dice errore',
  'Mi dai la password? Sì, appena arrivo',
  'la password è sul post-it giallo',
  'le mot de passe est trop court',
];
for (const frase of R3) {
  test(`r3 «${frase}» arriva intera al correttore`, () => {
    expect(alCorrettore(frase)).toBe(frase);
  });
}
