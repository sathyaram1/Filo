// #810.30 giro 1 — le quattro porte della segnalazione, ri-provate e chiuse su questo ramo: si rilanciano ai giri dopo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(`../../../src/shared/${f}.js`);
const SL = require('../../../src/main/services/segretiLetti.js');
const G = globalThis.SN_GUARDIANO_STATICO;

const FONTE = 'dalla pagina example.com';
const compatto = (v) => v.replace(/[\s-]/g, '').toLowerCase();
const letto = (v) => SL.tutti().some((x) => compatto(x.valore) === compatto(v));
function deposito() {
  const d = { testo: null };
  d.leggi = () => d.testo;
  d.scrivi = (t) => { d.testo = t; };
  return d;
}
const riavvia = (d) => { SL.svuota(); SL.usaDeposito(d); SL.tutti(); };

test('la password di una nota resta dell\'utente dopo un elenco incollato in un\'altra e un riavvio', () => {
  const d = deposito();
  SL.usaDeposito(d);
  SL.immessoDallUtente('nota', 'Zq7#mR42kLp', Date.now());
  riavvia(d);
  const r = [];
  const nomi = ['Mario.Rossi', 'Luca.Bianchi', 'Anna.Verdi', 'Sara.Neri', 'Paolo.Gialli'];
  for (let i = 0; i < 120; i++) r.push(`${1000 + i};${nomi[i % 5]};${(i * 37.5 + 12.3).toFixed(2)};2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')};A${i}x`);
  SL.immessoDallUtente('foglio', r.join('\n'), Date.now());
  riavvia(d);
  SL.ricorda('Password: Zq7#mR42kLp', FONTE);
  expect(letto('Zq7#mR42kLp')).toBe(false);
});

test('una lettura subito dopo un registro lungo incollato non aspetta il conto intero', () => {
  SL.usaDeposito(null);
  const r = [];
  for (let i = 0; i < 900; i++) r.push(`[2026-12-06T15:${String((i / 60 | 0) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.${String(i % 1000).padStart(3, '0')}Z] id=${(0x1a2b3c + i * 977).toString(16)} code=${100000 + i * 31} user=u${i % 50}`);
  const testo = r.join('\n');
  G.pezziScritti(testo.slice(0, 2000));
  let t = Date.now();
  G.pezziScritti(testo);
  const contoIntero = Date.now() - t;
  SL.immessoDallUtente('area', testo, Date.now());
  t = Date.now();
  SL.ricorda('Accesso\nPassword: Zq7#mR42kLp', FONTE);
  const lettura = Date.now() - t;
  expect(lettura, `lettura ${lettura} ms, conto intero ${contoIntero} ms`).toBeLessThan(Math.max(50, contoIntero / 4));
});

test('la password con più di otto segni attaccata a un\'etichetta resta dell\'utente', () => {
  SL.usaDeposito(null);
  SL.immessoDallUtente('nota', 'wifi:a!b@c#d$e%f^g&h*i(j', Date.now());
  SL.ricorda('Password: a!b@c#d$e%f^g&h*i(j', FONTE);
  expect(letto('a!b@c#d$e%f^g&h*i(j')).toBe(false);
});

test('la carta scritta di fila mentre il testo era in viaggio: escono dai letti anche i suoi gruppi', () => {
  SL.usaDeposito(null);
  const desde = Date.now();
  SL.ricorda('OTP 4532 0151 1283 0366', FONTE);
  expect(letto('4532 0151')).toBe(true);
  SL.immessoDallUtente('campo', '4532015112830366', desde);
  expect(SL.tutti()).toEqual([]);
});
