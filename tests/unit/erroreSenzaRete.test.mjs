// #2988.1 — scheda che non trova il nome con il router senza Internet: quando chiedere alla rete e la riapertura
// del sito al suo ritorno (src/main/tabs/erroreSenzaRete.js). La regola «sito o rete» la prova hostResolve.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/netError.js');
const NE = globalThis.SN_NET_ERROR;
const E = require('../../src/main/tabs/erroreSenzaRete.js');

const SITO = 'https://google.com/cerca?q=1';

function schedaFinta(url) {
  const w = { url, caricati: [], distrutta: false };
  w.getURL = () => w.url;
  w.isDestroyed = () => w.distrutta;
  w.loadURL = (u) => { w.caricati.push(u); w.url = u; };
  return w;
}
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

test('#2988.1 si chiede alla rete solo per un nome non trovato', () => {
  assert.equal(E.daControllare(-105), true);
  assert.equal(E.daControllare(-137), true);
  for (const c of [-106, -102, -118, -3, 0]) assert.equal(E.daControllare(c), false, String(c));
});

test('#2988.1 «senza rete» viene dalla regola unica, col controllo del proxy saltato', async () => {
  const opzioni = [];
  const stato = async (h, o) => { opzioni.push([h, await o.diretto()]); return 'senza_rete'; };
  assert.equal(await E.senzaRete(SITO, { stato }), true);
  assert.deepEqual(opzioni, [['google.com', true]]);
  assert.equal(await E.senzaRete(SITO, { stato: async () => 'non_esiste' }), false);
  assert.equal(await E.senzaRete(SITO, { stato: async () => { throw new Error('x'); } }), false);
  assert.equal(await E.senzaRete('non un indirizzo', { stato }), false);
});

test('#2988.1 tornata la rete la scheda riapre il sito, una volta', async () => {
  let giu = true;
  let chiesti = 0;
  const stato = async () => { chiesti++; return giu ? 'senza_rete' : 'non_esiste'; };
  const wc = schedaFinta(NE.buildUrl(SITO, -105, 'ERR_NAME_NOT_RESOLVED', { senzaRete: true }));
  E.riapriAlRitorno(wc, SITO, { stato, ogni: 20 });
  // Una seconda attesa sulla stessa scheda (Riprova senza rete) prende il posto della prima.
  E.riapriAlRitorno(wc, SITO, { stato, ogni: 20 });
  await attendi(120);
  assert.ok(chiesti >= 3, 'riprova da sola mentre la rete manca');
  assert.deepEqual(wc.caricati, []);
  giu = false;
  await attendi(120);
  assert.deepEqual(wc.caricati, [SITO]);
  const dopo = chiesti;
  await attendi(80);
  assert.equal(chiesti, dopo, 'dopo la riapertura non chiede più');
});

test('#2988.1 la scheda andata altrove, o chiusa, non viene riportata sul sito', async () => {
  const stato = async () => 'esiste';
  const altrove = schedaFinta(NE.buildUrl(SITO, -105, 'ERR_NAME_NOT_RESOLVED', { senzaRete: true }));
  E.riapriAlRitorno(altrove, SITO, { stato, ogni: 20 });
  altrove.url = 'https://altro.it/';
  const chiusa = schedaFinta(NE.buildUrl(SITO, -105, 'ERR_NAME_NOT_RESOLVED', { senzaRete: true }));
  E.riapriAlRitorno(chiusa, SITO, { stato, ogni: 20 });
  chiusa.distrutta = true;
  await attendi(80);
  assert.deepEqual(altrove.caricati, []);
  assert.deepEqual(chiusa.caricati, []);
});
