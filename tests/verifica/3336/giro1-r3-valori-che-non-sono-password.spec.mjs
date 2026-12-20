// Verifica #3336, giro 1: sotto un nome che descrive la password, un valore che non è una password arriva intero.
// r3: parole di configurazione fuori dall'elenco, i valori sì/no e vero/falso, la data di un cambio di password.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => C.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R3 = {
  'password_kdf': ['password_kdf: pbkdf2', 'pbkdf2'],
  'password_crypt': ['password_crypt: sha512', 'sha512'],
  'password_cipher': ['password_cipher: aes-256-gcm', 'aes-256-gcm'],
  'traduzione password_weak': ['password_weak: Troppo debole', 'Troppo debole'],
  'password: yes': ['password: yes', 'yes'],
  'password: off': ['password: off', 'off'],
  'password: true': ['password: true', 'true'],
  'password: false': ['password: false', 'false'],
  'colonna db_password con «off»': ['| Host | db_password |\n|---|---|\n| server | off |', 'off'],
  'colonna con la data del cambio di password': ['| Nome | Password cambiata il |\n|---|---|\n| Mario | 12/03/2024 |', '12/03/2024'],
};
for (const [nome, [testo, valore]] of Object.entries(R3)) {
  test(`r3 ${nome}: il valore arriva intero a tutti e due i cancelli`, () => {
    expect(P.oscura(testo), 'cancello dei modelli').toContain(valore);
    expect(alCorrettore(testo), 'correttore').toContain(valore);
  });
}
