// #2776 giro 2 — frasi che parlano della password senza darla arrivano intere al correttore: la forma della frase,
// non le parole degli esempi.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

const intere = (casi) => {
  const toccate = casi.filter((t) => R.oscura(t) !== t).map((t) => `${t}  =>  ${R.oscura(t)}`);
  expect(toccate).toEqual([]);
};

test('r3 tabella di requisiti: ogni voce dopo «Password:» resta', () => {
  intere(['maiuscole', 'minuscole', 'numeri', 'simboli', 'cifre', 'storico', 'rinnovo', 'tentativi', 'blocco']
    .map((c) => `| Password: ${c} | sì |`));
});

test('r3 password manager seguito dal nome del programma', () => {
  intere(['il mio password manager è Bitwarden', 'il password manager che uso è Bitwarden',
    'il miglior password manager è KeePass', 'my password manager is Bitwarden', 'il gestore delle password è Bitwarden']);
});

test('r3 codice che usa la variabile password', () => {
  intere(['if (password !== confirmPassword) return;', "if (password === '') return;", 'password = password.trim()',
    'const password = form.password.value;']);
});

test('r3 frasi sulla password con esito, risposta o giudizio', () => {
  intere([
    'la password è stata cambiata con successo', 'password cambiata con successo',
    'la password è stata aggiornata correttamente', 'la password e la mail sono giuste',
    'cambiare la password spesso è utile', 'cambiare la password ogni mese è noioso',
    'Qual è la password? Chiedi a Marco', 'Qual è la password? Te la mando dopo',
    'Hai dimenticato la password?\n- Premi il link\n- Controlla la mail',
    'the password should be longer', 'the password must be at least eight characters', 'my password stopped working',
    'il pin del bancomat è scaduto nel 2021', 'il pin mi è arrivato nel 2019',
  ]);
});
