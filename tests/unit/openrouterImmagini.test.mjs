// #3497: la chiamata di un modello che fa solo immagini, dal cancello fino alla rete (finta): indirizzo, politica sui
// fornitori, chi ha servito letto dall'intestazione, costo vero, crediti finiti. Nessuna chiamata a pagamento.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'filoContesto', 'filoTrattoVivo', 'guardianoStatico', 'wallet', 'chatErrors', 'immaginiModelli']) {
  require(`../../src/shared/${f}.js`);
}
require('../../src/main/services/providers/openrouter.js');
require('../../src/main/services/providers/index.js');
require('../../src/main/services/modelGate.js');
const Immagini = require('../../src/main/services/providers/openrouterImmagini.js');

const C = globalThis.SN_CONST;
const FLUX = 'black-forest-labs/flux-3-1-image';
const KLEIN = 'black-forest-labs/flux-3-image-klein';
const JPG64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const OK = { created: 1, data: [{ b64_json: JPG64, media_type: 'image/jpeg' }], usage: { prompt_tokens: 0, completion_tokens: 4175, cost: 0.01125 } };
const ESCLUSI = ['google', 'openai'];

beforeEach(() => Immagini.dimenticaCatalogo());

// `rispondi(richiesta)` → { status?, corpo, servito? } per le sole chiamate a pagamento; il catalogo è `catalogo`.
async function conRete({ rispondi, catalogo = [] }, fn) {
  const viste = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    if (String(url) === Immagini.CATALOGO_ENDPOINT) return Response.json({ data: catalogo });
    if (opts.method !== 'POST') return Response.json({ data: {} });
    const req = { url: String(url), corpo: JSON.parse(opts.body), chiave: opts.headers.Authorization };
    viste.push(req);
    const r = rispondi(req);
    // Un produttore che non risponde: solo la scadenza (o chi ferma) chiude la richiesta, come nel fetch vero.
    const mai = () => new Promise((_, no) => { opts.signal.addEventListener('abort', () => no(opts.signal.reason), { once: true }); });
    if (r.mai === 'risposta') return mai();
    if (r.mai === 'corpo') return { ok: true, status: 200, headers: new Headers(), json: mai };
    return new Response(JSON.stringify(r.corpo), { status: r.status || 200, headers: { 'Content-Type': 'application/json', 'X-Provider-Name': r.servito || 'Black Forest Labs' } });
  };
  try { return { r: await fn().then((v) => v, (e) => ({ errore: e })), viste }; } finally { globalThis.fetch = orig; }
}

const catena = (...t) => t.map((a) => ({
  provider: 'openrouter', apiKey: 'k', providerRouting: { ignore: ESCLUSI, sort: 'latency' }, ...a,
}));
function cancello(attempts, costi = []) {
  return globalThis.SN_MODEL_GATE.create({
    getSettings: async () => ({}), buildChain: () => attempts, modelFor: () => 'x',
    costs: { isOverLimit: async () => false, record: async (c) => { costi.push(c); return 0.01; } },
    noteServed: (_s, _a, r) => ({ servedBy: r.servedBy, violation: Boolean(C.servedPolicyViolation(r.servedBy, r.model, ESCLUSI)) }),
  });
}
const crea = (g, testo, extra = {}) => g.complete({ action: C.ACTIONS.IMAGE_GEN, messages: [{ role: 'user', content: testo }], modalities: ['image', 'text'], ...extra });

test('va a /images con la richiesta com\'è scritta, 1K, qualità bassa, solo il produttore, esclusi e nessun ripiego', async () => {
  const costi = [];
  const testo = 'un elefante rosa che palleggia con delle uova';
  const { r, viste } = await conRete({ rispondi: () => ({ corpo: OK }) }, () => crea(cancello(catena({ model: FLUX, quality: 'low' }), costi), testo, { proporzioni: '16:9' }));
  assert.equal(viste.length, 1);
  assert.equal(viste[0].url, 'https://openrouter.ai/api/v1/images');
  const { provider, ...corpo } = viste[0].corpo;
  assert.deepEqual(corpo, { model: FLUX, prompt: testo, resolution: '1K', quality: 'low', aspect_ratio: '16:9', output_format: 'jpeg' });
  assert.deepEqual(provider.only, ['black-forest-labs']);
  assert.deepEqual(provider.ignore, ESCLUSI);
  assert.equal(provider.allow_fallbacks, false);
  assert.equal(provider.sort, undefined);
  assert.deepEqual(r.images, [`data:image/jpeg;base64,${JPG64}`]);
  assert.equal(r.servedBy, 'Black Forest Labs');
  assert.equal(r.violation, false);
  assert.equal(costi[0].usage.costUsd, 0.01125, 'il costo è quello vero della risposta');
});

test('un fornitore escluso nell\'intestazione si segnala', async () => {
  const { r } = await conRete({ rispondi: () => ({ corpo: OK, servito: 'Google' }) }, () => crea(cancello(catena({ model: FLUX })), 'un gatto'));
  assert.equal(r.servedBy, 'Google');
  assert.equal(r.violation, true);
});

test('Klein parte senza qualità: non la conosce', async () => {
  const { viste } = await conRete({ rispondi: () => ({ corpo: OK }) }, () => crea(cancello(catena({ model: KLEIN, quality: 'low' })), 'un gatto'));
  assert.equal(viste[0].corpo.quality, undefined);
  assert.equal(viste[0].corpo.resolution, '1K');
});

test('il catalogo vale per gli altri: solo immagini va a /images, immagini e testo resta in chat, sconosciuto resta in chat', async () => {
  const voce = (id, ...output_modalities) => ({ id, architecture: { output_modalities }, supported_parameters: { aspect_ratio: { type: 'enum', values: ['1:1'] } } });
  const rete = { catalogo: [voce('acme/solo', 'image'), voce('acme/misto', 'image', 'text')], rispondi: (q) => ({ corpo: /images$/.test(q.url) ? OK : { choices: [{ message: { content: 'ok' } }] } }) };
  for (const [model, dove] of [['acme/solo', /\/images$/], ['acme/misto', /chat\/completions$/], ['acme/boh', /chat\/completions$/]]) {
    const { viste } = await conRete(rete, () => crea(cancello(catena({ model })), 'un gatto', { proporzioni: '16:9' }));
    assert.match(viste[0].url, dove, model);
    assert.equal(viste[0].corpo.aspect_ratio, undefined, 'una proporzione che il modello non dichiara non parte');
  }
});

test('tetto raggiunto: il limite della chiave (403) o del conto (402) ferma la catena senza provare il modello dopo', async () => {
  const W = globalThis.SN_WALLET;
  for (const [status, corpo] of [
    [403, { error: { code: 403, message: 'Limit reached', metadata: { limit_source: 'openrouter_key_limit' } } }],
    [402, { error: { code: 402, message: 'Insufficient credits' } }],
  ]) {
    const { r, viste } = await conRete({ rispondi: () => ({ status, corpo }) }, () => crea(cancello(catena({ model: FLUX }, { model: KLEIN })), 'un gatto'));
    assert.equal(viste.length, 1, String(status));
    assert.equal(W.isTettoRaggiunto(r.errore), true, String(status));
  }
});

test('un disegno che non arriva entro il limite non si ripete da solo, perché può essere già pagato: una richiesta per modello, poi la riserva o l\'errore d\'attesa', async () => {
  const vera = AbortSignal.timeout;
  const scadenze = [];
  // Una scadenza da sola non tiene in vita il processo: senza questo la prova finirebbe mentre aspetta.
  const vivo = setInterval(() => {}, 1000);
  AbortSignal.timeout = (ms) => {
    if (ms !== Immagini.ATTESA_MAX_MS) return vera.call(AbortSignal, ms);
    scadenze.push(ms);
    return vera.call(AbortSignal, 30);
  };
  try {
    for (const mai of ['risposta', 'corpo']) {
      const conRiserva = await conRete({ rispondi: (q) => (q.corpo.model === FLUX ? { mai } : { corpo: OK }) },
        () => crea(cancello(catena({ model: FLUX, quality: 'low' }, { model: KLEIN })), 'un gatto'));
      assert.deepEqual(conRiserva.viste.map((v) => v.corpo.model), [FLUX, KLEIN], mai);
      assert.equal(conRiserva.r.images.length, 1, mai);
      const senza = await conRete({ rispondi: () => ({ mai }) }, () => crea(cancello(catena({ model: FLUX }, { model: KLEIN })), 'un gatto'));
      assert.deepEqual(senza.viste.map((v) => v.corpo.model), [FLUX, KLEIN], mai);
      assert.equal(senza.r.errore.code, 'ATTESA_IMMAGINE', mai);
    }
    assert.equal(scadenze.length, 8, 'ogni richiesta ha la sua scadenza');
  } finally { AbortSignal.timeout = vera; clearInterval(vivo); }
});

test('un errore del modello passa alla riserva della catena, dallo stesso produttore', async () => {
  const { r, viste } = await conRete({ rispondi: (q) => (q.corpo.model === FLUX ? { status: 400, corpo: { error: { message: 'boom' } } } : { corpo: OK }) },
    () => crea(cancello(catena({ model: FLUX, quality: 'low' }, { model: KLEIN })), 'un gatto'));
  assert.deepEqual(viste.map((v) => v.corpo.model), [FLUX, KLEIN]);
  assert.equal(r.model, KLEIN);
  assert.equal(r.images.length, 1);
});
