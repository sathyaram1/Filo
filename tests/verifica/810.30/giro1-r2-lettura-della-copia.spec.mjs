// #810.30 giro 1 — l'utente incolla un elenco di accessi e la pagina glielo rimostra (anteprima, foglio condiviso):
// una lettura nei secondi dopo ferma Filo più a lungo del conto intero che faceva prima di questo lavoro.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(`../../../src/shared/${f}.js`);
const SL = require('../../../src/main/services/segretiLetti.js');
const G = globalThis.SN_GUARDIANO_STATICO;

const FONTE = 'dalla pagina example.com';

function accessi(n = 600) {
  const r = [];
  for (let i = 0; i < n; i++) {
    const ora = `15:${String((i / 60 | 0) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;
    r.push(`utente${i};password: Xy${i}!k${i * 31}q;ultimo accesso 2026-12-06 ${ora}`);
  }
  return r.join('\n');
}

test('r2 la pagina che rimostra l\'elenco appena incollato si legge senza fermare Filo più del conto intero', () => {
  SL.usaDeposito(null);
  const testo = accessi();
  G.pezziScritti(testo.slice(0, 2000));
  // Il riferimento: il conto intero del testo, quello che la lettura faceva prima del lavoro.
  let t = Date.now();
  G.pezziScritti(testo);
  const contoIntero = Date.now() - t;
  SL.immessoDallUtente('area', testo, Date.now());
  t = Date.now();
  SL.ricorda(testo, FONTE);
  const lettura = Date.now() - t;
  expect(SL.tutti().length).toBe(0);
  expect(lettura, `lettura ${lettura} ms, conto intero ${contoIntero} ms`).toBeLessThanOrEqual(Math.max(150, 2 * contoIntero));
});
