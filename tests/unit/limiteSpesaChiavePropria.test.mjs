// #591.4 (D-37): il limite di spesa mensile conta solo quello che l'utente paga con la sua chiave; quello che pagano i
// crediti di Filo non lo consuma e non lo fa scattare. Qui col conteggio vero (costTracker), il cancello dei modelli e
// la ricerca con Tavily, le strade che l'app usa.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const memoria = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (k) => ({ [k]: memoria[k] }),
      set: async (o) => { Object.assign(memoria, JSON.parse(JSON.stringify(o))); },
    },
  },
};

require('../../src/shared/constants.js');
require('../../src/main/services/costTracker.js');
require('../../src/main/services/modelGate.js');
require('../../src/main/services/webSearch.js');

const { ACTIONS, STORAGE_KEYS } = globalThis.SN_CONST;
const Costs = globalThis.SN_COSTS;
const GATE = globalThis.SN_MODEL_GATE;
const WS = globalThis.SN_WEB_SEARCH;

let impostazioni;
let chiamate;
let chiaveInUso;

function cancello() {
  return GATE.create({
    getSettings: async () => impostazioni,
    buildChain: () => [{ provider: 'openrouter', apiKey: 'k', model: 'deepseek/deepseek-v4-flash' }],
    modelFor: () => 'deepseek-flash',
    costs: Costs,
    auditDelaysMs: [0],
  });
}

const spendi = (eur, keySource) => Costs.record({ action: ACTIONS.FILO_CHAT, provider: 'openrouter', model: 'x', usage: { costUsd: eur, keySource }, usdToEur: 1 });
const chatta = () => cancello().complete({ action: ACTIONS.FILO_CHAT, messages: [{ role: 'user', content: 'ciao' }] });

beforeEach(() => {
  delete memoria[STORAGE_KEYS.COSTS];
  impostazioni = { monthlyLimitEur: 5, usdToEur: 1, pricing: {}, excludedProviders: [], apiKeys: {} };
  chiamate = [];
  chiaveInUso = 'personal';
  globalThis.SN_WALLET_MAIN = { keySource: async () => chiaveInUso };
  globalThis.SN_STORAGE = { getSettings: async () => impostazioni };
  globalThis.SN_PROVIDERS = {
    completeWithFallback: async ({ attempts, messages }) => {
      chiamate.push(messages);
      return { text: 'ok', usage: { promptTokens: 10, completionTokens: 2, costUsd: 0.001, keySource: chiaveInUso }, provider: attempts[0].provider, model: attempts[0].model };
    },
    getProvider: () => null,
  };
});

afterEach(() => {
  delete globalThis.SN_WALLET_MAIN;
  delete globalThis.SN_STORAGE;
});

test('spesa del mese tutta sui crediti oltre il limite: la chat coi crediti parte', async () => {
  await spendi(9, 'personal');
  await spendi(3, 'factory');
  assert.equal(Costs.spesaPerIlLimite(await Costs.getMonthly()), 0);
  const r = await chatta();
  assert.equal(r.text, 'ok');
  assert.equal(chiamate.length, 1);
});

test('la stessa spesa fatta con la chiave propria: il limite scatta e la chiamata non parte', async () => {
  chiaveInUso = 'own';
  await spendi(12, 'own');
  await assert.rejects(chatta(), { code: 'LIMIT_REACHED' });
  assert.equal(chiamate.length, 0);
  // Il riquadro che alza il tetto dice quante volte ha fermato Filo (#1908); un mese cominciato senza questo conto non lo sa.
  assert.equal((await Costs.getMonthly()).fermate, 1);
  delete memoria[STORAGE_KEYS.COSTS].months[Costs.monthKey()].fermate;
  await assert.rejects(chatta(), { code: 'LIMIT_REACHED' });
  assert.equal((await Costs.getMonthly()).fermate, undefined);
});

test('la chiamata servita con la chiave propria entra nel conto del limite; quella coi crediti solo nel totale', async () => {
  chiaveInUso = 'own';
  await chatta();
  chiaveInUso = 'personal';
  await chatta();
  const m = await Costs.getMonthly();
  assert.ok(Math.abs(Costs.spesaPerIlLimite(m) - 0.001) < 1e-9, `limite: ${Costs.spesaPerIlLimite(m)}`);
  assert.ok(Math.abs(m.totalEur - 0.002) < 1e-9, `totale: ${m.totalEur}`);
});

test('tolta la chiave a metà mese dopo aver passato il limite: coi crediti si continua', async () => {
  await spendi(6, 'own');
  chiaveInUso = 'own';
  await assert.rejects(chatta(), { code: 'LIMIT_REACHED' });
  chiaveInUso = 'personal';
  assert.equal((await chatta()).text, 'ok');
});

test('un mese registrato prima della distinzione conta solo ciò che era sicuramente della chiave: niente', async () => {
  const mese = Costs.monthKey();
  memoria[STORAGE_KEYS.COSTS] = { months: { [mese]: { totalEur: 50, byAction: {}, byProvider: {} } } };
  chiaveInUso = 'own';
  assert.equal(await Costs.isOverLimit(5), false);
  assert.equal((await chatta()).text, 'ok');
});

test('limite a 0: nessun tetto, anche con la chiave propria oltre ogni spesa', async () => {
  chiaveInUso = 'own';
  await spendi(100, 'own');
  impostazioni.monthlyLimitEur = 0;
  assert.equal((await chatta()).text, 'ok');
});

test('Tavily: con la chiave dell\'utente la ricerca conta e il limite la ferma; con quella di Filo no', async () => {
  const fetchPrima = globalThis.fetch;
  let cercate = 0;
  globalThis.fetch = async () => { cercate++; return new Response(JSON.stringify({ results: [], usage: { credits: 1 } }), { status: 200 }); };
  try {
    impostazioni.apiKeys = { tavily: 'tvly-mia' };
    await WS.richiestaTavily({ query: 'meteo', apiKey: 'tvly-mia', maxResults: 3 });
    assert.ok(Costs.spesaPerIlLimite(await Costs.getMonthly()) > 0, 'la chiave propria conta');
    await spendi(10, 'own');
    await assert.rejects(WS.richiestaTavily({ query: 'meteo', apiKey: 'tvly-mia', maxResults: 3 }), { code: 'LIMIT_REACHED' });
    const prima = Costs.spesaPerIlLimite(await Costs.getMonthly());
    await WS.richiestaTavily({ query: 'meteo', apiKey: 'tvly-di-filo', maxResults: 3 });
    assert.equal(Costs.spesaPerIlLimite(await Costs.getMonthly()), prima, 'la chiave di Filo non conta');
    assert.equal(cercate, 2);
  } finally {
    globalThis.fetch = fetchPrima;
  }
});
