// «Più veloce» coi tempi misurati qui (#1371): dalle voci della cronologia al blocco `provider` che parte verso il
// router. Il cancello, la catena e il fornitore sono quelli veri; finti solo la rete e la cronologia.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/chatErrors.js');
require('../../src/shared/numeri.js');
require('../../src/shared/modelCaps.js');
require('../../src/shared/ordineHost.js');
require('../../src/main/services/providers/openrouter.js');
require('../../src/main/services/providers/index.js');
require('../../src/main/services/modelGate.js');
require('../../src/main/services/velocitaHost.js');

const O = globalThis.SN_ORDINE_HOST;
const V = globalThis.SN_VELOCITA_HOST;
const OR = globalThis.SN_PROVIDER_OPENROUTER;
const { ACTIONS } = globalThis.SN_CONST;
const M = 'deepseek/deepseek-v4-flash';

let orologio = 0;
// Una risposta di `token` token, cominciata dopo `prima` ms e finita a `totale` ms.
function voce(servedBy, prima, totale, token = 200, extra = {}) {
  orologio += 1000;
  return {
    model: M, servedBy, timestamp: new Date(Date.now() - 3600e3 + orologio).toISOString(),
    usage: { completionTokens: token, reasoningTokens: 0 },
    timing: { firstReasoningMs: null, firstTextMs: prima, firstToolMs: null, totalMs: totale }, ...extra,
  };
}
const volte = (n, ...a) => Array.from({ length: n }, () => voce(...a));
const recentiPrima = (voci) => voci.slice().reverse();
const nomi = (l) => l.map((h) => h.nome);
const misura = (voci, opz) => O.misure(recentiPrima(voci), opz).get(M);

// Alfa scrive più in fretta (token al secondo), Beta comincia molto prima: su risposte brevi vince Beta, su lunghe Alfa.
const ALFA = (n, token) => volte(n, 'Alfa', 3000, 3000 + token * 5, token);
const BETA = (n, token) => volte(n, 'Beta', 400, 400 + token * 12, token);

test('l\'ordine segue il tempo atteso, non la sola velocità né la sola latenza', () => {
  assert.deepEqual(nomi(O.ordine(misura([...ALFA(6, 100), ...BETA(6, 100)]))), ['Beta', 'Alfa']);
  assert.deepEqual(nomi(O.ordine(misura([...BETA(6, 2000), ...ALFA(6, 2000)]))), ['Alfa', 'Beta']);
  const m = misura([...ALFA(6, 100), ...BETA(6, 100)]);
  assert.equal(m.tipici, 100);
  assert.deepEqual(m.host.map((h) => Math.round(h.ms)), [1600, 3500]);
});

test('il ragionamento conta: dal primo pensiero, e nei token del turno', () => {
  const ragiona = voce('Alfa', 5000, 6000, 1000, {
    timing: { firstReasoningMs: 500, firstTextMs: 5000, firstToolMs: null, totalMs: 6000 }, usage: { completionTokens: 1000, reasoningTokens: 900 },
  });
  assert.deepEqual(O.campione(ragiona), { latenza: 500, msToken: 5.5, token: 1000 });
  const aParte = { ...ragiona, usage: { completionTokens: 100, reasoningTokens: 900 } };
  assert.equal(O.campione(aParte).token, 1000);
});

test('il ragionamento che non si vede arrivare non passa per attesa della prima parola', () => {
  const nascosto = (prima, totale, scritti, ragionati) => O.campione(voce('Alfa', prima, totale, scritti, { usage: { completionTokens: scritti, reasoningTokens: ragionati } }));
  // 400 token pensati e 100 scritti a 5 ms l'uno, dopo 500 ms d'attesa.
  assert.deepEqual(nascosto(2500, 3000, 500, 400), { latenza: 500, msToken: 5, token: 500 });
  assert.deepEqual(nascosto(1000, 2000, 500, 400), { latenza: 0, msToken: 4, token: 500 });
  assert.deepEqual(nascosto(1990, 2000, 500, 496), { latenza: 0, msToken: 4, token: 500 });
});

test('una voce che non misura un host non conta', () => {
  assert.equal(O.campione(voce(null, 400, 900)), null, 'chi ha servito non si sa');
  assert.equal(O.campione(voce('Alfa', null, 900)), null, 'risposta non in diretta');
  assert.equal(O.campione(voce('Alfa', 400, 900, 3)), null, 'tre token');
  assert.equal(O.campione({ ...voce('Alfa', 400, 900), timing: null }), null);
  const v = voce('Alfa', 2500, 4500);
  v.timing.ritentativiMs = 1700;
  assert.equal(O.campione(v).latenza, 800, 'il tentativo a vuoto non è dell\'host che ha risposto');
  v.timing.ritentativiMs = 3000;
  assert.equal(O.campione(v), null, 'la prima parola era del tentativo caduto');
  const vecchie = volte(8, 'Alfa', 400, 900).map((x) => ({ ...x, timestamp: new Date(Date.now() - 40 * 86400e3).toISOString() }));
  assert.equal(misura(vecchie), undefined, 'oltre i trenta giorni');
});

test('un host che rallenta scende: contano di più le ultime risposte', () => {
  const prima = [...volte(20, 'Alfa', 400, 1400), ...volte(6, 'Beta', 900, 2400)];
  assert.deepEqual(nomi(O.ordine(misura(prima))), ['Alfa', 'Beta']);
  assert.deepEqual(nomi(O.ordine(misura([...prima, ...volte(5, 'Alfa', 4000, 9000)]))), ['Beta', 'Alfa']);
});

test('fra due quasi pari resta l\'host che ha servito per ultimo; oltre il dieci per cento no', () => {
  const beta = volte(6, 'Beta', 500, 2000);
  assert.deepEqual(nomi(O.ordine(misura([...beta, ...volte(6, 'Alfa', 500, 2100)]))), ['Alfa', 'Beta']);
  assert.deepEqual(nomi(O.ordine(misura([...beta, ...volte(6, 'Alfa', 500, 2500)]))), ['Beta', 'Alfa']);
});

test('sotto la soglia non c\'è ordine, e un escluso non fa numero', () => {
  assert.deepEqual(O.ordine(misura([...ALFA(20, 100), ...BETA(O.SOGLIA - 1, 100)])), []);
  assert.deepEqual(O.ordine(misura([...ALFA(6, 100), ...BETA(6, 100)]), (n) => n !== 'Beta'), []);
  assert.deepEqual(O.ordine(undefined), []);
});

// ── La richiesta che parte ──────────────────────────────────────────────────

const HOST = [['Alfa', 'alfa/fp8'], ['Beta', 'beta'], ['Gamma', 'gamma/turbo'], ['DeepSeek', 'deepseek']];
let corpi;
let cronologia;
let elenco;

beforeEach(() => {
  V.azzera();
  OR.forgetModelHosts();
  corpi = [];
  elenco = HOST;
  cronologia = [];
  globalThis.SN_HISTORY = { vociPronte: () => cronologia && recentiPrima(cronologia), vociMisurate: async () => recentiPrima(cronologia) };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const json = (d) => new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/endpoints')) return json({ data: { endpoints: elenco.map(([provider_name, tag]) => ({ provider_name, tag })) } });
    if (u.includes('/chat/completions')) {
      corpi.push(JSON.parse(init.body).provider || {});
      return json({ provider: 'Beta', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { completion_tokens: 1 } });
    }
    return json({ data: {} });
  };
});

function cancello(routing = { sort: 'throughput', ignore: ['DeepSeek'] }, model = M) {
  return globalThis.SN_MODEL_GATE.create({
    getSettings: async () => ({ monthlyLimitEur: 0 }),
    buildChain: () => [{ provider: 'openrouter', apiKey: 'k', model, providerRouting: routing }],
    modelFor: () => 'prova',
    costs: { getMonthly: async () => ({ totalEur: 0 }), record: async () => 0, isOverLimit: async () => false },
    auditDelaysMs: [0],
    ordinaHost: (a, action) => V.applica(a, { misuraSola: action === ACTIONS.PROVIDER_TEST }),
  });
}
async function chiama(G, action = ACTIONS.FILO_CHAT) {
  await G.complete({ action, messages: [{ role: 'user', content: 'ciao' }] });
  return corpi[corpi.length - 1];
}
// Con l'elenco degli host già letto, come dopo la prima richiesta della sessione.
async function conElenco(G, action) { await OR.modelHosts({ apiKey: 'k', model: M }); return chiama(G, action); }

test('con abbastanza misure la richiesta porta gli host in ordine, e nessun sort', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100)];
  const p = await conElenco(cancello());
  assert.deepEqual(p.order, ['beta', 'alfa']);
  assert.equal('sort' in p, false);
  assert.deepEqual(p.ignore, ['DeepSeek']);
  assert.notEqual(p.allow_fallbacks, false, 'gli altri host ammessi restano come ripiego');
});

test('con poche misure, o senza, la richiesta porta sort throughput', async () => {
  for (const voci of [[], ALFA(4, 100), [...ALFA(4, 100), ...BETA(4, 100)]]) {
    cronologia = voci;
    const p = await conElenco(cancello());
    assert.equal(p.sort, 'throughput');
    assert.equal('order' in p, false);
  }
  cronologia = null;
  assert.equal((await chiama(cancello())).sort, 'throughput', 'cronologia non ancora letta');
});

test('finché l\'elenco degli host non è letto resta throughput, e la richiesta dopo ha l\'ordine', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100)];
  const G = cancello();
  assert.equal((await chiama(G)).sort, 'throughput');
  await OR.modelHosts({ apiKey: 'k', model: M });
  assert.deepEqual((await chiama(G)).order, ['beta', 'alfa']);
});

test('un host escluso non entra mai nell\'ordine, anche se è il più veloce', async () => {
  cronologia = [...volte(9, 'DeepSeek', 100, 300), ...ALFA(6, 100), ...BETA(6, 100)];
  assert.deepEqual((await conElenco(cancello())).order, ['beta', 'alfa']);
  cronologia = [...volte(9, 'DeepSeek', 100, 300), ...ALFA(6, 100)];
  V.azzera();
  const p = await conElenco(cancello());
  assert.equal(p.sort, 'throughput');
  assert.equal('order' in p, false);
});

test('un host che non serve più il modello esce dall\'ordine', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100), ...volte(6, 'Gamma', 100, 400, 100)];
  assert.deepEqual((await conElenco(cancello())).order, ['gamma', 'beta', 'alfa']);
  elenco = HOST.filter(([n]) => n !== 'Gamma');
  OR.forgetModelHosts();
  assert.deepEqual((await conElenco(cancello())).order, ['beta', 'alfa']);
});

test('la lista di esclusione è quella della chiave che paga', () => {
  const order = [{ name: 'DeepSeek', tag: 'deepseek' }, { name: 'Beta', tag: 'beta' }, { name: 'Alfa', tag: 'alfa/fp8' }];
  const r = { sort: 'throughput', ignore: ['DeepSeek'], ownKeyIgnore: [], order };
  assert.deepEqual(OR.providerBlock(r, M, { ownKey: true }).order, ['deepseek', 'beta', 'alfa']);
  assert.deepEqual(OR.providerBlock(r, M, { ownKey: false }).order, ['beta', 'alfa'], 'il ripiego coi crediti di Filo la riapplica intera');
});

test('prezzo, latenza e «Automatico» non cambiano, e Claude resta ad Anthropic', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100)];
  for (const sort of ['price', 'latency']) assert.equal((await conElenco(cancello({ sort, ignore: [] }))).sort, sort);
  const auto = await conElenco(cancello({ ignore: ['DeepSeek'] }));
  assert.equal('sort' in auto || 'order' in auto, false);
  const claude = 'anthropic/claude-sonnet-5';
  cronologia = cronologia.map((v) => ({ ...v, model: claude }));
  assert.deepEqual((await chiama(cancello({ sort: 'throughput' }, claude))).order, ['anthropic', 'claude-on-aws']);
});

test('ogni tanto si assaggia un altro host; la prova di un modello no', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100)];
  await OR.modelHosts({ apiKey: 'k', model: M });
  const G = cancello();
  for (let i = 0; i <= 2 * O.OGNI_CON_ORDINE; i++) await chiama(G);
  const liberi = corpi.map((p, i) => [i, p.sort]).filter(([, s]) => s);
  assert.deepEqual(liberi, [[O.OGNI_CON_ORDINE, 'latency'], [2 * O.OGNI_CON_ORDINE, 'throughput']]);
  corpi = [];
  for (let i = 0; i <= O.OGNI_CON_ORDINE; i++) await chiama(G, ACTIONS.PROVIDER_TEST);
  assert.ok(corpi.every((p) => p.order), 'la prova misura quello che si userà');

  // Un host solo misurato: senza un rivale l'ordine non nascerebbe mai.
  V.azzera();
  corpi = [];
  cronologia = ALFA(6, 100);
  for (let i = 0; i <= O.OGNI_CON_UNO; i++) await chiama(G);
  assert.deepEqual(corpi.map((p) => p.sort), ['throughput', 'throughput', 'throughput', 'throughput', 'throughput', 'latency']);
});

test('anche le chiamate dirette (la «Prova» di una riga) portano l\'ordine', async () => {
  cronologia = [...ALFA(6, 100), ...BETA(6, 100)];
  await OR.modelHosts({ apiKey: 'k', model: M });
  await cancello().call({
    action: ACTIONS.PROVIDER_TEST, method: 'complete', args: { messages: [{ role: 'user', content: 'ciao' }] },
    attempt: { provider: 'openrouter', apiKey: 'k', model: M, providerRouting: { sort: 'throughput', ignore: [] } },
  });
  assert.deepEqual(corpi[0].order, ['beta', 'alfa']);
});

test('il rifiuto del ragionamento con gli strumenti non si ripaga quando l\'ordine cambia', async () => {
  const visti = [];
  globalThis.fetch = async (_u, init) => {
    const b = JSON.parse(init.body);
    visti.push(!!b.reasoning);
    if (b.reasoning) return new Response('{"error":{"message":"No endpoints found that can handle the requested parameters."}}', { status: 404 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: {} }), { status: 200 });
  };
  OR.forgetReasoningRefusals();
  const a = { name: 'Alfa', tag: 'alfa' };
  const b = { name: 'Beta', tag: 'beta' };
  for (const order of [[a, b], [b, a], null]) {
    await OR.complete({
      apiKey: 'k', model: M, reasoning: 'high', messages: [{ role: 'user', content: 'x' }], providerRouting: { sort: 'throughput', ignore: [], order },
      tools: [{ type: 'function', function: { name: 'f', parameters: { type: 'object', properties: {} } } }],
    });
  }
  assert.deepEqual(visti, [true, false, false, false]);
  OR.forgetReasoningRefusals();
});

test('il tempo di un tentativo caduto si misura a parte', async () => {
  const vero = globalThis.SN_PROVIDER_FINTO;
  let n = 0;
  globalThis.SN_PROVIDER_FINTO = {
    streamComplete: async ({ onDelta }) => {
      if (!n++) throw Object.assign(new Error('occupato'), { status: 503, retryAfterMs: 60 });
      onDelta('ok');
      return { text: 'ok', usage: {} };
    },
  };
  const parti = () => globalThis.SN_PROVIDERS.streamCompleteWithFallback({ attempts: [{ provider: 'finto', model: 'm' }], messages: [], onDelta() {} });
  assert.ok((await parti()).ritentativiMs >= 55);
  assert.equal('ritentativiMs' in (await parti()), false, 'riuscito al primo colpo');
  globalThis.SN_PROVIDER_FINTO = vero;
});

// ── La riga accanto al modello ──────────────────────────────────────────────

test('la riga del modello dice l\'ordine e da dove viene, senza gli esclusi', async () => {
  cronologia = [...volte(9, 'DeepSeek', 100, 300), ...ALFA(6, 100), ...BETA(6, 100)];
  const r = await V.perPagina({ ignore: ['DeepSeek'] });
  const f = O.frase(r[M]);
  assert.equal(f.testo, 'Host: Beta 1,6 s, Alfa 3,5 s, dalle tue misure');
  assert.match(f.spiega, /100 token/);
  assert.doesNotMatch(f.spiega, /DeepSeek/);
  assert.ok(f.testo.includes(f.parola));
});

test('senza misure bastanti la riga dice che ordina OpenRouter, e quante ce ne sono', async () => {
  cronologia = [...ALFA(3, 100), ...BETA(1, 100)];
  const f = O.frase((await V.perPagina({ ignore: [] }))[M]);
  assert.equal(f.testo, 'Host: li ordina OpenRouter per velocità');
  assert.match(f.spiega, /Beta 1, Alfa 3\.$/);
  assert.match(O.frase(undefined).spiega, /Misurate finora: nessuna\.$/);
});

test('oltre tre host la riga dice quanti ne mancano, e la spiegazione li ha tutti', () => {
  const ordine = ['A', 'B', 'C', 'D', 'E'].map((nome, i) => ({ nome, ms: 1000 * (i + 1) }));
  const f = O.frase({ tipici: 1200, ordine });
  assert.equal(f.testo, 'Host: A 1,0 s, B 2,0 s, C 3,0 s e altri 2, dalle tue misure');
  assert.match(f.spiega, /E 5,0 s/);
});

test('la riga compare solo dove «Più veloce» ordina davvero gli host', () => {
  assert.equal(O.riguarda({ model: M, sort: 'throughput' }), true);
  assert.equal(O.riguarda({ model: M, sort: 'price' }), false);
  assert.equal(O.riguarda({ model: '', sort: 'throughput' }), false);
  assert.equal(O.riguarda({ model: 'anthropic/claude-sonnet-5', sort: 'throughput' }), false);
  assert.equal(O.riguarda({ model: 'hexgrad/kokoro-82m', sort: 'throughput' }), false);
});

test('ordinare su una cronologia grande non si sente', () => {
  cronologia = Array.from({ length: 50000 }, (_, i) => voce(i % 2 ? 'Alfa' : 'Beta', 500, 2000));
  const a = { provider: 'openrouter', model: M, providerRouting: { sort: 'throughput' } };
  const pronte = recentiPrima(cronologia);
  globalThis.SN_HISTORY.vociPronte = () => pronte;
  const c = costoInUnita(() => V.applica(a), { tetto: 20 });
  console.log(`[misura] ordine su 50.000 voci: ${c.come}`);
  assert.ok(c.entro, c.come);
});
