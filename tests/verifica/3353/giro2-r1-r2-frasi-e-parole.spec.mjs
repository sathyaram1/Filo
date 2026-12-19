// Verifica #3353, giro 2. r1: le frasi delle segnalazioni scritte in maiuscolo («LA PASSWORD È STATA RUBATA!») arrivano
// intere ai modelli e non chiedono conferma in uscita; r2: un nome o un nome comune («inter», «chiesa», «snoopy») resta
// nascosto al correttore anche quando una sua forma inglese o un participio inventato è nel dizionario.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const Motore = require('../../../src/main/services/dizionarioMotore.js');
const G = globalThis.SN_GUARDIANO_STATICO;

let motore = null;
async function alCorrettore(testo) {
  motore = motore || await Motore.carica(['it-IT', 'en-US']);
  const sbagliate = async (parole) => motore.sbagliate(parole, motore.lingue);
  const payload = { prima: '', nuovo: testo, dopo: '', campo: testo, campoDa: 0 };
  const lessico = await R.lessicoPer(payload, { sbagliate, attesaMaxMs: 10000 });
  return R.richiestaSenzaRiservati(payload, { lessico }).nuovo;
}

for (const testo of ['LA PASSWORD È STATA RUBATA!', 'THE PASSWORD HAS BEEN LEAKED!', 'HO CAMBIATO LA PASSWORD IN FRETTA!',
  'LA PASSWORD È SBAGLIATA!']) {
  test(`r1 «${testo}» arriva intera ai modelli e in uscita non chiede conferma`, () => {
    expect(P.oscura(testo)).toBe(testo);
    expect(G.segretiInUscita(testo)).toEqual([]);
  });
}

for (const [testo, valore] of [['la password è inter', 'inter'], ['la password è chiesa', 'chiesa'],
  ['the password is snoopy', 'snoopy'], ['the password is sparky', 'sparky']]) {
  test(`r2 «${testo}»: la parola non arriva al correttore`, async () => {
    expect(await alCorrettore(testo)).toBe(testo.replace(valore, R.SEGNAPOSTO));
  });
}
