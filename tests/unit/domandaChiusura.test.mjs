// Unit test della domanda di fine sessione: il client del canale (routine-channel.mjs
// domanda/risposta), lo strumento dell'owner (routine-domanda.mjs) e i testi di ruolo.
// Il server può non avere ancora l'endpoint: allora si chiude comunque (exit 2).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..');
const CANALE = resolve(ROOT, 'scripts', 'routine-channel.mjs');
// Col biglietto a mano il canale vuole la forma di un biglietto: uno finto ma della forma giusta.
const TK = 'bigliettodiprova0123';
const canale = await import('../../scripts/routine-channel.mjs');
const owner = await import('../../scripts/routine-domanda.mjs');
const { absolutizeRecipe } = await import('../../scripts/lib/tools-pin.mjs');
const { espandiInclusioni } = await import('../../scripts/lib/role-text.mjs');

const { senzaSessione } = await import('../helpers/sessione.mjs');
const { cartellaTemporanea, togliCartella } = await import('../helpers/percorsi.mjs');
const { LISTINO } = await import('../../scripts/lib/listino-modelli.mjs');
// Il preflight di una prova non tocca le impostazioni utente vere.
process.env.CLAUDE_CONFIG_DIR = cartellaTemporanea('filo-claude-utente-');

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const piano = { sleep: async () => {} };

// ─── corpi delle richieste ──────────────────────────────────────────────────

test('corpo: una credenziale sola, e l\'id viaggia solo con la parola d\'ordine', () => {
  assert.deepEqual(canale.corpoChiusura('question', { passphrase: 'p' }), { passphrase: 'p', op: 'question' });
  assert.deepEqual(canale.corpoChiusura('question', { ticket: 't' }), { ticket: 't', op: 'question' });
  assert.deepEqual(canale.corpoChiusura('answer', { passphrase: 'p', id: 'c1', answer: 'niente' }),
    { passphrase: 'p', op: 'answer', id: 'c1', answer: 'niente' });
  assert.deepEqual(canale.corpoChiusura('answer', { ticket: 't', id: 'ignorato', answer: 'x' }),
    { ticket: 't', op: 'answer', answer: 'x' });
  assert.throws(() => canale.corpoChiusura('question', { passphrase: 'p', ticket: 't' }));
  assert.throws(() => canale.corpoChiusura('question', {}));
});

// ─── lettura delle risposte ed exit ─────────────────────────────────────────

test('endpoint che non esiste (404 senza motivo del server), rete giù, 5xx → nessuna domanda, exit 2', () => {
  for (const [s, b] of [[404, { ok: false, reason: 'malformed_response' }], [404, {}], [0, { ok: false, reason: 'network' }], [503, { ok: false }]]) {
    const r = canale.leggiRispostaChiusura(s, b);
    assert.equal(r.esito, 'assente', `${s} ${JSON.stringify(b)}`);
    assert.equal(canale.EXIT_CHIUSURA[r.esito], 2);
  }
  assert.equal(canale.leggiRispostaChiusura(404, {}).reason, 'endpoint_assente');
});

test('un no del server è un rifiuto (exit 4), anche quando è un 404 col suo motivo', () => {
  for (const [s, reason] of [[404, 'bad_closing'], [409, 'already_answered'], [400, 'answer_missing'], [401, 'bad_passphrase'], [400, 'bad_request']]) {
    const r = canale.leggiRispostaChiusura(s, { ok: false, reason });
    assert.equal(r.esito, 'rifiutato', reason);
    assert.equal(r.reason, reason);
    assert.equal(canale.EXIT_CHIUSURA[r.esito], 4);
  }
});

test('answer_too_big: il rifiuto porta byte e massimo, e la riga stampata li dice', () => {
  const r = canale.leggiRispostaChiusura(413, { ok: false, reason: 'answer_too_big', bytes: 40123, max: 32768 });
  assert.equal(r.esito, 'rifiutato');
  const riga = canale.testoRifiutoChiusura(r);
  assert.match(riga, /answer_too_big/);
  assert.match(riga, /40123/);
  assert.match(riga, /32768/);
});

test('domanda: va a routineClosing col corpo giusto e torna testo e id', async () => {
  let url = ''; let corpo = null;
  const fetchImpl = async (u, init) => { url = u; corpo = JSON.parse(init.body); return reply(200, { ok: true, id: 'c9', question: 'Cosa non ha funzionato?' }); };
  const r = await canale.domandaChiusura({ passphrase: 'p' }, { fetchImpl, ...piano });
  assert.match(url, /\/routineClosing$/);
  const { requestId, ...resto } = corpo;
  assert.deepEqual(resto, { passphrase: 'p', op: 'question' });
  assert.match(requestId, /^[A-Za-z0-9_-]{8,128}$/);
  assert.deepEqual(r, { esito: 'ok', question: 'Cosa non ha funzionato?', id: 'c9' });
});

test('domanda: i ritentativi della stessa invocazione portano lo stesso requestId, un\'altra invocazione no', async () => {
  const visti = [];
  let n = 0;
  const fetchImpl = async (u, init) => {
    visti.push(JSON.parse(init.body).requestId);
    n += 1;
    return n === 1 ? reply(503, { ok: false, reason: 'server_error' }) : reply(200, { ok: true, id: 'c1', question: 'D?' });
  };
  const r = await canale.domandaChiusura({ passphrase: 'p' }, { fetchImpl, ...piano });
  assert.equal(r.esito, 'ok');
  assert.equal(visti.length, 2);
  assert.match(visti[0], /^[A-Za-z0-9_-]{8,128}$/);
  assert.equal(visti[1], visti[0]);
  await canale.domandaChiusura({ passphrase: 'p' }, { fetchImpl, ...piano });
  assert.notEqual(visti[2], visti[0]);
  // Col biglietto il documento è già quello del biglietto: niente id.
  let corpo = null;
  await canale.domandaChiusura({ ticket: 't' }, { fetchImpl: async (u, init) => { corpo = JSON.parse(init.body); return reply(200, { ok: true, question: 'D?' }); }, ...piano });
  assert.equal('requestId' in corpo, false);
});

test('domanda: un ok senza testo, o senza l\'id per rispondere, non è una domanda', async () => {
  const senzaId = await canale.domandaChiusura({ passphrase: 'p' }, { fetchImpl: async () => reply(200, { ok: true, question: 'D?' }), ...piano });
  assert.equal(senzaId.esito, 'assente');
  const vuota = await canale.domandaChiusura({ ticket: 't' }, { fetchImpl: async () => reply(200, { ok: true, question: '  ' }), ...piano });
  assert.equal(vuota.esito, 'assente');
  const worker = await canale.domandaChiusura({ ticket: 't' }, { fetchImpl: async () => reply(200, { ok: true, question: 'D?' }), ...piano });
  assert.equal(worker.esito, 'ok', 'col biglietto l\'id non serve');
});

test('risposta: il testo parte intero, anche lungo (il tetto lo tiene il server, col rifiuto)', async () => {
  const lungo = 'à'.repeat(40000);
  let corpo = null;
  const fetchImpl = async (u, init) => { corpo = JSON.parse(init.body); return reply(200, { ok: true }); };
  const r = await canale.rispostaChiusura({ ticket: 't' }, lungo, { fetchImpl, ...piano });
  assert.equal(r.esito, 'ok');
  assert.equal(corpo.answer, lungo);
});

test('risposta dell\'orchestratore: il rapporto della chiusura viaggia con lei; quella del worker non lo porta mai', async () => {
  const rap = { v: 3, role: 'orchestrator', closing: true, turns: 3 };
  assert.deepEqual(canale.corpoChiusura('answer', { passphrase: 'p', id: 'c1', answer: 'niente', report: rap }),
    { passphrase: 'p', op: 'answer', id: 'c1', answer: 'niente', report: rap });
  assert.deepEqual(canale.corpoChiusura('answer', { ticket: 't', answer: 'x', report: rap }), { ticket: 't', op: 'answer', answer: 'x' });
  assert.equal('report' in canale.corpoChiusura('question', { passphrase: 'p', report: rap }), false);
  const corpi = [];
  const ok = async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true }); };
  const r = await canale.rispostaChiusura({ passphrase: 'p', id: 'c1' }, 'niente', { fetchImpl: ok, ...piano }, rap);
  assert.equal(r.esito, 'ok');
  assert.equal(r.avviso, undefined);
  assert.deepEqual(corpi.map((c) => c.report), [rap]);
});

test('risposta dell\'orchestratore: un rapporto che il server non prende si toglie, la risposta riparte e lo si dice', async () => {
  const rap = { v: 3, role: 'orchestrator', closing: true, turns: 3 };
  for (const [status, rifiuto, dice] of [
    [413, { ok: false, reason: 'report_too_big', bytes: 70000, max: 65536 }, /report_too_big \(70000 byte, massimo 65536\)/],
    [400, { ok: false, reason: 'report_malformed', detail: 'il rapporto deve essere un oggetto JSON' }, /report_malformed: il rapporto deve essere/],
  ]) {
    const corpi = [];
    const fetchImpl = async (u, init) => { const c = JSON.parse(init.body); corpi.push(c); return c.report ? reply(status, rifiuto) : reply(200, { ok: true }); };
    const r = await canale.rispostaChiusura({ passphrase: 'p', id: 'c1' }, 'niente', { fetchImpl, ...piano }, rap);
    assert.equal(r.esito, 'ok', rifiuto.reason);
    assert.match(r.avviso, dice);
    assert.match(r.avviso, /SENZA rapporto/);
    assert.deepEqual(corpi.map((c) => 'report' in c), [true, false]);
    assert.ok(corpi.every((c) => c.answer === 'niente'));
  }
  // Un rifiuto della risposta stessa resta quello: niente ritentata.
  const corpi = [];
  const troppo = async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(413, { ok: false, reason: 'answer_too_big', bytes: 40000, max: 32768 }); };
  const r = await canale.rispostaChiusura({ passphrase: 'p', id: 'c1' }, 'x', { fetchImpl: troppo, ...piano }, rap);
  assert.equal(r.esito, 'rifiutato');
  assert.equal(corpi.length, 1);
});

test('#1170.2 chiusura: un server che non conosce il listino riceve il rapporto senza, con la versione nelle note', async () => {
  const { listino, ...resto } = { v: 3, listino: '2026-12-27', role: 'orchestrator', closing: true, turns: 3, notes: ['una nota'] };
  const rap = { ...resto, listino };
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const c = JSON.parse(init.body);
    corpi.push(c);
    return 'listino' in c.report ? reply(400, { ok: false, reason: 'report_malformed', detail: 'campo listino sconosciuto' }) : reply(200, { ok: true });
  };
  const cred = { passphrase: 'p', id: 'c1' };
  for (const manda of [() => canale.rispostaChiusura(cred, 'niente', { fetchImpl, ...piano }, rap), () => canale.soloRapportoChiusura(cred, rap, { fetchImpl, ...piano })]) {
    corpi.length = 0;
    const r = await manda();
    assert.equal(r.esito, 'ok');
    assert.match(r.avviso, /listino.*la versione è nelle note/);
    assert.doesNotMatch(r.avviso, /SENZA rapporto/);
    assert.deepEqual(corpi.map((c) => c.report), [rap, { ...resto, notes: ['una nota', 'listino 2026-12-27'] }]);
  }
});

// ─── parsing dei sottocomandi ───────────────────────────────────────────────

test('argomenti: parola d\'ordine per l\'orchestratore, --biglietto per il worker, mai tutti e due', () => {
  const a = canale.argomentiChiusura;
  assert.deepEqual(a('domanda', ['p'], {}), { cred: { passphrase: 'p' } });
  assert.deepEqual(a('risposta', ['p', 'c1'], {}), { cred: { passphrase: 'p', id: 'c1' } });
  assert.deepEqual(a('domanda', [], { biglietto: 't' }), { cred: { ticket: 't' } });
  assert.deepEqual(a('risposta', [], { biglietto: 't' }), { cred: { ticket: 't' } });
  assert.ok(a('domanda', [], {}).errore, 'nessuna credenziale');
  assert.ok(a('risposta', ['p'], {}).errore, 'manca l\'id');
  assert.ok(a('domanda', ['p', 'avanzo'], {}).errore, 'una parola in più non si ignora');
  assert.ok(a('domanda', ['p'], { biglietto: 't' }).errore, 'due credenziali');
  assert.ok(a('risposta', [], { biglietto: 't', role: 'new-work' }).errore, 'un campo che qui non vale');
});

test('il comando stampato per rispondere: heredoc, id vero, parola d\'ordine MAI in chiaro', () => {
  const orch = canale.comandoRisposta('/s/routine-channel.mjs', { passphrase: 'segreto-vero' }, 'c1');
  assert.ok(!orch.includes('segreto-vero'));
  assert.match(orch, /^node "\/s\/routine-channel\.mjs" risposta "<parola-d-ordine>" c1 <<'FINE'\n.*\nFINE$/);
  const w = canale.comandoRisposta('/s/routine-channel.mjs', { ticket: 'tk' });
  assert.match(w, /risposta --biglietto tk <<'FINE'/);
});

// ─── il CLI vero contro un server finto ─────────────────────────────────────

function fintoServer(status, risposta) {
  const richieste = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      richieste.push({ url: req.url, body: body ? JSON.parse(body) : {} });
      res.statusCode = status;
      res.end(typeof risposta === 'string' ? risposta : JSON.stringify(risposta));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, richieste, port: srv.address().port })));
}

// spawn ASINCRONO: il server finto vive in questo processo.
const cli = (port, args, stdin = '', extra = {}) => lancia([CANALE, ...args], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, ...extra }, stdin);

function lancia(argv, extra = {}, stdin = '') {
  const env = { ...senzaSessione(), ...extra };
  return new Promise((risolvi) => {
    const p = spawn(process.execPath, argv, { env });
    let stdout = ''; let stderr = '';
    p.stdout.on('data', (c) => { stdout += c; });
    p.stderr.on('data', (c) => { stderr += c; });
    p.on('close', (status) => risolvi({ status, stdout, stderr }));
    p.stdin.end(stdin);
  });
}

test('CLI: server senza l\'endpoint (404 con una pagina) → exit 2 su domanda e su risposta', async () => {
  const { srv, port } = await fintoServer(404, '<html>Page not found</html>');
  try {
    const d = await cli(port, ['domanda', 'p']);
    assert.equal(d.status, 2, d.stderr);
    const r = await cli(port, ['risposta', '--biglietto', TK], 'niente\n');
    assert.equal(r.status, 2, r.stderr);
  } finally { srv.close(); }
});

test('CLI: domanda → exit 0, stampa la domanda e il comando esatto per rispondere', async () => {
  const { srv, richieste, port } = await fintoServer(200, { ok: true, id: 'c42', question: 'Cosa ti ha rallentato?' });
  try {
    const r = await cli(port, ['domanda', 'parola-segreta']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Cosa ti ha rallentato\?/);
    assert.match(r.stdout, /routine-channel\.mjs" risposta "<parola-d-ordine>" c42 <<'FINE'/);
    assert.ok(!r.stdout.includes('parola-segreta'));
    assert.equal(richieste[0].body.passphrase, 'parola-segreta');
    assert.equal(richieste[0].body.op, 'question');
    assert.match(richieste[0].body.requestId, /^[A-Za-z0-9_-]{8,128}$/);
  } finally { srv.close(); }
});

test('CLI: risposta da stdin col biglietto → arriva intera, apostrofi compresi', async () => {
  const { srv, richieste, port } = await fintoServer(200, { ok: true });
  try {
    const r = await cli(port, ['risposta', '--biglietto', TK], "L'ultimo passo m'ha confuso.\n");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(richieste[0].body, { ticket: TK, op: 'answer', answer: "L'ultimo passo m'ha confuso." });
  } finally { srv.close(); }
});

test('CLI: la risposta dell\'orchestratore allega da sola i suoi turni dopo l\'ultimo rapporto, e lo stampa', async () => {
  const { srv, richieste, port } = await fintoServer(200, { ok: true });
  const dir = cartellaTemporanea('filo-chiusura-cli-');
  try {
    const turno = (id, ts, cw, cr, tool) => JSON.stringify({ type: 'assistant', timestamp: ts, sessionId: 'orch', message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: 10 }, content: tool ? [tool] : [{ type: 'text', text: id }] } });
    const principale = join(dir, 'orch.jsonl');
    writeFileSync(principale, [
      turno('p1', '2026-10-07T09:00:00.000Z', 30000, 0),
      turno('p2', '2026-10-07T09:00:20.000Z', 0, 30000),
      turno('p3', '2026-10-07T09:00:40.000Z', 0, 30200, { type: 'tool_use', id: 'rs', name: 'Bash', input: { command: 'node "/t/scripts/routine-channel.mjs" risposta "<parola-d-ordine>" c1 <<\'FINE\'\nniente\nFINE' } }),
    ].join('\n') + '\n');
    const r = await cli(port, ['risposta', 'parola', 'c1'], 'niente\n', { FILO_TRANSCRIPT: principale });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /OK: risposta registrata\./);
    const rap = richieste[0].body.report;
    assert.equal(rap.closing, true);
    assert.equal(rap.role, 'orchestrator');
    assert.equal(rap.turns, 3);
    assert.equal(rap.listino, LISTINO);
    assert.match(r.stderr, /chiusura dell'orchestratore: \$\d+\.\d{4} \(3 turni/);
    // Col biglietto (il worker) il corpo resta quello di sempre: il suo rapporto è nel rilascio.
    const w = await cli(port, ['risposta', '--biglietto', TK], 'niente\n', { FILO_TRANSCRIPT: principale });
    assert.equal(w.status, 0, w.stderr);
    assert.equal('report' in richieste[1].body, false);
  } finally { srv.close(); togliCartella(dir); }
});

test('#1170.1 accensione fermata dal controllo iniziale: il comando che stampa manda costo e motivo, senza domanda', async () => {
  const { srv, richieste, port } = await fintoServer(200, { ok: true });
  const dir = cartellaTemporanea('filo-preflight-fermo-');
  try {
    const principale = join(dir, 'orch.jsonl');
    writeFileSync(principale, `${JSON.stringify({ type: 'assistant', timestamp: '2026-10-07T09:00:00.000Z', sessionId: 'orch', message: { id: 'p1', model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: 30000, cache_read_input_tokens: 0, output_tokens: 10 }, content: [{ type: 'text', text: 'x' }] } })}\n`);
    for (const [caso, configurazione, uscita, motivo] of [
      ['routine spente', { fields: { enabled: { booleanValue: false } } }, 2, /^fermata al controllo iniziale: spente: /],
      ['partenza guasta', null, 3, /^fermata al controllo iniziale: guasto \w+: /],
    ]) {
      const cfg = await fintoServer(configurazione ? 200 : 403, configurazione || 'no');
      const p = await lancia([resolve(ROOT, 'scripts', 'dispatch.mjs'), '--preflight'], {
        FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${cfg.port}/config`, FILO_ROUTINES_ENABLED: '', FILO_NO_BEAT: '1',
      });
      cfg.srv.close();
      assert.equal(p.status, uscita, `${caso}: ${p.stderr}`);
      const comando = /^node "([^"]+routine-channel\.mjs)" chiusura "<parola-d-ordine>" "([^"$`\\]+)"$/m.exec(p.stdout + p.stderr);
      assert.ok(comando, `${caso}: ${p.stdout}${p.stderr}`);
      richieste.length = 0;
      const r = await lancia([comando[1], 'chiusura', 'parola', comando[2]], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_TRANSCRIPT: principale });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /OK: rapporto di chiusura registrato/);
      assert.deepEqual(richieste.map((x) => x.body.op), ['report'], `${caso}: nessuna domanda`);
      const rap = richieste[0].body.report;
      assert.ok(rap.costUsd > 0, caso);
      assert.equal(rap.turns, 1);
      assert.equal(rap.listino, LISTINO);
      assert.match(rap.notes[0], motivo);
    }
  } finally { srv.close(); togliCartella(dir); }
});

test('CLI: answer_too_big → exit 4 coi numeri stampati', async () => {
  const { srv, port } = await fintoServer(413, { ok: false, reason: 'answer_too_big', bytes: 50001, max: 32768 });
  try {
    const r = await cli(port, ['risposta', 'p', 'c1'], 'x'.repeat(100));
    assert.equal(r.status, 4, r.stderr);
    assert.match(r.stderr, /50001/);
    assert.match(r.stderr, /32768/);
  } finally { srv.close(); }
});

test('CLI: risposta vuota → non manda niente', async () => {
  const { srv, richieste, port } = await fintoServer(200, { ok: true });
  try {
    const r = await cli(port, ['risposta', '--biglietto', TK], '  \n');
    assert.equal(r.status, 1);
    assert.equal(richieste.length, 0);
  } finally { srv.close(); }
});

// ─── lo strumento dell'owner ────────────────────────────────────────────────

test('owner: sottocomandi e --n', () => {
  const l = owner.leggiArgomenti;
  assert.deepEqual(l([]), { cmd: 'mostra' });
  assert.deepEqual(l(['imposta', 'worker', 'Cosa', 'manca?']), { cmd: 'imposta', slot: 'worker', testo: 'Cosa manca?' });
  assert.deepEqual(l(['imposta', 'fixer']), { cmd: 'imposta', slot: 'fixer', testo: '' });
  assert.deepEqual(l(['togli', 'orchestrator']), { cmd: 'togli', slot: 'orchestrator' });
  assert.deepEqual(l(['risposte']), { cmd: 'risposte' });
  assert.deepEqual(l(['risposte', '--n', '7']), { cmd: 'risposte', n: 7 });
  assert.deepEqual(l(['risposte', '--n=3']), { cmd: 'risposte', n: 3 });
  assert.ok(l(['risposte', '--n', 'zero']).errore);
  assert.ok(l(['risposte', '--dry-run']).errore);
  assert.ok(l(['togli']).errore);
  assert.ok(l(['inventato']).errore);
});

test('owner: risposte in un elenco solo dal più recente, con ruolo, #numero, durata e testi interi', () => {
  const lunga = 'r'.repeat(5000);
  const out = owner.formattaRisposte({
    orchestrator: [
      { id: 'a', slug: 'cloud-a', askedAtMs: 3000, question: 'D orch?', answered: true, answer: 'niente' },
      { id: 'b', slug: 'cloud-a', askedAtMs: 1000, question: 'D vecchia?', answered: false },
    ],
    workers: [
      { slug: 'cloud-b', role: 'new-work', num: '712', createdAtMs: 0, releasedAtMs: 38 * 60000, closing: { question: 'D w?', askedAtMs: 2000, answer: lunga } },
      { slug: 'cloud-b', role: 'verifier', num: '9', createdAtMs: 0, closing: null },
    ],
  }, { n: 10, quando: (ms) => `t${ms}` });
  const blocchi = out.split('\n\n');
  assert.equal(blocchi.length, 3, 'il worker senza domanda non compare');
  assert.match(blocchi[0], /^t3000 {2}orchestratore · cloud-a/);
  assert.match(blocchi[1], /^t2000 {2}new-work #712 · 38 min · cloud-b/);
  assert.ok(blocchi[1].includes(lunga), 'la risposta non si taglia');
  assert.match(blocchi[2], /R: \(nessuna risposta\)/);
});

test('owner: coi dati come li manda il server, un cancelletto solo e niente durata negativa', () => {
  const ora = Date.UTC(2026, 8, 25, 10, 0);
  const out = owner.formattaRisposte({
    orchestrator: [],
    workers: [
      { slug: 'r', role: 'verifier', num: '#477', createdAtMs: ora - 30 * 60000, releasedAtMs: ora,
        closing: { question: 'q', askedAtMs: ora - 60000, answer: 'niente' } },
      { slug: 'r', role: 'fixer', num: '#478.2', createdAtMs: ora - 10 * 60000, releasedAtMs: null,
        closing: { question: 'q', askedAtMs: ora, answer: 'niente' } },
    ],
  }, { quando: () => 'ORA' });
  assert.match(out, /verifier #477 · 30 min/);
  assert.match(out, /fixer #478\.2 · non rilasciato/);
  assert.doesNotMatch(out, /##/);
  assert.doesNotMatch(out, /-\d+ min/);
  assert.ok(out.indexOf('fixer') < out.indexOf('verifier'), 'dal più recente');
});

test('owner: oltre --n si dice quante ne restano fuori', () => {
  const orchestrator = [1, 2, 3].map((i) => ({ slug: 's', askedAtMs: i, question: 'D', answered: true, answer: 'x' }));
  const out = owner.formattaRisposte({ orchestrator, workers: [] }, { n: 2, quando: (ms) => `t${ms}` });
  assert.equal((out.match(/^t\d/gm) || []).length, 2);
  assert.match(out, /altre 1 più vecchie/);
});

test('owner: una risposta con OSC 52 esce senza ESC né BEL, e intera', () => {
  const ostile = 'prima\u001b]52;c;cm0gLXJmIH4=\u0007dopo\u009b2J‮accapo\nriga\ttab';
  const out = owner.formattaRisposte({
    orchestrator: [{ slug: 's\u001b[8m', askedAtMs: 1, question: 'D\u001b]0;titolo\u0007', answered: true, answer: ostile }],
    workers: [{ slug: 'w', role: 'fixer\u001b', num: '1', createdAtMs: 0, releasedAtMs: 60000, closing: { question: 'D', askedAtMs: 2, answer: ostile } }],
  }, { quando: (ms) => `t${ms}` });
  assert.doesNotMatch(out, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‮]/, 'nessun carattere di controllo arriva al terminale');
  assert.ok(out.includes('prima\\x1b]52;c;cm0gLXJmIH4=\\x07dopo\\x9b2J\\u202eaccapo'), 'il testo resta intero, coi caratteri resi visibili');
  assert.ok(out.includes('\ttab'), 'tab resta');
  const domande = owner.formattaDomande({ slots: { worker: { text: 'x\u001b]52;c;QQ==\u0007' } }, default: 'd\u0007' });
  assert.doesNotMatch(domande, /[\u001b\u0007]/);
});

test('owner: un rifiuto bad_slot si legge, col messaggio e l\'elenco del server', () => {
  const daErrore = owner.messaggioErrore(400, { error: { status: 'INVALID_ARGUMENT', message: 'bad_slot: resolver', details: { allowed: ['orchestrator', 'worker', 'new-work'] } } });
  assert.match(daErrore, /bad_slot: resolver/);
  assert.match(daErrore, /orchestrator, worker, new-work/);
  const daRisultato = owner.messaggioErrore(200, { result: { ok: false, reason: 'bad_slot', slots: ['orchestrator', 'fixer'] } });
  assert.match(daRisultato, /bad_slot/);
  assert.match(daRisultato, /orchestrator, fixer/);
  assert.match(owner.messaggioErrore(404, {}), /routineClosingAdmin non esiste/);
  assert.doesNotMatch(owner.messaggioErrore(400, { error: { message: 'x\u001b]52;c;QQ==\u0007' } }), /[\u001b\u0007]/);
});

test('owner: l\'aiuto elenca gli slot veri', () => {
  const e = owner.leggiArgomenti(['inventato']).errore;
  assert.match(e, /tutti, orchestrator, worker, new-work, fixer, verifier, secaudit, compito, risposta, smistamento, manutentore, compito:<ricorrente>/m);
  assert.doesNotMatch(e, /resolver/);
});

test('owner: mostra gli slot e il ripiego', () => {
  const out = owner.formattaDomande({ slots: { worker: { text: 'Dw', setAtMs: 1 } }, default: 'Il ripiego' });
  assert.match(out, /worker\n {2}Dw/);
  assert.match(out, /Il ripiego/);
});

// ─── testi di ruolo ─────────────────────────────────────────────────────────

test('i testi di ruolo chiedono la domanda, e il comando viene riscritto col percorso degli strumenti', () => {
  const base = resolve('/strumenti').split('\\').join('/');
  const orch = absolutizeRecipe(readFileSync(resolve(ROOT, 'routines', 'roles', 'orchestrator.md'), 'utf8'), '/strumenti', '/progetto');
  assert.ok(orch.includes(`node "${base}/scripts/routine-channel.mjs" domanda`), 'orchestratore: domanda');
  const ruoli = resolve(ROOT, 'routines', 'roles');
  const testo = (f) => absolutizeRecipe(espandiInclusioni(readFileSync(resolve(ruoli, f), 'utf8'), ruoli), '/strumenti', '/progetto');
  // halt non riceve il contratto, ma la domanda sì (#1205): è proprio la sessione andata storta.
  for (const [chi, f] of [['worker', '_contratto-worker.md'], ['halt', 'halt.md']]) {
    const t = testo(f);
    const domanda = t.indexOf(`node "${base}/scripts/routine-channel.mjs" domanda --biglietto <biglietto>`);
    assert.ok(domanda > -1, `${chi}: domanda`);
    // Prima del rilascio: col biglietto già morto la domanda non si può più chiedere.
    assert.ok(domanda < t.lastIndexOf('release <biglietto> --role'), `${chi}: la domanda viene prima del rilascio`);
  }
});

// ─── la domanda del manutentore al rilascio (#1961.2) ───────────────────────

test('il rilascio del worker chiede la domanda del manutentore e la stampa col comando per rispondere; senza richiesta non c’è', async () => {
  const corpi = [];
  const opts = (extra) => Object.assign({
    sleep: async () => {}, misureCrediti: () => ({}),
    fetchImpl: async (url, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true, domanda: 'Cosa ti ha rallentato?' }); },
  }, extra);
  const r = await canale.release(TK, '', opts({ domandaAlRilascio: true }));
  assert.equal(corpi[0].domandaAlRilascio, true);
  const t = canale.testoDomandaAlRilascio(r.body, '/strumenti/scripts/routine-channel.mjs', TK);
  assert.match(t, /Cosa ti ha rallentato\?/);
  assert.ok(t.includes(`node "/strumenti/scripts/routine-channel.mjs" risposta --biglietto ${TK} <<'FINE'`), t);
  await canale.release(TK, '', opts({}));
  assert.equal(corpi[1].domandaAlRilascio, undefined, 'l’orchestratore che rilascia per un morto non la chiede');
  assert.equal(canale.testoDomandaAlRilascio({ ok: true }, '/x', TK), '');
  assert.equal(canale.testoDomandaAlRilascio({ ok: true, domanda: '   ' }, '/x', TK), '');
});
