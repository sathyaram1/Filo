// #810.30 giro 1 — un elenco di dati incollato nello STESSO testo dove l'utente ha scritto la password (sopra, nella
// stessa nota) cancella ancora il ricordo della password: dopo un riavvio un sito che la mostra la fa diventare letta.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(`../../../src/shared/${f}.js`);
const SL = require('../../../src/main/services/segretiLetti.js');

const FONTE = 'dalla pagina example.com';
const PW = 'Zq7#mR42kLp';
const GIORNO = 24 * 3600 * 1000;

function deposito() {
  const d = { testo: null };
  d.leggi = () => d.testo;
  d.scrivi = (t) => { d.testo = t; };
  return d;
}
// Come un riavvio: quello che aspetta si conta e si salva, poi si riparte dal disco.
const riavvia = (d) => { SL.svuota(); SL.usaDeposito(d); SL.tutti(); };
const letta = () => SL.tutti().some((x) => x.valore === PW);
// Un foglio di calcolo incollato: numero, nome, importo, data (circa cinquemila caratteri).
function elenco(n = 120) {
  const nomi = ['Mario.Rossi', 'Luca.Bianchi', 'Anna.Verdi', 'Sara.Neri', 'Paolo.Gialli'];
  const r = [];
  for (let i = 0; i < n; i++) {
    r.push(`${1000 + i};${nomi[i % 5]};${(i * 37.5 + 12.3).toFixed(2)};2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')};A${i}x`);
  }
  return r.join('\n');
}

test('r1 password in cima alla nota e l\'elenco incollato sotto nella stessa raffica: dopo un riavvio resta dell\'utente', () => {
  const d = deposito();
  SL.usaDeposito(d);
  SL.immessoDallUtente('nota', `${PW}\n${elenco()}`, Date.now());
  riavvia(d);
  SL.ricorda(`Password: ${PW}`, FONTE);
  expect(letta()).toBe(false);
});

test('r1 password scritta ieri nella nota, oggi l\'elenco incollato sotto: dopo un riavvio resta dell\'utente', () => {
  const d = deposito();
  SL.usaDeposito(d);
  SL.immessoDallUtente('nota', PW, Date.now());
  riavvia(d);
  // Passa un giorno e mezzo: l'impronta della password è di ieri.
  d.testo = JSON.stringify(JSON.parse(d.testo).map((x) => (x.suo ? { ...x, at: x.at - 1.5 * GIORNO } : x)));
  SL.usaDeposito(d);
  SL.tutti();
  SL.immessoDallUtente('nota', `${PW}\n${elenco()}`, Date.now());
  riavvia(d);
  SL.ricorda(`Password: ${PW}`, FONTE);
  expect(letta()).toBe(false);
});
