// #1316 giro 1 — un disco che l'utente collega mentre Filo è aperto è suo quanto quelli collegati prima: smette di
// chiedere anche se l'assistente non lancia nessun comando (terminale a mano, letture). Le lettere si simulano.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const U = require('../../../src/main/services/unitaDiRete.js');

function memoria() {
  let v;
  return { leggi: async () => v, scrivi: async (x) => { v = x; } };
}

test('r1 il disco collegato dall\'utente a Filo aperto smette di chiedere senza un comando dell\'assistente', async () => {
  const ora = new Map([['p:', '\\\\nas\\foto']]);
  const u = U.crea({ win: true, elenco: async () => new Map(ora), deposito: memoria() });
  await u.avvia();
  expect(u.diUtente('p:')).toBe(true);
  // L'utente collega H: da Esplora risorse, poi lavora nel terminale di Filo: il primo ls può ancora chiedere.
  ora.set('h:', '\\\\srv\\ufficio');
  u.diUtente('h:');
  await expect.poll(() => u.diUtente('h:'), { timeout: 10_000 }).toBe(true);
});

test('una lettera collegata da un comando di Filo continua a chiedere', async () => {
  const ora = new Map();
  const u = U.crea({ win: true, elenco: async () => new Map(ora), deposito: memoria() });
  await u.avvia();
  await u.comando(async () => { ora.set('z:', '\\\\altro\\x'); });
  u.diUtente('z:');
  await new Promise((r) => setTimeout(r, 300));
  await u.fotografa();
  expect(u.diUtente('z:')).toBe(false);
});
