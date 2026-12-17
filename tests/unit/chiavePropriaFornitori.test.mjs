// #962 — con una chiave OpenRouter propria e l'interruttore «Con la mia chiave, usa anche i fornitori esclusi»
// acceso, le richieste pagate con lei escludono solo gli host che servono male (#962.1), e con «solo pesi aperti» tutta
// la lista (#962.2); spento, o coi crediti di Filo (anche dopo il ripiego, #629), la lista intera. Fetch e chiavi finti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/wallet.js');
require('../../src/main/services/providers/openrouter.js');
const C = globalThis.SN_CONST;
const P = globalThis.SN_PROVIDER_OPENROUTER;

const OWN = 'sk-or-v1-own';
const PERSONAL = 'sk-or-v1-personal';
const BASE = ['Google', 'OpenAI', 'xAI', 'Novita'];
const INAFFIDABILI = ['Novita'];

// Le impostazioni effettive come le compone withDefaults (impostazioniEffettive.js): lista intera + quella della chiave propria.
function effettive({ toggle = false, ownKey = OWN, openWeightsOnly = false } = {}) {
  const salvate = { ownKeyAllProviders: toggle, openWeightsOnly, apiKeys: { openrouter: ownKey } };
  return {
    openWeightsOnly,
    excludedProviders: C.effectiveExcludedProviders(BASE, openWeightsOnly),
    excludedProvidersOwnKey: C.ownKeyExcludedProviders(salvate, openWeightsOnly, BASE),
  };
}

let calls = [];
let statusFor = {};
let refusals = [];
let hostsOf = {};

beforeEach(() => {
  calls = [];
  statusFor = {};
  refusals = [];
  hostsOf = {};
  P.forgetModelHosts();
  globalThis.SN_WALLET_MAIN = {
    alternativeKeyFor: async (k) => (k === OWN ? { key: PERSONAL, source: 'personal' } : null),
    keySourceOf: async (k) => (k === OWN ? 'own' : k === PERSONAL ? 'personal' : ''),
    noteOwnKeyRefusal: async (r) => { refusals.push(r); },
  };
  globalThis.fetch = async (url, init = {}) => {
    const key = String((init.headers && init.headers.Authorization) || '').replace('Bearer ', '');
    // Il catalogo a ritenzione zero (#831): qui ogni host elencato la dichiara, la prova è sulla lista di esclusione.
    if (String(url) === P.ZDR_ENDPOINT) {
      const data = Object.entries(hostsOf).flatMap(([id, names]) => names.map((n) => ({ model_id: id, provider_name: n, tag: n.toLowerCase() })));
      return new Response(JSON.stringify({ data }), { status: 200 });
    }
    if (String(url).endsWith('/endpoints')) {
      const id = String(url).replace(`${P.MODELS_ENDPOINT}/`, '').replace('/endpoints', '');
      const endpoints = (hostsOf[id] || []).map((n) => ({ provider_name: n, tag: n.toLowerCase() }));
      return new Response(JSON.stringify({ data: { endpoints } }), { status: 200 });
    }
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, key, body });
    const status = statusFor[key] ?? 200;
    if (status !== 200) return new Response('{"error":{"message":"no"}}', { status });
    if (url === P.TRANSCRIPTIONS_ENDPOINT) return new Response(JSON.stringify({ text: 'ciao', usage: { cost: 0.001 } }), { status: 200 });
    if (url === P.EMBEDDINGS_ENDPOINT) return new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 2] }], usage: { prompt_tokens: 2 } }), { status: 200 });
    if (body && body.stream) {
      const sse = 'data: {"provider":"Google","choices":[{"delta":{"content":"ok"}}]}\n\n'
        + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1}}\n\ndata: [DONE]\n\n';
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response(JSON.stringify({ provider: 'Google', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 });
  };
});

const ignoreOf = (c) => (c.body && c.body.provider && c.body.provider.ignore) || null;

test('le impostazioni: la lista della chiave propria c’è solo con l’interruttore acceso E una chiave propria', () => {
  assert.equal(C.ownKeyExcludedProviders({ ownKeyAllProviders: false, apiKeys: { openrouter: OWN } }, false), null, 'spento');
  assert.equal(C.ownKeyExcludedProviders({ ownKeyAllProviders: true, apiKeys: { openrouter: '' } }, false), null, 'senza chiave');
  assert.equal(C.ownKeyExcludedProviders({ ownKeyAllProviders: true, apiKeys: { openrouter: '   ' } }, false), null, 'solo spazi');
  assert.equal(C.ownKeyExcludedProviders({ ownKeyAllProviders: 'true', apiKeys: { openrouter: OWN } }, false), null, 'solo il vero true');
  assert.equal(C.DEFAULT_SETTINGS.ownKeyAllProviders, false, 'spento di serie');
});

const SALVATE_ACCESO = { ownKeyAllProviders: true, apiKeys: { openrouter: OWN } };
const PRODUTTORI = C.DEFAULT_EXCLUDED_PROVIDER_REASONS.filter((r) => r.kind === 'producer').map((r) => r.name);
const haNome = (lista, nome) => lista.some((x) => C.normalizeProviderName(x) === C.normalizeProviderName(nome));

test('#962.1: a interruttore acceso gli host che servono male restano esclusi, i produttori no', () => {
  const lista = C.ownKeyExcludedProviders(SALVATE_ACCESO, false);
  assert.ok(haNome(lista, 'Novita'), JSON.stringify(lista));
  for (const p of PRODUTTORI) assert.ok(!haNome(lista, p), `${p} non deve restare escluso`);
  assert.ok(PRODUTTORI.length > 5, 'la lista di serie ha i suoi produttori');
});

test('#962.1: il segno «inaffidabile» viene dalla lista in vigore, col tipo scritto dall\'owner', () => {
  const lista = ['Google', 'Novita', 'HostLento'];
  const motivi = [{ name: 'HostLento', kind: 'unreliable', note: 'risposte mescolate' }];
  assert.deepEqual(C.ownKeyExcludedProviders(SALVATE_ACCESO, false, lista, motivi), ['Novita', 'HostLento'], 'di serie + owner');
  // L'owner che toglie il segno a Novita (o la toglie dalla lista) la fa usare con la chiave propria.
  assert.deepEqual(C.ownKeyExcludedProviders(SALVATE_ACCESO, false, ['Google', 'Novita'], [{ name: 'Novita', kind: 'producer' }]), []);
  assert.deepEqual(C.ownKeyExcludedProviders(SALVATE_ACCESO, false, ['Google'], []), []);
});

test('#1800.1: la politica sui modelli, che Filo legge in chat, dice cosa resta escluso con la propria chiave', () => {
  require('../../src/shared/transparency.js');
  const testo = globalThis.SN_TRANSPARENCY.asText('models');
  const i = testo.search(/Con una tua chiave OpenRouter puoi/);
  assert.ok(i >= 0, 'il documento parla della chiave propria');
  const fine = testo.indexOf('\n\n', i);
  const p = testo.slice(i, fine < 0 ? undefined : fine);
  assert.doesNotMatch(p, /limiti valgono solo per i crediti|quello che vuoi/i);
  assert.match(p, /servire male/);
  assert.match(p, /Solo modelli a pesi aperti/);
});

test('#1800.2: il riassunto in cima alla politica non promette «qualunque modello» con la propria chiave', () => {
  require('../../src/shared/transparency.js');
  const testo = globalThis.SN_TRANSPARENCY.asText('models');
  const i = testo.indexOf('In breve.');
  assert.ok(i >= 0, 'il documento ha il riassunto');
  const fine = testo.indexOf('\n\n', i);
  const p = testo.slice(i, fine < 0 ? undefined : fine);
  assert.doesNotMatch(p, /qualunque (altro )?modello|qualsiasi modello/i);
  const chiave = p.slice(p.search(/chiave OpenRouter/));
  assert.match(chiave, /interruttore/);
  assert.match(chiave, /servire male/);
  assert.match(chiave, /Solo modelli a pesi aperti/);
});

test('#1800.1: una voce dell’owner col tipo «Non scritto» resta esclusa anche con la chiave propria', () => {
  const lista = ['Google', 'HostMuto', 'HostStrano'];
  const motivi = [{ name: 'HostMuto', kind: '', note: '' }, { name: 'HostStrano', kind: 'boh' }];
  assert.deepEqual(C.ownKeyExcludedProviders(SALVATE_ACCESO, false, lista, motivi), ['HostMuto', 'HostStrano']);
  assert.deepEqual(C.ownKeyFreedProviders(false, lista, motivi), ['Google'], 'toglie solo chi produce modelli');
});

test('#1800.1: ownKeyFreedProviders è la regola sola: con «solo pesi aperti» o senza produttori non toglie nessuno', () => {
  assert.deepEqual(C.ownKeyFreedProviders(true), []);
  assert.deepEqual(C.ownKeyFreedProviders(false, ['Novita', 'HostLento'], [{ name: 'HostLento', kind: 'unreliable' }]), []);
  assert.deepEqual(C.ownKeyFreedProviders(false), PRODUTTORI, 'di serie: i produttori');
  // La lista della chiave propria è la lista meno quelli che toglie, sempre.
  for (const ow of [false, true]) {
    const tolte = C.ownKeyFreedProviders(ow);
    const tenute = C.ownKeyExcludedProviders(SALVATE_ACCESO, ow);
    assert.deepEqual([...tenute, ...tolte].sort(), C.effectiveExcludedProviders(C.DEFAULT_EXCLUDED_PROVIDERS, ow).sort());
  }
});

test('#962.2: con «solo pesi aperti» la chiave propria tiene tutta la lista, produttori compresi', () => {
  const ow = C.ownKeyExcludedProviders(SALVATE_ACCESO, true);
  for (const p of ['DeepSeek', 'Alibaba', 'Mistral', 'Novita', 'Anthropic']) assert.ok(haNome(ow, p), `${p}: ${JSON.stringify(ow)}`);
  assert.deepEqual(ow, C.effectiveExcludedProviders(C.DEFAULT_EXCLUDED_PROVIDERS, true), 'l\'interruttore non toglie niente');
  for (const x of C.OPEN_WEIGHTS_EXTRA_EXCLUDED) assert.ok(haNome(ow, x), x);
});

test('#962.2: providerBlock con la chiave propria e pesi aperti tiene DeepSeek fuori da un modello DeepSeek', () => {
  const routing = C.providerRoutingFor(effettive({ toggle: true, openWeightsOnly: true }));
  const pb = P.providerBlock(routing, 'deepseek/deepseek-chat-v3', { ownKey: true });
  assert.ok(haNome(pb.ignore, 'Novita'), JSON.stringify(pb));
  const conDefault = {
    openWeightsOnly: true,
    excludedProviders: C.effectiveExcludedProviders(C.DEFAULT_EXCLUDED_PROVIDERS, true),
    excludedProvidersOwnKey: C.ownKeyExcludedProviders({ ...SALVATE_ACCESO, openWeightsOnly: true }, true),
  };
  const pb2 = P.providerBlock(C.providerRoutingFor(conDefault), 'deepseek/deepseek-chat-v3', { ownKey: true });
  for (const p of ['DeepSeek', 'Novita']) assert.ok(haNome(pb2.ignore, p), `${p}: ${JSON.stringify(pb2)}`);
  // Senza pesi aperti la chiave propria resta senza produttori (#962): DeepSeek può servire.
  const pb3 = P.providerBlock(C.providerRoutingFor({
    excludedProviders: C.DEFAULT_EXCLUDED_PROVIDERS,
    excludedProvidersOwnKey: C.ownKeyExcludedProviders(SALVATE_ACCESO, false),
  }), 'deepseek/deepseek-chat-v3', { ownKey: true });
  assert.ok(!haNome(pb3.ignore, 'DeepSeek') && haNome(pb3.ignore, 'Novita'), JSON.stringify(pb3));
});

test('routing: `ownKeyIgnore` accanto alla lista intera, solo quando c’è', () => {
  assert.deepEqual(C.providerRoutingFor(effettive({ toggle: false })), { ignore: BASE });
  assert.deepEqual(C.providerRoutingFor(effettive({ toggle: true })), { ignore: BASE, ownKeyIgnore: INAFFIDABILI });
  assert.deepEqual(C.providerRoutingFor(effettive({ toggle: true, ownKey: '' })), { ignore: BASE });
  assert.equal(C.providerRoutingFor({ excludedProviders: [] }), null);
});

test('chiave propria e interruttore acceso: provider.ignore solo con gli host che servono male; spento: la lista c’è', async () => {
  await P.complete({ apiKey: OWN, model: 'google/gemma-x', messages: [], providerRouting: C.providerRoutingFor(effettive({ toggle: true })) });
  assert.deepEqual(ignoreOf(calls[0]), INAFFIDABILI, JSON.stringify(calls[0].body));
  calls = [];
  await P.complete({ apiKey: OWN, model: 'google/gemma-x', messages: [], providerRouting: C.providerRoutingFor(effettive({ toggle: false })) });
  assert.deepEqual(ignoreOf(calls[0]), BASE);
});

test('crediti di Filo con l’interruttore acceso: la lista c’è sempre', async () => {
  const routing = C.providerRoutingFor(effettive({ toggle: true }));
  await P.complete({ apiKey: PERSONAL, model: 'google/gemma-x', messages: [], providerRouting: routing });
  await P.streamComplete({ apiKey: PERSONAL, model: 'google/gemma-x', messages: [], providerRouting: routing });
  await P.embed({ apiKey: PERSONAL, model: 'qwen/qwen-emb', texts: ['a'], providerRouting: routing });
  assert.equal(calls.length, 3);
  for (const c of calls) assert.deepEqual(ignoreOf(c), BASE, c.url);
});

test('chiave propria rifiutata: il ripiego sui crediti riparte con la lista (chat, streaming, vettori)', async () => {
  const routing = C.providerRoutingFor(effettive({ toggle: true }));
  statusFor = { [OWN]: 401 };
  const r = await P.complete({ apiKey: OWN, model: 'qwen/qwen-x', messages: [], providerRouting: routing });
  assert.equal(r.usage.keySource, 'personal');
  const s = await P.streamComplete({ apiKey: OWN, model: 'qwen/qwen-x', messages: [], providerRouting: routing, onDelta: () => {} });
  assert.equal(s.usage.keySource, 'personal');
  const e = await P.embed({ apiKey: OWN, model: 'qwen/qwen-x', texts: ['a'], providerRouting: routing });
  assert.equal(e.usage.keySource, 'personal');
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL, OWN, PERSONAL, OWN, PERSONAL]);
  for (const c of calls) {
    if (c.key === OWN) assert.deepEqual(ignoreOf(c), INAFFIDABILI, `${c.url} con la chiave propria`);
    else assert.deepEqual(ignoreOf(c), BASE, `${c.url} coi crediti`);
  }
});

test('con gli strumenti e il ragionamento rifiutato il secondo invio dopo il ripiego tiene la lista', async () => {
  const routing = C.providerRoutingFor(effettive({ toggle: true }));
  let n = 0;
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    n += 1;
    // Primo: chiave propria rifiutata; secondo (ripiego): «nessun host per i parametri»; terzo: senza ragionamento.
    if (n === 1) { calls.push({ url, key: OWN, body: JSON.parse(init.body) }); return new Response('{}', { status: 401 }); }
    if (n === 2) { calls.push({ url, key: PERSONAL, body: JSON.parse(init.body) }); return new Response('{"error":{"message":"No endpoints found that can handle the requested parameters"}}', { status: 404 }); }
    return vero(url, init);
  };
  const tools = [{ type: 'function', function: { name: 't', parameters: { type: 'object' } } }];
  await P.complete({ apiKey: OWN, model: 'qwen/qwen-y', messages: [], tools, reasoning: 'low', providerRouting: routing });
  assert.equal(calls.length, 3);
  assert.deepEqual(ignoreOf(calls[0]), INAFFIDABILI);
  assert.deepEqual(ignoreOf(calls[1]), BASE);
  assert.equal(calls[2].key, PERSONAL);
  assert.deepEqual(ignoreOf(calls[2]), BASE, 'il rinvio senza ragionamento parte coi crediti: lista intera');
  assert.equal(calls[2].body.reasoning, undefined);
});

test('dettatura: con la chiave propria parte anche se la servono solo esclusi; coi crediti no', async () => {
  hostsOf['google/gemma-audio'] = ['Google Vertex'];
  const routing = C.providerRoutingFor(effettive({ toggle: true }));
  const t = await P.transcribe({ apiKey: OWN, model: 'google/gemma-audio', audioBase64: 'AA==', providerRouting: routing });
  assert.equal(t.text, 'ciao');
  assert.deepEqual(ignoreOf(calls[0]), INAFFIDABILI);
  await assert.rejects(
    P.transcribe({ apiKey: PERSONAL, model: 'google/gemma-audio', audioBase64: 'AA==', providerRouting: routing }),
    (e) => e.code === 'NO_ALLOWED_HOST',
  );
  assert.equal(calls.length, 1, 'coi crediti la dettatura non parte');
});

test('dettatura con la chiave propria rifiutata: se i crediti non ammettono chi la serve, niente ripiego', async () => {
  hostsOf['google/gemma-audio'] = ['Google Vertex'];
  const routing = C.providerRoutingFor(effettive({ toggle: true }));
  statusFor = { [OWN]: 401 };
  await assert.rejects(
    P.transcribe({ apiKey: OWN, model: 'google/gemma-audio', audioBase64: 'AA==', providerRouting: routing }),
    (e) => e.status === 401 && e.keySource === 'own' && !e.keyFallback,
  );
  assert.deepEqual(calls.map((c) => c.key), [OWN], 'la personale non parte');
  assert.equal(refusals.length, 1, 'il rifiuto resta in Crediti');
  assert.equal(refusals[0].served, false);
  // Un modello che i crediti ammettono ripiega come sempre, con la lista.
  calls = []; refusals = [];
  hostsOf['qwen/qwen-stt'] = ['Groq'];
  const t = await P.transcribe({ apiKey: OWN, model: 'qwen/qwen-stt', audioBase64: 'AA==', providerRouting: routing });
  assert.equal(t.usage.keySource, 'personal');
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL]);
  assert.deepEqual(ignoreOf(calls[1]), BASE);
});

test('chi ha servito: con la chiave propria a interruttore acceso non è una violazione; coi crediti sì', () => {
  const on = effettive({ toggle: true });
  assert.equal(C.servedViolationOf(on, { servedBy: 'Google Vertex', model: 'google/gemma-x', usage: { keySource: 'own' } }), '');
  assert.equal(C.servedViolationOf(on, { servedBy: 'Google Vertex', model: 'google/gemma-x', keySource: 'own' }), '', 'voce: keySource in cima');
  assert.equal(C.servedViolationOf(on, { servedBy: 'Google Vertex', model: 'google/gemma-x', usage: { keySource: 'personal' } }), 'excluded', 'dopo il ripiego');
  assert.equal(C.servedViolationOf(effettive({ toggle: false }), { servedBy: 'Google', model: 'g', usage: { keySource: 'own' } }), 'excluded', 'spento');
  // #962.1: un host che serve male resta una violazione anche con la chiave propria.
  assert.equal(C.servedViolationOf(on, { servedBy: 'Novita', model: 'qwen/qwen-x', keySource: 'own' }), 'excluded', 'Novita');
  // «Solo pesi aperti» vale comunque: Anthropic e i produttori (#962.2) restano fuori anche con la chiave propria.
  const ow = effettive({ toggle: true, openWeightsOnly: true });
  assert.equal(C.servedViolationOf(ow, { servedBy: 'Anthropic', model: 'x/y', usage: { keySource: 'own' } }), 'excluded');
  assert.equal(C.servedViolationOf(ow, { servedBy: 'Google', model: 'x/y', usage: { keySource: 'own' } }), 'excluded');
  const owDefault = {
    excludedProviders: C.effectiveExcludedProviders(C.DEFAULT_EXCLUDED_PROVIDERS, true),
    excludedProvidersOwnKey: C.ownKeyExcludedProviders({ ...SALVATE_ACCESO, openWeightsOnly: true }, true),
  };
  assert.equal(C.servedViolationOf(owDefault, { servedBy: 'DeepSeek', model: 'deepseek/deepseek-chat-v3', keySource: 'own' }), 'excluded');
  const senzaPesi = { excludedProviders: C.DEFAULT_EXCLUDED_PROVIDERS, excludedProvidersOwnKey: C.ownKeyExcludedProviders(SALVATE_ACCESO, false) };
  assert.equal(C.servedViolationOf(senzaPesi, { servedBy: 'DeepSeek', model: 'deepseek/deepseek-chat-v3', keySource: 'own' }), '', '#962 resta');
});

test('il cancello giudica chi ha servito con la chiave che ha pagato', async () => {
  require('../../src/main/services/modelGate.js');
  const fake = {
    synthesizeSpeech: async () => ({ audioBase64: 'AA==', servedBy: 'Google', keySource: 'own', usage: { costUsd: 0.001, keySource: 'own' } }),
  };
  globalThis.SN_PROVIDERS = { getProvider: () => fake };
  const gate = globalThis.SN_MODEL_GATE.create({
    getSettings: async () => effettive({ toggle: true }),
    costs: { isOverLimit: async () => false, record: async () => 0 },
  });
  const a = { provider: 'openrouter', apiKey: OWN, model: 'google/tts' };
  const r = await gate.call({ action: 'tts', attempt: a, method: 'synthesizeSpeech', args: { text: 'ciao' } });
  assert.equal(r.servedBy, 'Google', 'chi ha servito resta registrato');
  assert.equal(r.violation, false);
  fake.synthesizeSpeech = async () => ({ audioBase64: 'AA==', servedBy: 'Google', keySource: 'personal', usage: { costUsd: 0.001, keySource: 'personal' } });
  const r2 = await gate.call({ action: 'tts', attempt: a, method: 'synthesizeSpeech', args: { text: 'ciao' } });
  assert.equal(r2.violation, true);
});

test('nessun host ammesso con la chiave propria a interruttore spento: la frase dice anche di accenderlo', () => {
  require('../../src/shared/chatErrors.js');
  const CE = globalThis.SN_CHAT_ERRORS;
  const err = { keySource: 'own' };
  const spento = CE.rimedioNessunHost('opzioni', err, effettive({ toggle: false }));
  assert.match(spento, /Opzioni → Modelli per azione\./);
  assert.match(spento, /«Con la mia chiave, usa anche i fornitori esclusi» in Opzioni/);
  assert.equal(CE.rimedioNessunHost('opzioni', { keySource: 'personal' }, effettive({ toggle: false })), CE.RIMEDI_NESSUN_HOST.opzioni, 'coi crediti no');
  assert.equal(CE.rimedioNessunHost('predefiniti', err, effettive({ toggle: true, openWeightsOnly: true })), CE.RIMEDI_NESSUN_HOST.predefiniti, 'già acceso');
  // #962.2: con «solo pesi aperti» accenderlo non toglierebbe niente, quindi non si propone.
  assert.equal(CE.rimedioNessunHost('opzioni', err, effettive({ toggle: false, openWeightsOnly: true })), CE.RIMEDI_NESSUN_HOST.opzioni, 'pesi aperti');
  // #1800.1: la frase chiede al calcolo, sulla lista e sui tipi dell'owner che le impostazioni portano.
  const soloInaffidabili = { excludedProviders: ['Novita', 'HostLento'], excludedProviderReasons: [{ name: 'HostLento', kind: 'unreliable' }] };
  assert.equal(CE.rimedioNessunHost('opzioni', err, soloInaffidabili), CE.RIMEDI_NESSUN_HOST.opzioni, 'niente da togliere');
  const googleSegnato = { excludedProviders: ['Google'], excludedProviderReasons: [{ name: 'Google', kind: 'unreliable' }] };
  assert.equal(CE.rimedioNessunHost('opzioni', err, googleSegnato), CE.RIMEDI_NESSUN_HOST.opzioni, 'tipo dell’owner sopra quello di serie');
  assert.match(CE.rimedioNessunHost('opzioni', err, { excludedProviders: ['Google'], excludedProviderReasons: [] }), /fornitori esclusi/);
});
