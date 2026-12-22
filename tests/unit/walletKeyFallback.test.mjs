// Ripiego dalla chiave propria ai crediti di Filo (#629): la classificazione
// degli errori che fanno ripiegare e i testi, in src/shared/wallet.js e
// src/shared/chatErrors.js (logica pura, senza Electron); e il punto unico del
// ripiego nel provider, src/main/services/providers/openrouter.js
// `fetchWithKey`, provato con un `fetch` finto e un finto tenutario delle
// chiavi (SN_WALLET_MAIN).

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/limiteSettimanale.js');
require('../../src/shared/wallet.js');
require('../../src/shared/chatErrors.js');
require('../../src/main/services/providers/openrouter.js');
const W = globalThis.SN_WALLET;
const CE = globalThis.SN_CHAT_ERRORS;
const P = globalThis.SN_PROVIDER_OPENROUTER;

test('ripiegano solo i rifiuti della CHIAVE: 401, 402, 403; non rete, 429, 5xx, errori di modello', () => {
  for (const st of [401, 402, 403]) assert.equal(W.isKeyRefusalStatus(st), true, `status ${st}`);
  for (const st of [0, 200, 400, 404, 408, 429, 500, 502, 503, undefined, null, 'x']) assert.equal(W.isKeyRefusalStatus(st), false, `status ${st}`);
  assert.equal(W.keyRefusalOf(Object.assign(new Error('OpenRouter 401: {"error":{"message":"User not found."}}'), { status: 401, provider: 'openrouter' })), 401);
  assert.equal(W.keyRefusalOf(new Error('OpenRouter 403: forbidden')), 403, 'anche senza status strutturato');
  assert.equal(W.keyRefusalOf(new Error('OpenRouter 403: input flagged by moderation')), 0, 'un 403 di moderazione non è la chiave');
  assert.equal(W.keyRefusalOf(Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } })), 0, 'rete');
  assert.equal(W.keyRefusalOf(Object.assign(new Error('OpenRouter 429: slow down'), { status: 429 })), 0);
  assert.equal(W.keyRefusalOf(Object.assign(new Error('OpenRouter 500: boom'), { status: 500 })), 0);
  assert.equal(W.keyRefusalOf(null), 0);
});

test('i testi del ripiego: riga in chat, nota in Crediti, coda della chiave, spesa e residuo', () => {
  assert.match(W.ownKeyFallbackLine(401), /OpenRouter ha rifiutato la tua chiave.*chiave di Filo/i);
  assert.doesNotMatch(W.ownKeyFallbackLine(402), /crediti/i);
  assert.match(W.ownKeyFallbackLine(402), /credito è finito/i);
  const note = W.ownKeyRefusalNote({ at: '2026-09-18T07:41:00.000Z', status: 401 });
  assert.match(note, /ha rifiutato/i);
  assert.match(note, /prova prima lei/i);
  assert.match(note, /18 set/i, `manca la data: ${note}`);
  assert.equal(W.keyTail('sk-or-v1-abcdef123456'), '123456');
  assert.equal(W.keyTail(''), '');
  assert.equal(W.ownKeyBalanceLine({ limit: null, usage: 1.234, limit_remaining: null }), 'Spesi 1,23 $ · nessun tetto');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.5, limit_remaining: 8.5 }), 'Spesi 1,50 $ · restano 8,50 $ su 10,00 $');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 12 }), 'Spesi 12,00 $ · restano 0,00 $ su 10,00 $', 'senza limit_remaining si calcola, mai negativo');
});

// Primo giro di verifica del ramo: una chiave senza tetto (il caso normale)
// deve dire lo stesso quanto resta — il credito dell'account — e chi resta
// senza niente con cui ripiegare deve leggere cos'è successo davvero.
test('chiave senza tetto: resta il credito dell’account; senza risposta, la sola spesa', () => {
  assert.equal(W.ownKeyBalanceLine({ limit: null, usage: 1.5, account: { credits: 25, usage: 5.5 } }), 'Spesi 1,50 $ · restano 19,50 $ sul tuo conto OpenRouter');
  assert.equal(W.ownKeyBalanceLine({ limit: null, usage: 1.5, account: { credits: 3, usage: 9 } }), 'Spesi 1,50 $ · restano 0,00 $ sul tuo conto OpenRouter', 'mai negativo');
  assert.equal(W.ownKeyBalanceLine({ limit: null, usage: 1.5, account: null }), 'Spesi 1,50 $ · nessun tetto');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.5, limit_remaining: 8.5, account: { credits: 25, usage: 5.5 } }), 'Spesi 1,50 $ · restano 8,50 $ su 10,00 $', 'col tetto conta il tetto');
});

test('402: la frase dice quale chiave e cosa resta da fare, in chat e nel toast (#3148: limite della settimana)', () => {
  // Propria rifiutata E personale al limite: tutte e due, e quando si riparte.
  const both = W.tettoRaggiuntoMessage({ usingOwnKey: true, fallbackFailed: true, hasWallet: true });
  assert.match(both, /rifiutato la tua chiave/);
  assert.match(both, /anche il limite di questa settimana: si riparte/);
  assert.ok(!/mettere una tua chiave|crediti/.test(both), both);
  // Propria senza credito e senza chiave personale: è il suo conto, niente inviti né crediti di Filo.
  const noWallet = W.tettoRaggiuntoMessage({ usingOwnKey: true, hasWallet: false });
  assert.match(noWallet, /tua chiave OpenRouter non ha più credito/);
  assert.ok(!/invito|crediti|domani|toglila/.test(noWallet), noWallet);
  // Personale al limite (nessuna chiave propria): il limite della settimana, e la strada della chiave propria.
  assert.match(W.tettoRaggiuntoMessage({ usingOwnKey: false, hasWallet: true }), /^hai raggiunto il limite di questa settimana\. Si riparte .+ Intanto puoi usare una tua chiave OpenRouter\.$/);

  // In chat: la frase scritta da chi tiene le chiavi vince; senza, si legge dall'errore.
  const e402 = (extra) => Object.assign(new Error('OpenRouter 402: Key limit exceeded'), { status: 402, provider: 'openrouter', ...extra });
  assert.equal(CE.friendly(e402({ userMessage: 'frase del main' })), 'frase del main');
  assert.match(CE.friendly(e402({ keySource: 'own', keyFallback: { status: 402, from: 'own', to: 'personal', failed: 402 } })), /anche il limite di questa settimana/);
  assert.match(CE.friendly(e402({ keySource: 'own' })), /tua chiave OpenRouter non ha più credito/);
  assert.match(CE.friendly(e402({ keySource: 'personal' })), /limite di questa settimana/);
  assert.match(CE.friendly(e402({})), /limite di questa settimana/);
});

test('chiave rifiutata in chat: la frase rimanda alla pagina Uso di Filo, non alle Impostazioni', () => {
  for (const st of [401, 403]) {
    const e = Object.assign(new Error(`OpenRouter ${st}: no`), { status: st, provider: 'openrouter' });
    const out = CE.friendly(e);
    assert.match(out, /pagina Uso di Filo/, `status ${st}: ${out}`);
    assert.ok(!/Impostazioni/.test(out), `status ${st} rimanda ancora alle Impostazioni: ${out}`);
  }
  // Il 402 non nomina la pagina: la strada è la chiave propria, e il tasto per arrivarci lo porta chi mostra l'errore.
  const e402 = Object.assign(new Error('OpenRouter 402: no'), { status: 402, provider: 'openrouter' });
  assert.ok(!/Impostazioni/.test(CE.friendly(e402)));
  assert.equal(CE.rimedio({ keyRefused: true }), 'crediti');
});

// ── Il punto unico nel provider ──────────────────────────────────────────────

let calls = [];
let statusFor = {};      // chiave → status HTTP della risposta finta
let refusals = [];
const OWN = 'sk-or-v1-own';
const PERSONAL = 'sk-or-v1-personal';

function jsonFetch() {
  return async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    calls.push({ url, key });
    const status = statusFor[key] ?? 200;
    const body = status === 200
      ? JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.001 }, provider: 'Fake' })
      : JSON.stringify({ error: { message: 'no' } });
    return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
  };
}

beforeEach(() => {
  calls = [];
  refusals = [];
  statusFor = {};
  globalThis.SN_WALLET_MAIN = {
    alternativeKeyFor: async (k) => (k === OWN ? { key: PERSONAL, source: 'personal' } : null),
    keySourceOf: async (k) => (k === OWN ? 'own' : k === PERSONAL ? 'personal' : ''),
    noteOwnKeyRefusal: async (r) => { refusals.push(r); },
  };
  globalThis.fetch = jsonFetch();
});

test('401/402/403 con la chiave propria: si rifà con la personale, nella stessa risposta', async () => {
  for (const st of [401, 402, 403]) {
    calls = []; refusals = [];
    statusFor = { [OWN]: st };
    const r = await P.complete({ apiKey: OWN, model: 'm', messages: [] });
    assert.equal(r.text, 'ok');
    assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL], `status ${st}`);
    assert.equal(r.keyUsed, PERSONAL);
    assert.equal(r.usage.keySource, 'personal', 'la riga d’uso si scrive: ha pagato la personale');
    assert.equal(r.keyFallback.status, st);
    assert.equal(r.usage.keyFallback.status, st);
    assert.equal(refusals.length, 1, 'il rifiuto resta registrato');
    assert.equal(refusals[0].status, st);
  }
});

test('rete, 429, 5xx, 400: nessun ripiego, l’errore risale com’è', async () => {
  for (const st of [400, 404, 429, 500, 503]) {
    calls = []; refusals = [];
    statusFor = { [OWN]: st };
    await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === st && e.provider === 'openrouter');
    assert.deepEqual(calls.map((c) => c.key), [OWN], `status ${st}: non si prova la personale`);
    assert.equal(refusals.length, 0);
  }
  // Rete: nessuna risposta HTTP, nessun secondo tentativo qui (il ritentativo
  // di rete sta nel router, providers/index.js).
  globalThis.fetch = async (url, init) => { calls.push({ url, key: String(init.headers.Authorization || '').replace('Bearer ', '') }); throw new TypeError('fetch failed'); };
  calls = [];
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), /fetch failed/);
  assert.deepEqual(calls.map((c) => c.key), [OWN]);
  assert.equal(refusals.length, 0);
});

test('con la chiave personale già in uso un 402 sono i crediti finiti: nessun ripiego', async () => {
  statusFor = { [PERSONAL]: 402 };
  await assert.rejects(P.complete({ apiKey: PERSONAL, model: 'm', messages: [] }), (e) => e.status === 402);
  assert.deepEqual(calls.map((c) => c.key), [PERSONAL]);
  assert.equal(refusals.length, 0);
});

test('chiave propria valida: una chiamata sola, nessuna riga d’uso, nessun rifiuto', async () => {
  const r = await P.complete({ apiKey: OWN, model: 'm', messages: [] });
  assert.deepEqual(calls.map((c) => c.key), [OWN]);
  assert.equal(r.keyUsed, OWN);
  assert.equal(r.usage.keySource, 'own');
  assert.equal(r.keyFallback, null);
  assert.equal(refusals.length, 0);
});

test('se anche la personale rifiuta, risale l’errore della personale e il rifiuto della propria resta registrato', async () => {
  statusFor = { [OWN]: 401, [PERSONAL]: 402 };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === 402);
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL]);
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0].status, 401);
});

// #3460 — la chiave personale spenta mentre Filo stava fermo: chi tiene le chiavi ne porta una nuova, o dice perché no.
test('401 sulla personale: la stessa richiesta riparte con la chiave nuova', async () => {
  const chieste = [];
  Object.assign(globalThis.SN_WALLET_MAIN, {
    chiaveRifiutata: async (k) => { chieste.push(k); return { key: 'sk-or-v1-nuova' }; },
    keySourceOf: async (k) => (k === OWN ? 'own' : 'personal'),
  });
  statusFor = { [PERSONAL]: 401 };
  const r = await P.complete({ apiKey: PERSONAL, model: 'm', messages: [] });
  assert.equal(r.text, 'ok');
  assert.deepEqual(calls.map((c) => c.key), [PERSONAL, 'sk-or-v1-nuova']);
  assert.equal(r.keyUsed, 'sk-or-v1-nuova');
  assert.equal(r.usage.keySource, 'personal');
  assert.equal(r.keyFallback, null);
  // Lo stesso nel ripiego dalla chiave propria.
  calls = [];
  statusFor = { [OWN]: 402, [PERSONAL]: 401 };
  const f = await P.complete({ apiKey: OWN, model: 'm', messages: [] });
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL, 'sk-or-v1-nuova']);
  assert.equal(f.keyUsed, 'sk-or-v1-nuova');
  assert.equal(f.keyFallback.status, 402);
  assert.equal(refusals[0].served, true);
  assert.deepEqual(chieste, [PERSONAL, PERSONAL], 'mai per la chiave propria');
});

test('401 sulla personale senza un posto: l\'errore dice perché, e nel ripiego resta quello della chiave propria', async () => {
  const frase = 'Non usavi Filo da un po’: sei in lista.';
  globalThis.SN_WALLET_MAIN.chiaveRifiutata = async () => ({ frase });
  statusFor = { [PERSONAL]: 401, [OWN]: 401 };
  await assert.rejects(P.complete({ apiKey: PERSONAL, model: 'm', messages: [] }), (e) => e.code === 'NO_API_KEY' && CE.friendly(e).includes(frase));
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === 401 && e.keySource === 'own');
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0].served, false);
  // Il rifiuto ha un'altra causa: risale com'è, senza un secondo tentativo.
  globalThis.SN_WALLET_MAIN.chiaveRifiutata = async () => null;
  calls = [];
  await assert.rejects(P.complete({ apiKey: PERSONAL, model: 'm', messages: [] }), (e) => e.status === 401);
  assert.deepEqual(calls.map((c) => c.key), [PERSONAL]);
});

test('senza tenutario delle chiavi (contesti senza portafoglio) il provider si comporta come prima', async () => {
  delete globalThis.SN_WALLET_MAIN;
  statusFor = { [OWN]: 401 };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === 401);
  assert.deepEqual(calls.map((c) => c.key), [OWN]);
});

test('vale anche per lo streaming, la voce, la dettatura e i vettori: stesso punto, stesso ripiego', async () => {
  statusFor = { [OWN]: 401 };
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    calls.push({ url, key });
    const status = statusFor[key] ?? 200;
    if (status !== 200) return new Response('{"error":{}}', { status });
    if (url === P.SPEECH_ENDPOINT) return new Response(Buffer.from([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/pcm;rate=24000', 'x-generation-id': 'g1' } });
    if (url === P.TRANSCRIPTIONS_ENDPOINT) return new Response(JSON.stringify({ text: 'ciao', usage: { cost: 0.001 } }), { status: 200 });
    if (url === P.EMBEDDINGS_ENDPOINT) return new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 2] }], usage: { prompt_tokens: 2, cost: 0.0001 } }), { status: 200 });
    // streaming
    const sse = 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"cost":0.001}}\n\ndata: [DONE]\n\n';
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const deltas = [];
  const st = await P.streamComplete({ apiKey: OWN, model: 'm', messages: [], onDelta: (d) => deltas.push(d) });
  assert.equal(st.text, 'ok'); assert.deepEqual(deltas, ['ok']);
  assert.equal(st.keyUsed, PERSONAL); assert.equal(st.usage.keySource, 'personal'); assert.equal(st.keyFallback.status, 401);
  const s = await P.synthesizeSpeech({ apiKey: OWN, model: 'm', text: 'ciao' });
  assert.equal(s.keyUsed, PERSONAL); assert.equal(s.keySource, 'personal'); assert.equal(s.keyFallback.status, 401);
  const t = await P.transcribe({ apiKey: OWN, model: 'm', audioBase64: 'AA==' });
  assert.equal(t.keyUsed, PERSONAL); assert.equal(t.usage.keySource, 'personal');
  const e = await P.embed({ apiKey: OWN, model: 'm', texts: ['a'] });
  assert.equal(e.keyUsed, PERSONAL); assert.equal(e.usage.keySource, 'personal');
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL, OWN, PERSONAL, OWN, PERSONAL, OWN, PERSONAL]);
});

// #1302.2 — la chiave propria quasi a zero paga ancora una risposta normale: il 402 «can only afford N» si rifà con la
// stessa chiave a N, senza passare ai crediti di Filo né far dire a Crediti che la chiave è stata rifiutata.
test('chiave propria che paga 20.000 token di risposta: risponde lei, col tetto che regge', async () => {
  const corpi = [];
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    const b = JSON.parse(init.body);
    calls.push({ url, key });
    corpi.push(b.max_tokens);
    if (key === OWN && (!b.max_tokens || b.max_tokens > 20000)) {
      return new Response(JSON.stringify({ error: { code: 402, message: `This request requires more credits, or fewer max_tokens. You requested up to ${b.max_tokens} tokens, but can only afford 20000.` } }), { status: 402 });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 });
  };
  const r = await P.complete({ apiKey: OWN, model: 'm', messages: [], maxTokens: 65536 });
  assert.equal(r.text, 'ok');
  assert.deepEqual(calls.map((c) => c.key), [OWN, OWN]);
  assert.deepEqual(corpi, [65536, 20000]);
  assert.equal(r.keyUsed, OWN);
  assert.equal(r.keyFallback, null);
  assert.equal(refusals.length, 0, 'Crediti non segna un rifiuto della chiave');
  // Sotto il minimo utile il credito è finito davvero: ripiego sui crediti di Filo, col tetto chiesto.
  calls = []; corpi.length = 0;
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    corpi.push(JSON.parse(init.body).max_tokens);
    calls.push({ url, key });
    if (key === OWN) return new Response(JSON.stringify({ error: { message: 'You requested up to 65536 tokens, but can only afford 200.' } }), { status: 402 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: {} }), { status: 200 });
  };
  const f = await P.complete({ apiKey: OWN, model: 'm', messages: [], maxTokens: 65536 });
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL]);
  assert.deepEqual(corpi, [65536, 65536]);
  assert.equal(f.keyFallback.status, 402);
});

// ── Secondo giro di verifica del ramo ────────────────────────────────────────
// OpenRouter documenta il 403 anche come moderazione del testo: non è la
// chiave, non si ripiega, Crediti non segna un rifiuto, e la chat parla del
// contenuto. Un 403 senza traccia di moderazione resta un rifiuto.
test('un 403 di moderazione non è un rifiuto della chiave; uno senza moderazione sì', async () => {
  const moderazione = '{"error":{"message":"Your chosen model requires moderation and your input was flagged","code":403,"metadata":{"reasons":["sexual"],"flagged_input":"…"}}}';
  assert.equal(W.isModerationBlock(moderazione), true);
  assert.equal(W.isModerationBlock('{"error":{"message":"forbidden"}}'), false);
  assert.equal(W.isKeyRefusal(403, moderazione), false);
  assert.equal(W.isKeyRefusal(403, '{"error":{"message":"forbidden"}}'), true);
  assert.equal(W.isKeyRefusal(401, moderazione), true, '401 e 402 sono sempre la chiave');
  assert.equal(W.isKeyRefusal(402, ''), true);
  const eMod = Object.assign(new Error(`OpenRouter 403: ${moderazione}`), { status: 403, provider: 'openrouter' });
  assert.equal(W.keyRefusalOf(eMod), 0);
  assert.equal(W.keyRefusalOf(Object.assign(new Error('OpenRouter 403: {"error":{"message":"forbidden"}}'), { status: 403 })), 403);
  const frase = CE.friendly(eMod);
  assert.match(frase, /moderazione/i, frase);
  assert.match(frase, /chiave è a posto/i, frase);
  assert.ok(!/rifiutato la tua chiave/i.test(frase), frase);

  // Nel provider: la chiave propria riceve il 403 di moderazione, nessun
  // secondo tentativo con la personale, nessun rifiuto registrato, e
  // l'errore che risale porta il corpo (per la frase in chat).
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    calls.push({ url, key });
    if (key === OWN) return new Response(moderazione, { status: 403, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === 403 && /flagged/.test(e.message) && W.keyRefusalOf(e) === 0);
  assert.deepEqual(calls.map((c) => c.key), [OWN]);
  assert.equal(refusals.length, 0);
});

test('la chiave propria che risponde: il tenutario lo viene a sapere (il rifiuto ricordato si supera); non dopo un ripiego né con la personale', async () => {
  const successi = [];
  globalThis.SN_WALLET_MAIN.noteOwnKeySuccess = async () => { successi.push(Date.now()); };
  await P.complete({ apiKey: OWN, model: 'm', messages: [] });
  assert.equal(successi.length, 1, 'chiamata buona con la propria');
  await P.complete({ apiKey: PERSONAL, model: 'm', messages: [] });
  assert.equal(successi.length, 1, 'con la personale niente');
  statusFor = { [OWN]: 402 };
  await P.complete({ apiKey: OWN, model: 'm', messages: [] });
  assert.equal(successi.length, 1, 'dopo un ripiego ha risposto la personale, non la propria');
  statusFor = { [OWN]: 500 };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }));
  assert.equal(successi.length, 1, 'una risposta cattiva non conta');
});

test('quanto resta con un tetto sulla chiave: il minore fra il residuo del tetto e il credito del conto', () => {
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.23, limit_remaining: 8.77, account: { credits: 20, usage: 18 } }), 'Spesi 1,23 $ · restano 2,00 $ sul tuo conto OpenRouter, meno del tetto della chiave (10,00 $)');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.23, limit_remaining: 8.77, account: { credits: 20, usage: 5 } }), 'Spesi 1,23 $ · restano 8,77 $ su 10,00 $', 'col conto più alto conta il tetto');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.23, limit_remaining: 8.77, account: { credits: 20, usage: 20 } }), 'Spesi 1,23 $ · restano 0,00 $ sul tuo conto OpenRouter, meno del tetto della chiave (10,00 $)', 'conto a zero');
  assert.equal(W.ownKeyBalanceLine({ limit: 10, usage: 1.23, limit_remaining: 8.77, account: null }), 'Spesi 1,23 $ · restano 8,77 $ su 10,00 $', 'senza il conto resta il tetto');
});

// #662: Crediti diceva «Filo ha usato i tuoi crediti» anche quando il ripiego
// non aveva prodotto niente (la personale in quel momento rispondeva 500).
test('il rifiuto si annota col suo esito: la personale ha risposto, oppure il ripiego è caduto e non ha speso niente', async () => {
  statusFor = { [OWN]: 402 };
  await P.complete({ apiKey: OWN, model: 'm', messages: [] });
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0].served, true, 'la personale ha risposto: i crediti sono stati usati');

  refusals = [];
  statusFor = { [OWN]: 402, [PERSONAL]: 500 };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), (e) => e.status === 500);
  assert.equal(refusals.length, 1, 'il rifiuto della chiave resta un fatto');
  assert.equal(refusals[0].status, 402);
  assert.equal(refusals[0].served, false, 'il ripiego è caduto: niente speso');

  // La rete cade proprio sul ripiego: l'errore risale, il rifiuto si annota lo stesso.
  refusals = []; calls = [];
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    if (key === PERSONAL) { calls.push({ url, key }); throw new TypeError('fetch failed'); }
    return vero(url, init);
  };
  await assert.rejects(P.complete({ apiKey: OWN, model: 'm', messages: [] }), /fetch failed/);
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL]);
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0].served, false);
});

// #1071.4: chi ha chiesto la risposta la ferma (il riquadro chiuso) mentre il ripiego è in volo. Con la risposta
// già aperta da OpenRouter la richiesta coi crediti di Filo è partita e si può pagare: conta come servita, e
// l'avviso parte. Ferma prima che OpenRouter risponda non ha prodotto niente: come un ripiego caduto.
test('ripiego fermato da chi l’ha chiesto: a risposta aperta conta come servito, prima come caduto', async () => {
  const finche = async (cond) => { for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setTimeout(r, 5)); };
  const fermato = () => new DOMException('This operation was aborted', 'AbortError');
  statusFor = { [OWN]: 402 };

  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    calls.push({ url, key });
    if (key === OWN) return new Response('{"error":{}}', { status: 402 });
    const corpo = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(': OPENROUTER PROCESSING\n\n'));
        init.signal.addEventListener('abort', () => c.error(fermato()));
      },
    });
    return new Response(corpo, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const ac = new AbortController();
  const aperta = P.streamComplete({ apiKey: OWN, model: 'm', messages: [], onDelta: () => {}, signal: ac.signal });
  await finche(() => refusals.length > 0);
  ac.abort();
  await assert.rejects(aperta, (e) => e.name === 'AbortError');
  assert.deepEqual(calls.map((c) => c.key), [OWN, PERSONAL]);
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0].served, true, 'la risposta coi crediti di Filo era già aperta');

  refusals = []; calls = [];
  globalThis.fetch = async (url, init) => {
    const key = String(init.headers.Authorization || '').replace('Bearer ', '');
    calls.push({ url, key });
    if (key === OWN) return new Response('{"error":{}}', { status: 402 });
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(fermato())));
  };
  const ac2 = new AbortController();
  const chiusa = P.streamComplete({ apiKey: OWN, model: 'm', messages: [], onDelta: () => {}, signal: ac2.signal });
  await finche(() => calls.length === 2);
  ac2.abort();
  await assert.rejects(chiusa, (e) => e.name === 'AbortError');
  assert.equal(refusals.length, 1, 'il rifiuto della chiave resta un fatto');
  assert.equal(refusals[0].served, false, 'OpenRouter non aveva ancora risposto: niente speso');
});

test('la nota della pagina dice che Filo ha usato la settimana solo se è successo', () => {
  const usati = W.ownKeyRefusalNote({ at: '2026-09-18T07:41:00.000Z', status: 402, usedCredits: true });
  assert.match(usati, /ha usato la tua settimana/);
  const vecchia = W.ownKeyRefusalNote({ at: '2026-09-18T07:41:00.000Z', status: 402 });
  assert.match(vecchia, /ha usato la tua settimana/, 'i rifiuti annotati prima di #662 restano com’erano');
  const caduto = W.ownKeyRefusalNote({ at: '2026-09-18T07:41:00.000Z', status: 402, usedCredits: false });
  assert.doesNotMatch(caduto, /ha usato/);
  assert.match(caduto, /rifiutato la tua chiave/);
  assert.match(caduto, /credito è finito/);
  assert.match(caduto, /18 set/);
  assert.match(caduto, /prova prima lei/);
});
