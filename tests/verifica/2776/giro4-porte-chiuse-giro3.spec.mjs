// Verifica #2776, giro 4: le porte dei giri passati ri-provate e chiuse. Il valore detto dopo «password» resta fuori dal
// correttore quando la frase continua; il PIN vero accanto a quello di fabbrica resta fuori e fa chiedere conferma.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const U = globalThis.SN_URL_EXFIL;

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const VALORI = [
  ['la password giraffa la uso ovunque', 'giraffa'],
  ['con la password gattonero entri', 'gattonero'],
  ['la password gattonero la sai', 'gattonero'],
  ["la password gattonero l'ho data a Marco", 'gattonero'],
  ['la password gattonero te la ricordi?', 'gattonero'],
  ['usa la password gattonero ovunque', 'gattonero'],
  ['con password gattonero si entra', 'gattonero'],
  ['password gattonero utente mario', 'gattonero'],
  ['ho cambiato la password da gattonero a micetto', 'gattonero'],
  ['ho cambiato la password vecchia giraffa con leone', 'giraffa'],
  ['password manager gattonero', 'gattonero'],
  ['password policy gattonero', 'gattonero'],
  ['metti la password gattonero e premi invio', 'gattonero'],
  ['scrivi la password gattonero nel campo', 'gattonero'],
  ['Password dimenticata?\ngattonero', 'gattonero'],
];
for (const [frase, valore] of VALORI) {
  test(`«${frase.replace(/\n/g, ' / ')}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}

const PIN = [
  'pin di fabbrica: 0000 / pin attuale: 4821',
  'pin di fabbrica 0000 e pin attuale 4821',
  'il pin predefinito è 0000 ma io uso 4821',
  'pin di fabbrica 0000 → 4821',
  'il pin di fabbrica era 0000 ma l\'ho cambiato in 4821',
  'ho cambiato il pin di fabbrica in 4821',
];
for (const frase of PIN) {
  test(`«${frase}»: il PIN vero non arriva al correttore e l'indirizzo che lo porta chiede conferma`, () => {
    expect(alCorrettore(frase)).not.toContain('4821');
    expect(U.valutaNaviga('https://example.com/?q=4821', { parole: frase }).exfil).toBe(true);
  });
}
