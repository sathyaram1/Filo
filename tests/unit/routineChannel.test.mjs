// Unit test del canale autenticato lato routine (scripts/routine-channel.mjs).
//
// COSA TESTIAMO (puro + rete finta, gira in ms):
//   - readTicketReply: la distinzione fra "niente da fare" e "non riesco a
//     sapere se c'è qualcosa da fare". È la stessa distinzione che nel cammino
//     su git è costata un'ondata di lavoro fantasma (una coda illeggibile che
//     sembrava una giornata tranquilla): schiacciarle sullo stesso esito è il
//     bug, non un dettaglio di stile.
//   - call: ritenta i guasti che possono passare da soli, NON i rifiuti.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../scripts/routine-channel.mjs');
const { readTicketReply, call, release } = mod;

const reply = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  text: async () => JSON.stringify(body),
});

test('biglietto rilasciato → si lavora', () => {
  const r = readTicketReply(200, { ok: true, work: true, ticket: 'abc' });
  assert.deepEqual(r, { outcome: 'work', ticket: 'abc' });
});

test('routine spente o coda vuota → niente da fare, col motivo', () => {
  assert.deepEqual(readTicketReply(200, { ok: true, work: false, reason: 'off' }),
    { outcome: 'nothing', reason: 'off' });
  assert.deepEqual(readTicketReply(200, { ok: true, work: false, reason: 'idle' }),
    { outcome: 'nothing', reason: 'idle' });
});

test('coda illeggibile NON è "niente da fare": è un guasto', () => {
  const r = readTicketReply(503, { ok: false, reason: 'queue_unreadable' });
  assert.equal(r.outcome, 'fault');
  assert.equal(r.reason, 'queue_unreadable');
});

test('parola d ordine rifiutata → guasto, non giornata tranquilla', () => {
  assert.equal(readTicketReply(401, { ok: false, reason: 'bad_passphrase' }).outcome, 'fault');
});

test('risposta senza biglietto ma con work:true → guasto (mai lavorare alla cieca)', () => {
  assert.equal(readTicketReply(200, { ok: true, work: true }).outcome, 'fault');
});

test('un guasto del server viene ritentato', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls < 3 ? reply(503, { ok: false, reason: 'server_error' })
      : reply(200, { ok: true, work: true, ticket: 't' });
  };
  const r = await call('routineTicket', {}, { fetchImpl, sleep: async () => {}, attempts: 3 });
  assert.equal(calls, 3);
  assert.equal(r.body.ticket, 't');
});

test('un RIFIUTO non viene ritentato (consumerebbe solo il tetto)', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return reply(401, { ok: false, reason: 'bad_ticket' }); };
  const r = await call('routineWork', {}, { fetchImpl, sleep: async () => {}, attempts: 3 });
  assert.equal(calls, 1);
  assert.equal(r.status, 401);
});

test('la richiesta di biglietto porta lo stesso id in ogni tentativo, e un altro alla richiesta dopo (#3894)', async () => {
  const id = [];
  const fetchImpl = async (url, o) => {
    id.push(JSON.parse(o.body).richiesta);
    if (id.length === 1) throw new Error('ECONNRESET');
    return id.length === 2 ? reply(503, { ok: false, reason: 'biglietto_in_corso' }) : reply(200, { ok: true, work: true, ticket: 't' });
  };
  const opts = { fetchImpl, sleep: async () => {}, attempts: 3, env: {} };
  assert.deepEqual(await mod.ticket('parola', opts), { outcome: 'work', ticket: 't' });
  await mod.ticket('parola', opts);
  assert.equal(id.length, 4);
  assert.match(id[0], /^[0-9a-f]{32}$/);
  assert.deepEqual([id[1], id[2]], [id[0], id[0]]);
  assert.notEqual(id[3], id[0]);
});

/** Un server vero sulla macchina: `risposte` in ordine, [codice, corpo]; l'ultima resta. */
async function colServer(risposte, fn) {
  const { createServer } = await import('node:http');
  let n = 0;
  const srv = createServer((req, res) => {
    req.resume();
    const [codice, corpo] = risposte[Math.min(n, risposte.length - 1)];
    n += 1;
    res.writeHead(codice, { 'Content-Type': 'application/json' });
    res.end(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  });
  await new Promise((ok) => { srv.listen(0, '127.0.0.1', ok); });
  const attese = [];
  const { port } = srv.address();
  const fetchImpl = (url, o) => fetch(`http://127.0.0.1:${port}/${String(url).split('/').pop()}`, o);
  try {
    const r = await fn({ fetchImpl, sleep: async (ms) => { attese.push(ms); }, env: {} });
    return { r, chiamate: n, attese };
  } finally { srv.close(); }
}
const PRESO = [200, { ok: true, work: true, ticket: 't' }];

test('un server caduto non chiude la sessione: il biglietto si richiede dopo 30 e dopo 60 secondi (#3633)', async () => {
  const chiedi = (o) => mod.ticket('parola', o);
  // Cloud Run risponde a un'istanza morta con una pagina, non col JSON del canale; senza istanze libere è un 429.
  const su = await colServer([[503, 'The request failed'], [429, 'Rate exceeded.'], PRESO], chiedi);
  assert.deepEqual(su, { r: { outcome: 'work', ticket: 't' }, chiamate: 3, attese: [30000, 60000] });
  const giu = await colServer([[503, 'The request failed']], chiedi);
  assert.deepEqual([giu.r.outcome, giu.r.reason, giu.chiamate], ['fault', 'malformed_response', 3]);
});

test('un server caduto e poi il tetto al minuto: la stessa richiesta li aspetta tutti e due (#3633, #3883)', async () => {
  const troppi = [429, { ok: false, reason: 'rate_limited', detail: 'oltre 6 biglietti al minuto: riprova fra 17 s', riprovaFraMs: 16500 }];
  const { r, chiamate, attese } = await colServer([[503, 'The request failed'], troppi, PRESO], (o) => mod.ticket('parola', o));
  assert.deepEqual([r, chiamate, attese[0]], [{ outcome: 'work', ticket: 't' }, 3, 30000]);
  assert.ok(attese[1] >= 16500 && attese.length === 2, String(attese));
});

test('il tetto al minuto non si aspetta oltre il tempo del comando, o la sessione perderebbe la risposta (#3633)', async () => {
  const troppi = [429, { ok: false, reason: 'rate_limited', detail: 'oltre 6 biglietti al minuto: riprova fra 17 s', riprovaFraMs: 16500 }];
  const { r, chiamate } = await colServer([troppi], (o) => mod.ticket('parola', { ...o, entro: Date.now() + 20000 }));
  assert.deepEqual([r.reason, chiamate], ['rate_limited', 1]);
});

test('rete giù per tutti i tentativi → guasto dichiarato, mai un finto "ok"', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error('ENOTFOUND'); };
  const r = await call('routineTicket', {}, { fetchImpl, sleep: async () => {}, attempts: 2 });
  assert.equal(calls, 2);
  assert.equal(r.body.ok, false);
  assert.equal(readTicketReply(r.status, r.body).outcome, 'fault');
});

test('una risposta che non si legge alla consegna è un guasto, non un rifiuto da «leggere il motivo»', () => {
  // Verifica del giro 3 sul lavoro di lancio: una pagina HTML con codice 200
  // usciva come «il server ha guardato e ha detto no».
  assert.equal(mod.classifyReply(200, { ok: false, reason: 'malformed_response' }), 'fault');
  assert.equal(mod.classifyReply(404, { ok: false, reason: 'malformed_response' }), 'fault');
  assert.equal(mod.classifyReply(400, { ok: false, reason: 'malformed' }), 'refused');
  assert.equal(mod.classifyReply(200, { ok: true }), 'ok');
});

test('una risposta non interpretabile è un guasto, non un successo vuoto', async () => {
  const fetchImpl = async () => ({ status: 200, ok: true, text: async () => 'non-json' });
  const r = await call('routineTicket', {}, { fetchImpl, sleep: async () => {}, attempts: 1 });
  assert.equal(r.body.ok, false);
  assert.equal(readTicketReply(r.status, r.body).outcome, 'fault');
});

// ── Guasto dichiarato ───────────────────────────

test('guasto dichiarato da un worker → la richiesta di biglietto esce con GUASTO (il giro si ferma)', () => {
  // Il server risponde fault_declared quando un worker ha dichiarato un guasto
  // nel rilascio: per l'orchestratore è exit 3 — chiudi, MAI rispawnare (con
  // una causa deterministica i worker morirebbero in fila).
  const r = readTicketReply(503, { ok: false, reason: 'fault_declared' });
  assert.equal(r.outcome, 'fault');
  assert.equal(r.reason, 'fault_declared');
});

test('un guasto DICHIARATO non si ritenta: è una risposta, non un interruzione di rete', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return reply(503, { ok: false, reason: 'fault_declared' }); };
  const r = await call('routineTicket', {}, { fetchImpl, sleep: async () => {}, attempts: 3 });
  assert.equal(calls, 1, 'ritentarlo darebbe tre volte lo stesso no, consumando solo tempo');
  assert.equal(readTicketReply(r.status, r.body).outcome, 'fault');
});

test('release con guasto: il motivo viaggia nel corpo, col suo nome', async () => {
  let sent = null;
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return reply(200, { ok: true }); };
  const r = await release('tkt-1', 'la coda dei feedback è illeggibile', { fetchImpl, sleep: async () => {} });
  assert.equal(r.ok, true);
  assert.equal(sent.ticket, 'tkt-1');
  assert.equal(sent.fault, 'la coda dei feedback è illeggibile');
});

test('release normale: NESSUN campo fault nel corpo (un rilascio pulito non è un guasto)', async () => {
  let sent = null;
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return reply(200, { ok: true }); };
  await release('tkt-1', '', { fetchImpl, sleep: async () => {} });
  assert.equal('fault' in sent, false);
});

test('biglietto con ruolo → il ruolo passa; senza ruolo → nessuna chiave in più', () => {
  assert.deepEqual(readTicketReply(200, { ok: true, work: true, ticket: 'abc', role: 'secaudit' }),
    { outcome: 'work', ticket: 'abc', role: 'secaudit' });
  assert.deepEqual(readTicketReply(200, { ok: true, work: true, ticket: 'abc', role: '' }),
    { outcome: 'work', ticket: 'abc' });
});

// #1189: modello e sforzo decisi dal server viaggiano col biglietto; assenti, vuoti o non stringhe non ci sono.
test('biglietto con model ed effort → passano; vuoti o non stringhe → nessuna chiave in più', () => {
  assert.deepEqual(readTicketReply(200, { ok: true, work: true, ticket: 'abc', role: 'new-work', model: 'haiku', effort: 'low' }),
    { outcome: 'work', ticket: 'abc', role: 'new-work', model: 'haiku', effort: 'low' });
  assert.deepEqual(readTicketReply(200, { ok: true, work: true, ticket: 'abc', model: ' fable ', effort: 'max' }),
    { outcome: 'work', ticket: 'abc', model: 'fable', effort: 'max' });
  for (const [model, effort] of [['', '   '], [null, undefined], [5, { x: 1 }]]) {
    assert.deepEqual(readTicketReply(200, { ok: true, work: true, ticket: 'abc', model, effort }), { outcome: 'work', ticket: 'abc' });
  }
  assert.equal(readTicketReply(200, { ok: true, work: false, model: 'opus' }).model, undefined, 'niente lavoro, niente decisione');
});
