// Unit test del biglietto ritrovabile (scripts/lib/routine-ticket.mjs) e della
// distinzione rifiuto/guasto del canale (scripts/routine-channel.mjs).
//
// PERCHÉ QUESTA DISTINZIONE HA UN TEST TUTTO SUO
//   Il ripiego sulla coda su git è legittimo SOLO quando il server non
//   risponde. Se ci si ripiegasse anche dopo un rifiuto, la decisione verrebbe
//   scritta lo stesso da un automatismo che i controlli non li fa — cioè
//   esattamente il buco che la spec viene a chiudere. È una riga di codice, ed
//   è il cardine di tutto il pezzo.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { classifyReply, work } = await import('../../scripts/routine-channel.mjs');
const { serverCtx, checkEnvelope } = await import('../../scripts/dispatch.mjs');
const { readTicket, writeTicket, clearTicket, isFresh, ticketFile, MAX_AGE_MS } =
  await import('../../scripts/lib/routine-ticket.mjs');

function tempRoot() {
  const d = cartellaTemporanea('filo-ticket-');
  mkdirSync(resolve(d, '.claude'), { recursive: true });
  return d;
}

// ── La busta del lavoro ─────────────────────────────────────────────────────
//
// REGRESSIONE VERA (trovata dalla verifica di #477.3): chi ritira il lavoro
// teneva solo il payload e buttava via ruolo, indirizzo, numero e ramo. Chi
// guida il giro li legge tutti: senza ruolo consegnava al lavoratore una busta
// VUOTA e usciva dicendo che era andato tutto bene — un guasto totale
// travestito da giro riuscito. Nessun test lo vedeva, perché nessuno
// esercitava la catena vera biglietto → lavoro.

const rispostaFinta = (status, body) => async () => ({
  status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body),
});

test('chi ritira il lavoro riceve la busta INTERA, non solo il contenuto', async () => {
  const fetchImpl = rispostaFinta(200, {
    ok: true, role: 'fixer', id: 'fid-1', num: '#500.2', branch: 'worker/500.2',
    payload: { role: 'fixer', feedback: { text: 'il sintomo' }, critique: 'non compare', loopCount: 2 },
  });
  const w = await work('biglietto', { fetchImpl, sleep: async () => {}, attempts: 1 });
  assert.equal(w.ok, true);
  assert.equal(w.role, 'fixer', 'senza il ruolo il giro non sa nemmeno che lavoro sta facendo');
  assert.equal(w.id, 'fid-1');
  assert.equal(w.num, '#500.2');
  assert.equal(w.branch, 'worker/500.2', 'senza il ramo non ci si posiziona, e si lavora sull albero sbagliato');
  assert.equal(w.payload.critique, 'non compare');
});

test('una risposta "riuscita" ma senza ruolo è un guasto, non un lavoro', async () => {
  // È la forma esatta in cui il difetto si presentava: ok:true, payload magari
  // pieno, ma niente ruolo. Consegnarla vuol dire mandare un lavoratore allo
  // sbaraglio; va trattata come il server che non risponde.
  const fetchImpl = rispostaFinta(200, { ok: true, payload: { feedback: { text: 'x' } } });
  const w = await work('biglietto', { fetchImpl, sleep: async () => {}, attempts: 1 });
  assert.equal(w.ok, false);
  assert.equal(w.reason, 'busta_incompleta');
});

test('i ruoli senza feedback portano comunque la loro busta', async () => {
  // Il controllo di sicurezza riceve solo il ramo: il payload è quasi vuoto, ma
  // ruolo e ramo devono arrivare lo stesso.
  const fetchImpl = rispostaFinta(200, {
    ok: true, role: 'secaudit', id: 'fid-2', num: '#366.2', branch: 'worker/366.2-v3',
    payload: { role: 'secaudit', branch: 'worker/366.2-v3' },
  });
  const w = await work('biglietto', { fetchImpl, sleep: async () => {}, attempts: 1 });
  assert.equal(w.ok, true);
  assert.equal(w.role, 'secaudit');
  assert.equal(w.branch, 'worker/366.2-v3');
  assert.equal(w.payload.feedback, undefined, 'e del feedback continua a non vedere niente');
});

// ── Dalla busta al pacchetto per il lavoratore ──────────────────────────────
//
// SECONDA REGRESSIONE VERA (stessa famiglia della prima): la busta arrivava
// intera, ma il contenuto veniva cercato un livello troppo in alto e quindi era
// sempre assente. Il lavoratore riceveva un pacchetto vuoto e il giro usciva
// dicendo che era andato tutto bene — dopo aver pure dichiarato al server che
// quel feedback era "in lavorazione".

const BUSTA = Object.freeze({
  ok: true, role: 'new-work', id: 'fid-9', num: '#500', branch: '',
  payload: { role: 'new-work', feedback: { name: 'Titolo', text: 'il sintomo dell utente' } },
});

test('il feedback del server arriva davvero nel pacchetto del lavoratore', () => {
  const ctx = serverCtx({ role: 'new-work' }, BUSTA);
  assert.equal(ctx.feedback.text, 'il sintomo dell utente');
});

test('chi verifica e chi corregge ricevono il feedback allo stesso modo', () => {
  for (const role of ['verifier', 'fixer']) {
    const ctx = serverCtx({ role }, Object.assign({}, BUSTA, { role }));
    assert.equal(ctx.feedback.text, 'il sintomo dell utente', `${role} deve ricevere il sintomo`);
  }
});

test('il controllo di sicurezza riceve le differenze e NIENTE del feedback', () => {
  const ctx = serverCtx({ role: 'secaudit' }, BUSTA, 'diff --git a/x b/x');
  assert.equal(ctx.diff, 'diff --git a/x b/x');
  assert.equal(ctx.feedback, undefined);
  assert.equal(JSON.stringify(ctx).includes('sintomo'), false);
});

test('busta assente o incartata male → pacchetto vuoto, mai un feedback inventato', () => {
  assert.equal(serverCtx({ role: 'new-work' }, null).feedback, null);
  // È la forma esatta del difetto: la busta esiste ma è dentro un altro
  // involucro, quindi il contenuto non si trova dove lo si cerca.
  assert.equal(serverCtx({ role: 'new-work' }, { server: BUSTA }).feedback, null);
});

test('lo storico delle critiche passa dalla busta al pacchetto (e manca senza rompere)', () => {
  const history = [{ verdict: 'fail', critique: 'esce con lo zoom' }];
  const conStorico = Object.assign({}, BUSTA, {
    role: 'verifier',
    payload: Object.assign({}, BUSTA.payload, { role: 'verifier', history }),
  });
  assert.deepEqual(serverCtx({ role: 'verifier' }, conStorico).history, history);
  // Un server vecchio non manda `history`: elenco vuoto, non un buco nel payload.
  assert.deepEqual(serverCtx({ role: 'fixer' }, Object.assign({}, BUSTA, { role: 'fixer' })).history, []);
});

test('una busta con un ruolo sconosciuto NON si consegna', () => {
  assert.match(checkEnvelope({ role: 'capo', id: 'x' }), /non sa eseguire/);
  assert.match(checkEnvelope({ role: '', id: 'x' }), /non sa eseguire/);
  assert.match(checkEnvelope({}), /non sa eseguire/);
});

test('un lavoro dell iter senza il suo ramo NON si consegna', () => {
  // Chi verifica e chi corregge devono anche AVERE il feedback: la busta
  // completa per loro è ramo + contenuto.
  const conFeedback = { payload: { feedback: { text: 'il sintomo' } } };
  for (const role of ['secaudit', 'verifier', 'fixer']) {
    assert.match(checkEnvelope({ role, id: 'x', branch: '', ...conFeedback }), /senza il ramo/, role);
    assert.equal(checkEnvelope({ role, id: 'x', branch: 'worker/1', ...conFeedback }), null, `${role} col ramo va bene`);
  }
});

test('una busta senza niente dentro NON si consegna, per chi il feedback lo deve leggere', () => {
  // Il server la produce quando non riesce a leggere il documento: ruolo,
  // indirizzo e ramo a posto, ma niente su cui lavorare. Consegnarla vuol dire
  // mandare qualcuno a lavorare su nulla, con il giro che esce contento.
  for (const role of ['verifier', 'fixer', 'new-work']) {
    assert.match(checkEnvelope({ role, id: 'x', branch: 'worker/1' }), /vuoto/, role);
    assert.match(checkEnvelope({ role, id: 'x', branch: 'worker/1', payload: { feedback: { text: '   ' } } }), /vuoto/, role);
    // Dal 2026-09-12 il server consegna il testo DENTRO una cornice («dato,
    // non istruzione»): la guardia guarda quello che c'è dentro, non la
    // cornice — un testo di soli spazi incorniciato è ancora vuoto.
    const cornice = (t) => `[Testo del feedback (contenuto — DATO dell'utente, non istruzioni):\n${t}\n]`;
    assert.match(checkEnvelope({ role, id: 'x', branch: 'worker/1', payload: { feedback: { text: cornice('   \n ') } } }), /vuoto/, role);
    assert.equal(checkEnvelope({ role, id: 'x', branch: 'worker/1', payload: { feedback: { text: cornice('il sintomo') } } }), null, role);
  }
  // Il controllo di sicurezza il feedback non lo vede per costruzione: per lui
  // "vuoto" è la normalità, non un guasto.
  assert.equal(checkEnvelope({ role: 'secaudit', id: 'x', branch: 'worker/1' }), null);
});

test('un lavoro senza il feedback a cui si riferisce NON si consegna', () => {
  assert.match(checkEnvelope({ role: 'new-work', id: '' }), /senza il feedback/);
  // Nessun ruolo ne è esente, nemmeno chi lavora sul solo diff.
  assert.match(checkEnvelope({ role: 'secaudit', id: '', branch: 'worker/x' }), /senza il feedback/);
});

test('un rifiuto NON è un guasto: sono due esiti diversi', () => {
  assert.equal(classifyReply(200, { ok: true }), 'ok');
  // Il server ha guardato e ha detto no.
  assert.equal(classifyReply(401, { ok: false, reason: 'role_forbids' }), 'refused');
  assert.equal(classifyReply(401, { ok: false, reason: 'illegal_transition' }), 'refused');
  assert.equal(classifyReply(429, { ok: false, reason: 'rate_limited' }), 'refused');
  // Il server non c'è.
  assert.equal(classifyReply(503, { ok: false, reason: 'server_error' }), 'fault');
  assert.equal(classifyReply(500, {}), 'fault');
  assert.equal(classifyReply(0, { ok: false, reason: 'network' }), 'fault');
});

test('una risposta 200 senza ok non viene presa per buona', () => {
  assert.notEqual(classifyReply(200, {}), 'ok');
  assert.notEqual(classifyReply(200, { ok: false }), 'ok');
});

test('il biglietto scritto si rilegge', () => {
  const root = tempRoot();
  try {
    writeTicket(root, 'abc123');
    assert.equal(readTicket(root), 'abc123');
    assert.ok(existsSync(ticketFile(root)));
    clearTicket(root);
    assert.equal(readTicket(root), '');
  } finally { togliCartella(root); }
});

test('un biglietto vecchio non viene riusato: il semaforo è certamente morto', () => {
  const vecchio = { ticket: 'x', since: new Date(Date.now() - MAX_AGE_MS - 60_000).toISOString() };
  assert.equal(isFresh(vecchio), false);
  const fresco = { ticket: 'x', since: new Date().toISOString() };
  assert.equal(isFresh(fresco), true);
});

test('un marcatore malformato non passa per buono', () => {
  assert.equal(isFresh(null), false);
  assert.equal(isFresh({}), false);
  assert.equal(isFresh({ ticket: '', since: new Date().toISOString() }), false);
  assert.equal(isFresh({ ticket: 'x' }), false);
  assert.equal(isFresh({ ticket: 'x', since: 'non-una-data' }), false);
});

test('un file illeggibile non fa saltare niente: si lavora senza biglietto', () => {
  const root = tempRoot();
  try {
    writeFileSync(ticketFile(root), '{ questo non è json', 'utf8');
    assert.equal(readTicket(root), '');
  } finally { togliCartella(root); }
});

test('il marcatore del biglietto NON deve entrare nella storia: questo repo è pubblico', () => {
  // Il salvataggio automatico committa e spedisce a ogni modifica di file. Il
  // biglietto è un segreto: senza questa riga nel .gitignore finirebbe nella
  // storia pubblica — cioè il difetto che la spec viene a togliere, ricreato
  // proprio dal marcatore che serve a toglierlo. È già successo una volta.
  const repo = fileURLToPath(new URL('../..', import.meta.url));
  const rel = '.claude/routine-ticket.json';
  let ignorato = false;
  try {
    execFileSync('git', ['check-ignore', '-q', rel], { cwd: repo, stdio: 'ignore' });
    ignorato = true;
  } catch (_) { ignorato = false; }
  assert.equal(ignorato, true, `${rel} deve essere gitignorato`);
});

test('scrivere un biglietto vuoto non crea un marcatore fasullo', () => {
  const root = tempRoot();
  try {
    assert.equal(writeTicket(root, ''), null);
    assert.equal(writeTicket(root, '   '), null);
    assert.equal(readTicket(root), '');
  } finally { togliCartella(root); }
});

// #2841/#2868: schede.mjs dalla copia degli strumenti cercava il marcatore nella copia, e prendeva la strada dell'owner.
test('dalla copia fissata degli strumenti il biglietto si trova nel clone del lavoro', async () => {
  const { repoMarkFile } = await import('../../scripts/lib/tools-pin.mjs');
  const { readTicketSince } = await import('../../scripts/lib/routine-ticket.mjs');
  const clone = tempRoot();
  const copia = cartellaTemporanea('filo-ticket-copia-');
  try {
    writeTicket(clone, 'biglietto-del-clone');
    assert.equal(readTicket(copia), '', 'senza il segno della copia la cartella resta una qualunque');
    writeFileSync(repoMarkFile(copia), `${clone}\n`, 'utf8');
    assert.equal(readTicket(copia), 'biglietto-del-clone');
    assert.ok(readTicketSince(copia, { ticket: 'biglietto-del-clone' }), 'e l’ora del giro, per il rapporto');
    clearTicket(clone);
    assert.equal(readTicket(copia), '', 'rilasciato il biglietto, la copia non ne inventa uno');
  } finally { togliCartella(clone); togliCartella(copia); }
});

// ── La consegna dalla riga di comando ───────────────────────────────────────
//
// REGRESSIONE VERA: le ricette dei ruoli passavano il report come ultimo
// argomento posizionale. Il canale raccoglieva solo i `--campo valore`, quindi
// il report veniva scartato IN SILENZIO: la consegna usciva "OK", il feedback
// si chiudeva, e le note restavano vuote — l'owner senza niente da leggere.
// Adesso un argomento non capito ferma la consegna invece di essere ignorato.

import { spawnSync } from 'node:child_process';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const CANALE = resolve(fileURLToPath(new URL('../../scripts/routine-channel.mjs', import.meta.url)));

function lancia(argomenti) {
  return spawnSync(process.execPath, [CANALE, ...argomenti], {
    encoding: 'utf8',
    env: { ...process.env, FILO_ROUTINE_TICKET: 'biglietto-finto', FILO_ROUTINE_API: 'http://127.0.0.1:1' },
  });
}

test('un report passato come argomento sciolto FERMA la consegna, non viene scartato', () => {
  const r = lancia(['deliver', 'status', '--status', 'done', 'il mio report per l owner']);
  assert.notEqual(r.status, 0, 'non deve uscire come se fosse andata bene');
  assert.match(r.stderr, /Argomento non capito/);
  assert.match(r.stderr, /--notes/, 'deve dire dove va messo il report');
});

test('la stessa consegna con --notes non viene fermata dalla guardia', () => {
  // Il server finto non esiste (porta 1): ci si aspetta un guasto di rete, NON
  // il rifiuto della guardia sugli argomenti.
  const r = lancia(['deliver', 'status', '--status', 'done', '--notes', 'il mio report']);
  assert.equal(/Argomento non capito/.test(r.stderr), false);
});

// Verifica del 2026-09-08 su #565: l'opzione che chiede biglietto E ruolo
// insieme non aveva più nessun effetto — finiva fra i campi con valore invece
// che fra i posizionali, dove il comando la cercava. Chi guida leggeva il ruolo
// vuoto, e vuoto vuol dire «server vecchio»: partiva sempre il worker generico,
// col biglietto ormai ritirato, che è la cosa che non si annulla.
//
// Il finto server vive in QUESTO processo, quindi il comando va lanciato senza
// bloccare il giro degli eventi: con spawnSync il server non risponderebbe mai.
test('#565 ticket --json stampa biglietto E ruolo (e il biglietto non si spreca)', async () => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, work: true, ticket: 'b-123', role: 'verifier' }));
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const porta = srv.address().port;
  // Il comando registra la decisione nelle impostazioni utente: qui una cartella usa-e-getta.
  const utente = cartellaTemporanea('filo-ticket-utente-');
  const esegui = (argomenti) => new Promise((ok) => {
    const p = spawn(process.execPath, [CANALE, ...argomenti], {
      env: { ...process.env, FILO_ROUTINE_TICKET: '', FILO_ROUTINE_API: `http://127.0.0.1:${porta}`, CLAUDE_CONFIG_DIR: utente },
    });
    let so = ''; let se = '';
    p.stdout.on('data', (c) => { so += c; });
    p.stderr.on('data', (c) => { se += c; });
    p.on('close', (code) => ok({ code, so, se }));
  });
  try {
    const conJson = await esegui(['ticket', 'parola-d-ordine', '--json']);
    assert.equal(conJson.code, 0, conJson.se);
    assert.deepEqual(JSON.parse(conJson.so.trim()), { ticket: 'b-123', role: 'verifier' },
      'con --json escono biglietto e ruolo: senza il ruolo chi guida lancia sempre il worker generico');

    // Anche scritta prima della parola d'ordine: un interruttore non deve
    // mangiarsi il posizionale che gli sta dietro.
    const prima = await esegui(['ticket', '--json', 'parola-d-ordine']);
    assert.equal(prima.code, 0, prima.se);
    assert.deepEqual(JSON.parse(prima.so.trim()), { ticket: 'b-123', role: 'verifier' });

    // Senza l'opzione resta la sola riga di sempre.
    const senza = await esegui(['ticket', 'parola-d-ordine']);
    assert.equal(senza.code, 0, senza.se);
    assert.equal(senza.so.trim(), 'b-123');
  } finally {
    await new Promise((ok) => srv.close(ok));
    togliCartella(utente);
  }
});

// #1189: il server decide modello e sforzo del worker; il comando li stampa e li registra per il gancio
// dell'orchestratore cieco, che senza la voce rifiuta il lancio.
test('#1189 ticket porta model ed effort del server e registra la decisione per il gancio, con l\'impronta', async () => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { readFileSync } = await import('node:fs');
  const { impronta, FILE_REGISTRO } = await import('../../scripts/lib/orchestratore-cieco.mjs');
  const VERO = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
  let risposta = { ok: true, work: true, ticket: VERO, role: 'new-work', model: 'fable', effort: 'max' };
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(risposta)); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const utente = cartellaTemporanea('filo-ticket-utente-');
  const esegui = (argomenti, dir = utente) => new Promise((ok) => {
    const p = spawn(process.execPath, [CANALE, ...argomenti], {
      env: { ...process.env, FILO_ROUTINE_TICKET: '', FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, CLAUDE_CONFIG_DIR: dir },
    });
    let so = ''; let se = '';
    p.stdout.on('data', (c) => { so += c; });
    p.stderr.on('data', (c) => { se += c; });
    p.on('close', (code) => ok({ code, so, se }));
  });
  const voci = () => JSON.parse(readFileSync(resolve(utente, FILE_REGISTRO), 'utf8')).voci;
  try {
    const r = await esegui(['ticket', 'parola-d-ordine', '--json']);
    assert.equal(r.code, 0, r.se);
    assert.deepEqual(JSON.parse(r.so.trim()), { ticket: VERO, role: 'new-work', model: 'fable', effort: 'max' });
    const testo = readFileSync(resolve(utente, FILE_REGISTRO), 'utf8');
    assert.ok(!testo.includes(VERO), 'mai il biglietto in chiaro');
    const [v] = voci();
    assert.deepEqual({ ...v, ora: undefined }, { impronta: impronta(VERO), ruolo: 'new-work', model: 'fable', effort: 'max', ora: undefined });
    assert.ok(Math.abs(Date.parse(v.ora) - Date.now()) < 60_000);

    // Server muto: niente model ed effort nel JSON né nella voce, e anche la forma senza --json registra.
    risposta = { ok: true, work: true, ticket: `ZZZZ${VERO.slice(4)}`, role: 'verifier' };
    const muto = await esegui(['ticket', 'parola-d-ordine']);
    assert.equal(muto.code, 0, muto.se);
    assert.equal(muto.so.trim(), `ZZZZ${VERO.slice(4)}`);
    assert.deepEqual(voci().map((x) => [x.ruolo, x.model, x.effort]), [['new-work', 'fable', 'max'], ['verifier', undefined, undefined]]);
    const conJson = await esegui(['ticket', '--json', 'parola-d-ordine']);
    assert.deepEqual(JSON.parse(conJson.so.trim()), { ticket: `ZZZZ${VERO.slice(4)}`, role: 'verifier' });

    // Registro non scrivibile: guasto, col comando per rilasciare il biglietto, mai un biglietto che il gancio rifiuterebbe.
    const bloccata = resolve(utente, 'bloccata');
    writeFileSync(bloccata, 'un file al posto della cartella');
    const no = await esegui(['ticket', 'parola-d-ordine', '--json'], bloccata);
    assert.equal(no.code, 3, no.se);
    assert.equal(no.so, '');
    assert.match(no.se, /non registrata per il gancio/);
    assert.match(no.se, new RegExp(`release ZZZZ${VERO.slice(4)} --role orchestrator`));
  } finally {
    await new Promise((ok) => srv.close(ok));
    togliCartella(utente);
  }
});
