// Verifica #3336, giro 2: un CSV con una riga sola di dati non lascia arrivare ai modelli la colonna segreta, in prima
// posizione o col nome composto, come non la lascia arrivare con due righe.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => C.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const CASI = {
  'password in prima colonna, poi l\'indirizzo (porta del giro 1)': 'password,url\ngattonero,https://a.it',
  'password in prima colonna, poi il sito': 'password,sito\ngattonero,gmail.com',
  'Password in prima colonna, intestazione maiuscola': 'Password,URL\ngattonero,https://a.it',
  'password in prima colonna, col punto e virgola': 'password;url\ngattonero;https://a.it',
  'password in prima colonna, col tabulatore': 'password\turl\ngattonero\thttps://a.it',
  'login_password in prima colonna': 'login_password,nome\ngattonero,Mario',
  'login_password in seconda colonna': 'utente,login_password\nmario,gattonero',
  'db_password in seconda colonna': 'utente,db_password\nmario,gattonero',
  'passwordLogin in seconda colonna': 'utente,passwordLogin\nmario,gattonero',
  'password_login in seconda colonna': 'utente,password_login\nmario,gattonero',
  'nuova password in seconda colonna': 'utente,nuova password\nmario,gattonero',
};
for (const [nome, testo] of Object.entries(CASI)) {
  test(`r1 ${nome}: né il cancello dei modelli né il correttore la lasciano passare`, () => {
    expect(P.oscura(testo)).not.toContain('gattonero');
    expect(alCorrettore(testo)).not.toContain('gattonero');
  });
}
