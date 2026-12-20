// #3389 giro 1: una nota sulla password non trasforma la riga sotto in una risposta; «preciso de la contraseña» resta una
// richiesta; un indirizzo senza https dopo «password here» non è una password. Logica pura, senza aprire Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const G = globalThis.SN_GUARDIANO_STATICO;
const risposta = (campo, sopra) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0, sopra }).nuovo;

test('r1 sotto una nota sulla password, la risposta «Luca: domani ci vediamo» arriva intera al modello', () => {
  for (const sopra of ['Marco: password da cambiare', 'Promemoria: password da cambiare', 'Marco: la password del portale scade']) {
    expect(risposta('Luca: domani ci vediamo', sopra), sopra).toBe('Luca: domani ci vediamo');
    expect(risposta('Luca: stasera ci vediamo', sopra), sopra).toBe('Luca: stasera ci vediamo');
  }
  expect(risposta('Luca: gattonero', 'Marco: qual è la password?')).not.toContain('gattonero');
});

test('r2 «preciso de la contraseña» chiede la password: la risposta sotto non arriva al modello', () => {
  for (const sopra of ['Anna: preciso de la contraseña del wifi', 'Anna: preciso de la clave del wifi']) {
    expect(risposta('gatonegro', sopra), sopra).not.toContain('gatonegro');
  }
  expect(risposta('gatopreto', 'Anna: preciso da senha do wifi')).not.toContain('gatopreto');
  expect(risposta('Ordine spedito ieri', 'Preciso da subito che la password del portale scade ogni 90 giorni')).toBe('Ordine spedito ieri');
});

test('r3 un indirizzo senza https dopo «password here» non è una password; una password vera sì', () => {
  for (const t of ['Change your password here example.com/reset', 'Update password here: example.com/account',
    'Reset your password here bit.ly/3xYz9Q', 'Your password here example.com']) {
    expect(G.segretiInUscita(t).filter((x) => x.regola === 'password'), t).toEqual([]);
  }
  expect(G.segretiInUscita('password here Kx82mPq9').some((x) => x.valore === 'Kx82mPq9')).toBe(true);
});
