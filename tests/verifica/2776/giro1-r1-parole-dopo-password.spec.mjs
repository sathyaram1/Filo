// Verifica #2776, giro 1: le frasi che parlano della password senza darla arrivano intere al correttore, anche quando
// non usano le parole degli esempi. r1: varianti vicine agli esempi del pacchetto che il ramo copre ancora.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const C = require('../../../src/main/services/correttoreRiservati.js');

const INTERE = {
  'passi dopo «Ecco come cambiare la password:»': 'Ecco come cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
  'passi dopo «Se hai dimenticato la password:»': 'Se hai dimenticato la password:\n- Apri Impostazioni\n- Premi Sicurezza',
  'passi dopo «Cambiare la password:»': 'Cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
  'cella «Password: caratteri» di una tabella di requisiti': '| Campo | Regola |\n|---|---|\n| Password: caratteri | 12 |',
  '«password e» seguito da un verbo': 'metti la password e premi invio',
  '«password e» con «Accedi»': 'inserisci la password e premi Accedi',
  'voce di menu «Password e sicurezza»': 'Password e sicurezza',
  '«Era» con un aggettivo diverso': 'Ti ricordi la password? Era difficile',
  '«Era facile»': 'Ti ricordi la password? Era facile',
  'cambio «in ufficio»': 'ho cambiato la password in ufficio',
  'cambio «in questi giorni»': 'la password è cambiata in questi giorni',
  '«deve restare segreta»': 'la password deve restare segreta',
  '«dovrebbe bastare»': 'la password dovrebbe bastare',
  '«viene rifiutata»': 'la password viene rifiutata',
  '«smarrita va recuperata»': 'la password smarrita va recuperata',
  'inglese «was leaked»': 'my password was leaked',
  '«password reset»': 'il password reset non arriva',
  'codice con await': 'const password = await chiediPassword(utente);',
  'codice con prompt': "let password = prompt('Scrivi la password');",
  'codice con un confronto': 'if (password === confirmPassword) salva();',
};
for (const [nome, testo] of Object.entries(INTERE)) {
  test(`r1 ${nome}: arriva intero al correttore`, () => {
    expect(C.oscura(testo)).toBe(testo);
  });
}

const RISPOSTE = {
  'risposta «in fretta» sotto «Come hai cambiato la password?»': ['Come hai cambiato la password?', 'in fretta'],
  'risposta «Bitwarden» sotto «Che password manager usi?»': ['Che password manager usi?', 'Bitwarden'],
};
for (const [nome, [sopra, campo]] of Object.entries(RISPOSTE)) {
  test(`r1 ${nome}: arriva intera al correttore`, () => {
    const out = C.richiestaSenzaRiservati({ sopra, campo, campoDa: 0, prima: '', nuovo: campo, dopo: '' });
    expect(out.nuovo).toBe(campo);
  });
}

test('r1 le password vere dette nelle stesse forme restano coperte', () => {
  for (const [testo, segreto] of [
    ['la password è gattonero', 'gattonero'],
    ['ho cambiato la password in gattonero', 'gattonero'],
    ['Ti ricordi la password? Era gattonero', 'gattonero'],
    ['password wifi gattonero', 'gattonero'],
  ]) expect(C.oscura(testo)).not.toContain(segreto);
});
