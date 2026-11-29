// Verifica #2776, giro 4: le parole del discorso a due o più parole da «password» (fuori dalla domanda D-345, che
// riguarda solo la parola subito dopo) arrivano intere al correttore (r2).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R2 = [
  'ti mando la password domani mattina',
  'non trovo la password da nessuna parte',
  'chiedi la password alla segreteria',
  'la password del wifi è attaccata al frigo',
  'per la password chiedi a Marco',
  'dopo la password premi invio',
  'type your password and press enter',
  'ho cambiato la password da Impostazioni',
  'la password in chiaro non si manda',
  'Mi dai la password? Dopo, ora sono occupato',
  '| Password: durata massima | 90 giorni |',
  'I changed the password this morning',
  'the password was reset by the admin',
  'UPDATE utenti SET password = ? WHERE id = ?',
];
for (const frase of R2) {
  test(`r2 «${frase}» arriva intera al correttore`, () => {
    test.fail(true, '#2776: restano tolte parole del discorso a due o più parole da «password»');
    expect(alCorrettore(frase)).toBe(frase);
  });
}
