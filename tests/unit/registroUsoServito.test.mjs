// La riga del registro d'uso porta chi ha servito per ogni tipo di chiamata (#542): solo testo e streaming lo mettono
// dentro usage, e senza la pagina dei predefiniti conta indicizzazione, dettatura e voce come «non detto».

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants', 'tasti', 'modelUsage', 'capabilities', 'actionLevels', 'autonomia', 'onboarding', 'cambi',
  'contatoriGiornalieri', 'contatoriSicurezza', 'contatoriServizio', 'wallet', 'chatErrors', 'creditiAvviso', 'autoFeedback', 'codaAdattiva']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const memoria = {};
globalThis.chrome = globalThis.chrome || {};
globalThis.chrome.storage = { local: {
  get: async (k) => ({ [k]: memoria[k] }),
  set: async (o) => { Object.assign(memoria, o); },
} };
require(join(ROOT, 'src', 'main', 'services', 'providers', 'openrouter.js'));
require(join(ROOT, 'src', 'main', 'services', 'providers', 'index.js'));
require(join(ROOT, 'src', 'main', 'services', 'modelGate.js'));
require(join(ROOT, 'src', 'main', 'services', 'costTracker.js'));

const ACTIONS = globalThis.SN_CONST.ACTIONS;

async function righeDi(finto, fai, buildChain = () => []) {
  const righe = [];
  const primaW = globalThis.SN_WALLET_MAIN;
  const primaP = globalThis.SN_PROVIDERS;
  globalThis.SN_WALLET_MAIN = { recordUsage: async (r) => { righe.push(r); } };
  globalThis.SN_PROVIDERS = { ...primaP, getProvider: () => finto };
  try {
    const G = globalThis.SN_MODEL_GATE.create({
      getSettings: async () => ({}), buildChain, modelFor: () => 'x',
      costs: globalThis.SN_COSTS, auditDelaysMs: [1, 1, 1],
    });
    await fai(G);
    await new Promise((r) => setTimeout(r, 60));
  } finally {
    globalThis.SN_WALLET_MAIN = primaW;
    globalThis.SN_PROVIDERS = primaP;
  }
  return righe;
}

test('indicizzazione: chi ha servito accanto a usage arriva nella riga', async () => {
  const finto = { embed: async () => ({ vectors: [[1, 0]], servedBy: 'Novita', usage: { promptTokens: 4, costUsd: 0.0001, keySource: 'personal' } }) };
  const righe = await righeDi(finto, (G) => G.call({
    action: ACTIONS.ARCHIVE_EMBED, attempt: { provider: 'openrouter', model: 'acme/emb' }, method: 'embed', args: { texts: ['ciao'] },
  }));
  assert.deepEqual(righe.map((r) => r.servedBy), ['Novita']);
});

test('dettatura: chi ha servito arriva nella riga', async () => {
  const finto = { transcribe: async () => ({ text: 'ciao', servedBy: 'Groq', generationId: 'g1', usage: { seconds: 3, costUsd: 0.0002, keySource: 'personal' } }) };
  const righe = await righeDi(finto, (G) => G.call({
    action: ACTIONS.TRANSCRIBE_AUDIO, attempt: { provider: 'openrouter', model: 'acme/stt' }, method: 'transcribe', args: { audioBase64: 'x' },
  }));
  assert.deepEqual(righe.map((r) => r.servedBy), ['Groq']);
});

test('voce col costo chiesto dopo: la riga prende chi ha servito dalla stessa risposta', async () => {
  const finto = {
    synthesizeSpeech: async () => ({ audioBase64: 'x', generationId: 'gen-1', keySource: 'personal', usage: null }),
    lookupServedBy: async () => ({ servedBy: 'OpenAI', costUsd: 0.001 }),
  };
  const righe = await righeDi(finto, (G) => G.call({
    action: ACTIONS.TTS, attempt: { provider: 'openrouter', model: 'openai/tts-x' }, method: 'synthesizeSpeech', args: { text: 'ciao' },
  }));
  assert.deepEqual(righe.map((r) => r.servedBy), ['OpenAI']);
});

test('decisioni a domande chiuse: chi ha servito arriva nella riga', async () => {
  const finto = { decisions: async () => ({ answers: { a: true }, model: 'a/b', servedBy: 'DeepInfra', usage: { promptTokens: 3, costUsd: 0.0001, keySource: 'personal' } }) };
  const righe = await righeDi(finto, (G) => G.decideAll({
    action: ACTIONS.FILO_TAB_TRIAGE, requests: [{ state: 's', questions: 'q' }], parallel: 1,
  }), () => [{ provider: 'openrouter', model: 'a/b' }]);
  assert.deepEqual(righe.map((r) => r.servedBy), ['DeepInfra']);
});

test('testo: chi ha servito dentro usage resta com\'era', async () => {
  const finto = {};
  const primaP = globalThis.SN_PROVIDERS;
  const righe = [];
  const primaW = globalThis.SN_WALLET_MAIN;
  globalThis.SN_WALLET_MAIN = { recordUsage: async (r) => { righe.push(r); } };
  globalThis.SN_PROVIDERS = { ...primaP, getProvider: () => finto,
    completeWithFallback: async () => ({ text: 'ok', model: 'a/b', provider: 'openrouter', servedBy: 'Chutes', usage: { promptTokens: 1, costUsd: 0.0001, servedBy: 'Chutes' } }) };
  try {
    const G = globalThis.SN_MODEL_GATE.create({
      getSettings: async () => ({}), buildChain: () => [{ provider: 'openrouter', model: 'a/b' }], modelFor: () => 'x', costs: globalThis.SN_COSTS,
    });
    await G.complete({ action: ACTIONS.FILO_CHAT, messages: [] });
  } finally {
    globalThis.SN_WALLET_MAIN = primaW;
    globalThis.SN_PROVIDERS = primaP;
  }
  assert.deepEqual(righe.map((r) => r.servedBy), ['Chutes']);
});
