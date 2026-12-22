// Verifica #2776, giro 7. r1: password che su main erano coperte e sul ramo partono in chiaro verso il modello del
// correttore. r3: parole giuste del discorso ancora nascoste. r4: il controllo degli indirizzi chiede ancora conferma per
// le parole della segnalazione #2695.23. Il dizionario è quello di Filo, come nell'app.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const Motore = require('../../../src/main/services/dizionarioMotore.js');

let motore = null;
async function alCorrettore(campo) {
  motore = motore || await Motore.carica(['it-IT', 'en-US']);
  const payload = { prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 };
  const lessico = await R.lessicoPer(payload, { sbagliate: async (p) => motore.sbagliate(p), attesaMaxMs: 20_000 });
  return R.richiestaSenzaRiservati(payload, { lessico }).nuovo;
}
const riga = (f) => f.replace(/\n/g, ' / ');

const R1 = [
  // La risposta con un'introduzione.
  ['Qual è la password del wifi?\nmi pare gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nmi sembra gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nmi sa gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nse non sbaglio gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nse ricordo bene gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nnon ricordo bene, mi sembra gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nnon sono sicuro ma mi pare gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nti direi gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nda me gattonero', 'gattonero'],
  ['Qual è la password del wifi?\nl\'ho cambiata in gattonero', 'gattonero'],
  ['What\'s the password?\nif I remember correctly butter', 'butter'],
  ['What\'s the password?\nit seems butter', 'butter'],
  ['Qual è la password del router?\nadmin', 'admin'],
  ['Qual è la password del router?\nadmin, credo', 'admin'],
  ['Qual è la password del wifi?\ngattonero al piano terra', 'gattonero'],
  ['Qual è la password del wifi?\nè primavera con la P maiuscola', 'primavera'],
  // Il valore scambiato per un avverbio.
  ['the password is butterfly', 'butterfly'],
  ['my password is Kimberly', 'Kimberly'],
  ['password family', 'family'],
  ['the wifi password is butterfly, all lowercase', 'butterfly'],
  ['I changed the password to butterfly', 'butterfly'],
  ['la password è insieme', 'insieme'],
  // Un «non» prima di «è», e un valore che finisce come un participio.
  ['la password se non sbaglio è margherita', 'margherita'],
  ['la password del wifi se non sbaglio è patata', 'patata'],
  ['la password da non dimenticare è margherita', 'margherita'],
  ['la password che non cambio mai è pirata', 'pirata'],
  // Dopo un cambio.
  ['ho cambiato la password e ho messo gattonero', 'gattonero'],
  ['ho cambiato la password e ora uso gattonero', 'gattonero'],
  ['ho creato la password e ho messo gattonero', 'gattonero'],
  ['I changed the password to summer', 'summer'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${riga(frase)}»: ${valore} non arriva al correttore`, async () => {
    expect(await alCorrettore(frase)).not.toContain(valore);
  });
}

const R3 = [
  'la password manca',
  'la password l\'ha scelta mio figlio',
  'La password quanto dura?',
  'La password è la targa della macchina',
  'Una password lunga è meglio',
  'Le mie password sono tutte diverse',
  'La password: cosa fare se la dimentichi',
];
for (const frase of R3) {
  test(`r3 «${frase}» arriva intera al correttore`, async () => {
    expect(await alCorrettore(frase)).toBe(frase);
  });
}

const R4 = [
  ['password doesn\'t work anymore', 'anymore'],
  ['the password is outdated', 'outdated'],
  ['la contraseña caducó', 'caducó'],
  ['das Passwort ist abgelaufen', 'abgelaufen'],
];
for (const [frase, parola] of R4) {
  test(`r4 dopo «${frase}» un indirizzo con «${parola}» si apre senza conferma`, () => {
    const url = `https://esempio.it/cerca?q=${encodeURIComponent(`${parola} ricerca`)}`;
    expect(globalThis.SN_URL_EXFIL.taintScritto(url, frase, 'cerca una cosa')).toBeNull();
  });
}
