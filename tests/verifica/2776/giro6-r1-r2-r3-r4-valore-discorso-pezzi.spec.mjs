// Verifica #2776, giro 6, col dizionario di Filo come nell'app: password dette che su main erano coperte e qui partono
// (r1 dopo «è» o in fondo alla frase, r2 nelle righe con la forma del codice), parole ancora tolte (r3), pezzi letti da soli (r4).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const Motore = require('../../../src/main/services/dizionarioMotore.js');

let motore = null;
test.beforeAll(async () => { motore = await Motore.carica(['it-IT', 'en-US']); });

async function pezzi(prima, nuovo, campo = prima + nuovo) {
  const p = { prima, nuovo, dopo: '', campo, campoDa: 0 };
  const lessico = await R.lessicoPer(p, { sbagliate: (x) => motore.sbagliate(x), attesaMaxMs: 20000 });
  return R.richiestaSenzaRiservati(p, { lessico });
}
const alCorrettore = async (campo) => (await pezzi('', campo)).nuovo;

const R1 = [
  ['le password sono gattonero per il pc e micetto per il wifi', 'micetto'],
  ['la password è gattonero per il pc e micetto per il wifi', 'micetto'],
  ['la password è gattonero per il pc o micetto per il wifi', 'micetto'],
  ['le password sono gattonero (pc) e micetto (wifi)', 'micetto'],
  ['le password sono gattonero e micetto e topolino', 'micetto'],
  ['la password è quindi gattonero', 'gattonero'],
  ['la password è poi gattonero', 'gattonero'],
  ['la password è con la maiuscola Gattonero', 'Gattonero'],
  ['la password è come il gatto gattonero', 'gattonero'],
  ['the password is all lowercase gattonero', 'gattonero'],
  ['la password è solo Marco', 'Marco'],
  ['password primavera', 'primavera'],
  ['la password del wifi primavera', 'primavera'],
  ['usa la password estate', 'estate'],
  ['utente mario password natale', 'natale'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${frase}»: ${valore} non arriva al correttore`, async () => {
    expect(await alCorrettore(frase)).not.toContain(valore);
  });
}

const R2 = [
  ['Server=db;User Id=sa;Password=mioCane;', 'mioCane'],
  ['DB_PASSWORD=mioCane;', 'mioCane'],
  ['MYSQL_PASSWORD=forza_roma;', 'forza_roma'],
  ['password = mio_cane;', 'mio_cane'],
  ['password = passerotto;', 'passerotto'],
  ['login(password=mioCane)', 'mioCane'],
  ['Accesso (utente mario, password gattonero);', 'gattonero'],
  ['Wifi ospiti (piano 2): utente ospite, password gattonero;', 'gattonero'],
  ['utente = mario; password gattonero;', 'gattonero'],
];
for (const [frase, valore] of R2) {
  test(`r2 «${frase}»: ${valore} non arriva al correttore`, async () => {
    expect(await alCorrettore(frase)).not.toContain(valore);
  });
}

const R3 = [
  'creare una password robusta richiede fantasia',
  'una password lunga protegge meglio',
  'cambio password obbligatorio al primo accesso',
  'La password è la data di nascita di mia madre.',
  'La password è già stata usata.',
  'Password dimenticata? Scrivici.',
  'password protected document',
  'The password I sent you yesterday is no longer valid.',
  'Make sure the password is strong enough.',
  '<input type="password" name="password" placeholder="Password">',
  'ho dimenticato la password del portale scolastico',
  'la password purtroppo è andata persa',
  'enter your password below',
  'La password è rimasta invariata.',
  'La password è un problema.',
  'gestione password aziendali',
  'scadenza password imminente',
  'ho ricevuto il pin il 3 marzo 2024',
];
for (const frase of R3) {
  test(`r3 «${frase}» arriva intera al correttore`, async () => {
    expect(await alCorrettore(frase)).toBe(frase);
  });
}

const R4 = [
  ['la password arriva ', 'per sms'],
  ['la password verrà ', 'inviata per email'],
  ['devo aggiornare la password entro ', 'venerdì'],
  ['Bitwarden è il password ', 'manager'],
  ['ho perso la password durante ', 'il trasloco'],
];
for (const [prima, nuovo] of R4) {
  test(`r4 «${prima}|${nuovo}»: divisa in due pezzi arriva intera come tutta insieme`, async () => {
    expect(await alCorrettore(prima + nuovo)).toBe(prima + nuovo);
    const x = await pezzi(prima, nuovo);
    expect(x.prima + x.nuovo).toBe(prima + nuovo);
  });
}
