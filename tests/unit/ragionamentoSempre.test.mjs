// #3445: un modello che non lascia spegnere il ragionamento (Claude Opus 5.5 risponde 400 a `thinking` disabled) non fa
// fallire la chiamata: «spento» diventa lo sforzo più basso, con una richiesta in più la prima volta e nessuna dopo.
// Il servizio è finto al posto di fetch, come negli altri test del router; i corpi hanno la forma che il router inoltra.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants', 'wallet', 'contatoriGiornalieri', 'chatErrors']) require(`../../src/shared/${f}.js`);
require('../../src/main/services/providers/openrouter.js');
require('../../src/shared/ragionaSempre.js');
const OR = globalThis.SN_PROVIDER_OPENROUTER;
const CE = globalThis.SN_CHAT_ERRORS;
const RS = globalThis.SN_RAGIONA_SEMPRE;
beforeEach(() => OR.forgetReasoningRefusals());

const OPUS = 'anthropic/claude-opus-5.5';
// Il router passa il corpo del produttore in metadata.raw, una stringa JSON dentro il JSON.
const dalProduttore = (message) => JSON.stringify({
  error: { message: 'Provider returned error', code: 400, metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }), provider_name: 'Anthropic' } },
  user_id: 'user_x',
});
const SPENTO_RIFIUTATO = dalProduttore('thinking.type: "disabled" is not supported for this model. Thinking is always on: use output_config.effort to control it.');
const OBBLIGATORIO = JSON.stringify({ error: { message: 'Reasoning is mandatory for this endpoint and cannot be disabled.', code: 400 } });

function sse(events) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) { for (const e of events) c.enqueue(enc.encode(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`)); c.close(); },
  });
}
const ok = (stream) => (stream
  ? new Response(sse([{ provider: 'Anthropic', choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }, '[DONE]']), { status: 200 })
  : new Response(JSON.stringify({ provider: 'Anthropic', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2 } }), { status: 200 }));

// Il servizio: 400 al ragionamento spento, 200 allo sforzo basso. Tiene i corpi ricevuti.
function servizio(rifiuto = SPENTO_RIFIUTATO) {
  const corpi = [];
  const fetchFinto = async (_url, opts) => {
    const b = JSON.parse(opts.body);
    corpi.push(b);
    if (b.reasoning && b.reasoning.enabled === false) return new Response(rifiuto, { status: 400, headers: { 'content-type': 'application/json' } });
    return ok(b.stream);
  };
  return { corpi, fetchFinto };
}
async function conFetch(impl, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = orig; }
}
const TOOLS = [{ type: 'function', function: { name: 'CERCA_WEB', parameters: { type: 'object', properties: {} } } }];

// Due chiamate di fila: la prima paga il rifiuto con una richiesta in più, la seconda parte già con lo sforzo basso.
function spentoRifiutato(metodo, conStrumenti) {
  const chiama = () => OR[metodo]({
    apiKey: 'k', model: OPUS, messages: [{ role: 'user', content: 'spiega «ciao»' }], reasoning: 'off',
    ...(conStrumenti ? { tools: TOOLS } : {}),
  });
  return async () => {
    const s = servizio();
    await conFetch(s.fetchFinto, async () => {
      const prima = await chiama();
      assert.equal(prima.text, 'ok', 'la chiamata riesce');
      assert.equal(s.corpi.length, 2, 'una richiesta in più');
      assert.deepEqual(s.corpi[0].reasoning, { enabled: false });
      assert.deepEqual(s.corpi[1].reasoning, { effort: 'low' });
      assert.equal(prima.ragionamentoTolto, true, 'il contatore del ragionamento cambiato la conta');
      assert.deepEqual(OR.modelliCheRagionanoSempre(), [OPUS]);

      const seconda = await chiama();
      assert.equal(seconda.text, 'ok');
      assert.equal(s.corpi.length, 3, 'la seconda selezione non ripaga il rifiuto');
      assert.deepEqual(s.corpi[2].reasoning, { effort: 'low' });
      assert.equal(seconda.ragionamentoTolto, undefined);
    });
  };
}
test('complete: lo spento rifiutato diventa sforzo basso, e la seconda volta non si ripaga', async () => {
  await spentoRifiutato('complete', false)();
});
test('complete con gli strumenti: lo spento rifiutato diventa sforzo basso', async () => {
  await spentoRifiutato('complete', true)();
});
test('streamComplete: lo spento rifiutato diventa sforzo basso, e la seconda volta non si ripaga', async () => {
  await spentoRifiutato('streamComplete', false)();
});
test('streamComplete con gli strumenti: lo spento rifiutato diventa sforzo basso', async () => {
  await spentoRifiutato('streamComplete', true)();
});

test('anche il «mandatory» del router vale come rifiuto dello spento', async () => {
  const s = servizio(OBBLIGATORIO);
  await conFetch(s.fetchFinto, async () => {
    const r = await OR.complete({ apiKey: 'k', model: 'openai/gpt-6', messages: [{ role: 'user', content: 'x' }], reasoning: 'off' });
    assert.equal(r.text, 'ok');
    assert.equal(s.corpi.length, 2);
  });
});

test('un altro rifiuto non si rifà, e un modello che rifiuta anche lo sforzo basso non si ricorda', async () => {
  const corpi = [];
  const temperatura = dalProduttore('temperature: Input should be less than or equal to 1');
  await conFetch(async (_u, opts) => { corpi.push(JSON.parse(opts.body)); return new Response(temperatura, { status: 400 }); }, async () => {
    await assert.rejects(OR.complete({ apiKey: 'k', model: OPUS, messages: [{ role: 'user', content: 'x' }], reasoning: 'off' }),
      (e) => e.code === 'PARAMETRO_RIFIUTATO');
    assert.equal(corpi.length, 1, 'un parametro che non è il ragionamento non si ritenta');
  });
  const sempre = [];
  await conFetch(async (_u, opts) => { sempre.push(JSON.parse(opts.body)); return new Response(SPENTO_RIFIUTATO, { status: 400 }); }, async () => {
    await assert.rejects(OR.complete({ apiKey: 'k', model: OPUS, messages: [{ role: 'user', content: 'x' }], reasoning: 'off' }),
      (e) => e.code === 'PARAMETRO_RIFIUTATO');
    assert.equal(sempre.length, 2, 'una sola ripetizione');
  });
  assert.deepEqual(OR.modelliCheRagionanoSempre(), []);
});

test('un ragionamento chiesto acceso non passa di qui', async () => {
  const s = servizio();
  await conFetch(s.fetchFinto, async () => {
    await OR.complete({ apiKey: 'k', model: OPUS, messages: [{ role: 'user', content: 'x' }], reasoning: 'high' });
  });
  assert.equal(s.corpi.length, 1);
  assert.deepEqual(s.corpi[0].reasoning, { effort: 'high' });
});

test('la regola del testo: nomina il ragionamento e lo rifiuta, con uno status da rifiuto', () => {
  assert.equal(CE.spegnimentoRifiutato(400, SPENTO_RIFIUTATO), true);
  assert.equal(CE.spegnimentoRifiutato(400, OBBLIGATORIO), true);
  assert.equal(CE.spegnimentoRifiutato(500, SPENTO_RIFIUTATO), false, 'un guasto del servizio non è un rifiuto');
  assert.equal(CE.spegnimentoRifiutato(400, dalProduttore('temperature: Input should be less than or equal to 1')), false);
  assert.equal(CE.spegnimentoRifiutato(404, 'No endpoints found that can handle the requested parameters.'), false);
});

test('la nota delle pagine: solo con lo spento, solo sui modelli che l’hanno rifiutato', () => {
  assert.equal(RS.vale(OPUS, 'off', [OPUS]), true);
  assert.equal(RS.vale(OPUS, 'low', [OPUS]), false);
  assert.equal(RS.vale(OPUS, 'off', []), false);
  assert.equal(RS.vale('', 'off', ['']), false);
  assert.equal(RS.vale(` ${OPUS} `, 'off', [OPUS]), true);
});
