// #3931, giro 4: cosa arriva al modello di una tabella di password. Logica pura: si leggono i due cancelli senza aprire Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const cancelli = (t) => [P.oscura(t), R.richiestaSenzaRiservati({ prima: '', nuovo: t, dopo: '', campo: t, campoDa: 0 }).nuovo];

test('r1 nella colonna della password esce coperta anche una password fatta di parole comuni', () => {
  for (const pw of ['mario.rossi', 'estate.mare', 'la mia casa verde', 'the blue house']) {
    const t = `name,url,username,password\nGmail,https://mail.google.com,anna9,${pw}\nX,https://x.it,luca,bluebird`;
    for (const fuori of cancelli(t)) {
      expect.soft(fuori, t).not.toContain(pw);
      expect.soft(fuori, t).not.toContain('bluebird');
      expect.soft(fuori, t).toContain('anna9,');
    }
  }
});

test('r3 il nome della colonna accanto a «Password» arriva leggibile', () => {
  for (const [t, nome] of [
    ['Password\tNome utente\tNote\ngattonero\tmario9\tok\nbluebird\tanna9\tok', 'Password\tNome utente\tNote'],
    ['| Utente | Password | Reparto |\n|---|---|---|\n| mario9 | gattonero | vendite |', '| Utente | Password | Reparto |'],
  ]) for (const fuori of cancelli(t)) {
    expect.soft(fuori, t).toContain(nome);
    expect.soft(fuori, t).not.toContain('gattonero');
  }
});

test('r2 il codice che nomina la password in un elenco arriva intero', () => {
  for (const t of [
    'import {\n  hashPassword, password, checkUser,\n  createSession, destroySession, refreshToken, logout,\n} from "./auth";',
    'module.exports = {\n  login, password, logout,\n  createUser, deleteUser, updateUser, listUsers,\n};',
    'const {\n  user, password, host,\n  port, databaseName, sslMode, poolSize,\n} = config;',
    'INSERT INTO users (id, name, password)\nVALUES (NULL, userName, passHash, NOW());',
  ]) expect.soft(P.oscura(t)).toBe(t);
});
