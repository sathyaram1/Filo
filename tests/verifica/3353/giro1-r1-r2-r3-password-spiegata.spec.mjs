// Verifica #3353, giro 1. r1: una password di lettere col punto esclamativo resta tolta dal cancello dei modelli e
// fermata in uscita; r2: le frasi che spiegano la password arrivano intere al correttore anche in inglese e al
// superlativo; r3: una cella che dice com'è la password arriva intera come la stessa parola in una frase.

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

for (const [testo, valore] of [
  ['la password è Gattonero!', 'Gattonero'], ['la mia password è Juventus!', 'Juventus'],
  ['la password del wifi è Fragola!', 'Fragola'], ['la nuova password è Topolino!', 'Topolino'],
]) {
  test(`r1 «${testo}»: non arriva ai modelli e in uscita chiede conferma`, () => {
    expect(P.oscura(testo)).not.toContain(valore);
    expect(G.segretiInUscita(testo).length).toBeGreaterThan(0);
  });
}
test('r1 «Password: Estate!» in uscita chiede conferma', () => {
  expect(G.segretiInUscita('Password: Estate!').length).toBeGreaterThan(0);
});

for (const testo of [
  'my password was stolen', 'my password was hacked', 'the password got leaked!', 'the password is too simple',
  'the password is easy to guess', 'the password is written on the fridge', 'la password è lunghissima',
  'la password è condivisa con il team',
]) {
  test(`r2 «${testo}» arriva intera al correttore`, async () => {
    expect(await alCorrettore(testo)).toBe(testo);
  });
}

for (const cella of ['Attiva', 'Disattivata', 'Sospesa', 'Cifrata']) {
  test(`r3 «| Password: | ${cella} |» arriva intera ai due cancelli`, async () => {
    const t = `| Password: | ${cella} |`;
    expect(await alCorrettore(`la password è ${cella.toLowerCase()}`)).toBe(`la password è ${cella.toLowerCase()}`);
    expect(P.oscura(t)).toBe(t);
    expect(await alCorrettore(t)).toBe(t);
  });
}
