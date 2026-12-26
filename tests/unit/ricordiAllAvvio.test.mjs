// #3271: i vettori degli scambi vecchi si fanno anche all'avvio, senza aspettare una domanda né una risposta. Senza
// questo giro la prima domanda dopo un aggiornamento non troverebbe niente. Che il giro parta caricando l'archivio
// della chat lo dicono le prove sull'app: dopo una risposta usa gli stessi collegamenti (tests/chat-non-aspetta.spec.mjs).

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
globalThis.chrome = globalThis.chrome || { storage: { local: { async get() { return {}; }, async set() {}, async remove() {} } } };
require('../../src/main/services/loader.js');
const A = globalThis.SN_CONST.ACTIONS;

const impostazioni = {
  useDefaultModels: false,
  apiKeys: { openrouter: 'k-test' },
  models: { [A.FILO_CHAT_CORSIA]: 'jev' },
  modelRegistry: { jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
  security: {},
};
globalThis.SN_STORAGE.getSettings = async () => impostazioni;
const Ricordi = require('../../src/main/services/ricordiFilo.js');
const { collega } = require('../../src/main/services/ricordiNellApp.js');

const cartella = cartellaTemporanea('ricordi-avvio-');
const ambiente = process.env.NODE_ENV;
after(() => {
  if (ambiente === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = ambiente;
  togliCartella(cartella);
});

function scambioVecchio(chat, domanda) {
  const ts = new Date(Date.now() - 40 * 24 * 3600 * 1000);
  return { chat, titolo: domanda, messaggi: [
    { chat, role: 'user', text: domanda, ts: ts.toISOString() },
    { chat, role: 'filo', text: 'Fatto.', ts: new Date(ts.getTime() + 5000).toISOString() },
  ] };
}

// L'avvio come lo fa l'app: `collega` e poi solo il tempo che passa. Torna i testi mandati a chi fa i vettori.
async function avvia(t, { corsia }) {
  process.env.NODE_ENV = 'production';
  impostazioni.models[A.FILO_CHAT_CORSIA] = corsia;
  Ricordi.azzera();
  fs.rmSync(path.join(cartella, 'ricordi.jsonl'), { force: true });
  globalThis.SN_IL_FILO = { percorso: () => path.join(cartella, 'filo.jsonl'), chats: async () => [scambioVecchio('c1', 'prenotiamo la trattoria'), scambioVecchio('c2', 'il corso di chitarra')] };
  const mandati = [];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  collega({
    vettori: async (testi) => { mandati.push(...testi); return { model: 'm', vectors: testi.map(() => [1]) }; },
    quantizza: (v) => v, coseno: () => 0, tentativo: () => ({ model: 'm' }),
  });
  const giri = async () => { for (let i = 0; i < 200; i += 1) await new Promise((r) => setImmediate(r)); };
  await giri();
  assert.equal(mandati.length, 0, 'mentre Filo si apre non parte niente');
  t.mock.timers.tick(10_000);
  await giri();
  t.mock.timers.reset();
  return mandati;
}

test('dieci secondi dopo l\'apertura partono i vettori di tutti gli scambi vecchi che non ne hanno', async (t) => {
  const mandati = await avvia(t, { corsia: 'jev' });
  assert.equal(mandati.length, 2);
  assert.match(mandati.join('\n'), /trattoria[\s\S]*chitarra|chitarra[\s\S]*trattoria/);
  assert.equal((await Ricordi.carica()).size, 2, 'la prima domanda li trova già');
});

test('col modello di decisione spento all\'avvio non parte nessun testo', async (t) => {
  assert.deepEqual(await avvia(t, { corsia: '' }), []);
});
