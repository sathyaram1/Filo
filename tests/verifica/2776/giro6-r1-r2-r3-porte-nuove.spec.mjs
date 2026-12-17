// Verifica #2776, giro 6: password in fondo alla frase, dopo i due punti o dopo «=» arrivano al correttore (r1, su main coperte),
// la scelta dell'owner sulla parola dopo «password» non vale con «per», «nel», «dopo»… (r2), parole dopo «è» ancora tolte (r3).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R1 = [
  ['pasword gattonero', 'gattonero'],
  ['passwrd gattonero', 'gattonero'],
  ['pssword gattonero', 'gattonero'],
  ['pasword wifi gattonero', 'gattonero'],
  ['la pasword del wifi gattonero', 'gattonero'],
  ['pasword gattonero.', 'gattonero'],
  ['la pasword e gattonero', 'gattonero'],
  ['la password che uso gattonero', 'gattonero'],
  ['la password che ho messo gattonero', 'gattonero'],
  ['la password che ti ho dato gattonero', 'gattonero'],
  ['la password ti dico gattonero', 'gattonero'],
  ['la password ti scrivo gattonero', 'gattonero'],
  ['la password ti mando gattonero', 'gattonero'],
  ['la password mi pare gattonero', 'gattonero'],
  ['la password si chiama gattonero', 'gattonero'],
  ['password = gattonero;', 'gattonero'],
  ['pwd = gattonero;', 'gattonero'],
  ['login(password=gattonero)', 'gattonero'],
  ['connect(user=mario, password=gattonero);', 'gattonero'],
  ['password(casa): gattonero', 'gattonero'],
  ['wifi(casa): password gattonero', 'gattonero'],
  ['Router(TIM) password gattonero', 'gattonero'],
  ['if (ok) { la password è gattonero }', 'gattonero'],
  ['password vecchia gattonero nuova micetto', 'micetto'],
  ['password old gattonero new micetto', 'micetto'],
  ['Come cambiare la password:\n1. vecchia gattonero\n2. nuova micetto', 'gattonero'],
  ['| Password: gattonero | sì |', 'gattonero'],
  ['| Password: gattonero | 12 |', 'gattonero'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${frase.replace(/\n/g, ' / ')}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}
for (const frase of ['| Password: gattonero | sì |', '| Password: gattonero | 12 |']) {
  test(`r1 «${frase}»: gattonero non arriva ai modelli`, () => {
    expect(P.oscura(frase)).not.toContain('gattonero');
  });
}

const R2 = [
  ['la password arriva per sms', 'arriva'],
  ['la password compare sullo schermo', 'compare'],
  ['la password sparisce dopo un minuto', 'sparisce'],
  ['la password appare sbagliata', 'appare'],
  ['la password giace nel cassetto', 'giace'],
  ['la password stava nel cassetto', 'stava'],
  ['la password ricevuta per mail non funziona', 'ricevuta'],
  ['la password generata dal sito è lunga', 'generata'],
];
for (const [frase, parola] of R2) {
  test(`r2 «${frase}»: ${parola} arriva al correttore`, () => {
    expect(alCorrettore(frase)).toBe(frase);
  });
}

const R3 = [
  'la password è stata rubata',
  'la password è stata violata',
  'il sito dice che la password è compromessa',
  'la password è necessaria per accedere',
  'username e password sono obbligatori',
  'Ti ricordi la password? Purtroppo no',
  'Ti ricordi la password? No, purtroppo',
  'for the password field, use a strong one',
  'Password: durata massima',
];
for (const frase of R3) {
  test(`r3 «${frase}» arriva intera al correttore`, () => {
    expect(alCorrettore(frase)).toBe(frase);
  });
}
