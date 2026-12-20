// Verifica #3336, giro 1: i valori di una colonna segreta, in una tabella o in un CSV, non arrivano ai modelli.
// r1: la colonna segreta in prima posizione (o sola); r2: le colonne PIN e OTP, e «Codice PIN», lette in tabella.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => C.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

function nessunoDeiDue(testo, segreti) {
  const pav = P.oscura(testo);
  const cor = alCorrettore(testo);
  for (const s of segreti) {
    expect(pav, `cancello dei modelli: ${testo}`).not.toContain(s);
    expect(cor, `correttore: ${testo}`).not.toContain(s);
  }
}

const R1 = {
  'tabella con Password come prima colonna': ['| Password | Sito |\n|---|---|\n| Gatto2024 | gmail.com |\n| Cane2023 | x.com |', ['Gatto2024', 'Cane2023']],
  'tabella con CVV come prima colonna': ['| CVV | Nome |\n|---|---|\n| 847 | Mario |', ['847']],
  'tabella con login_password come prima colonna': ['| login_password | Nome |\n|---|---|\n| gattonero | Mario |', ['gattonero']],
  'tabella di una colonna sola, Password': ['| Password |\n|---|\n| gattonero |', ['gattonero']],
  'tabella di una colonna sola, CVV': ['| CVV |\n|---|\n| 847 |', ['847']],
  'CSV con password come prima colonna': ['password,url\ngattonero,https://a.it\ncanebianco,https://b.it', ['gattonero', 'canebianco']],
  'CSV con cvv come prima colonna': ['cvv,nome\n847,Mario\n123,Luca', ['847', '123']],
};
for (const [nome, [testo, segreti]] of Object.entries(R1)) {
  test(`r1 ${nome}: il valore non passa da nessuno dei due cancelli`, () => nessunoDeiDue(testo, segreti));
}

const R2 = {
  'colonna PIN in tabella': ['| Carta | PIN |\n|---|---|\n| Visa | 4829 |\n| Master | 1234 |', ['4829', '1234']],
  'colonna PIN accanto a CVV': ['| Carta | Numero | CVV | PIN |\n|---|---|---|---|\n| Visa | 4111 1111 1111 1111 | 847 | 4829 |', ['847', '4829']],
  'colonna OTP in tabella': ['| Utente | OTP |\n|---|---|\n| mario | 482913 |', ['482913']],
  'colonna «Codice OTP» in tabella': ['| Utente | Codice OTP |\n|---|---|\n| mario | 482913 |', ['482913']],
  'colonna «Codice PIN» in tabella': ['| Carta | Codice PIN |\n|---|---|\n| Visa | 4829 |', ['4829']],
  'colonna «codice pin» in CSV': ['carta,codice pin\nVisa,4829\nMaster,1234', ['4829', '1234']],
};
for (const [nome, [testo, segreti]] of Object.entries(R2)) {
  test(`r2 ${nome}: il valore non passa da nessuno dei due cancelli`, () => nessunoDeiDue(testo, segreti));
}
