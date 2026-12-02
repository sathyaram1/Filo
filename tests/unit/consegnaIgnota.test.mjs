// Una consegna dall'esito ignoto o fermata da GitHub (#2806.1, #2808, #2809): lo strumento la richiede uguale con la
// stessa impronta, il server ridà la risposta di una già registrata, e quello che resta si dice con un'istruzione sola.
// Il server: functions/test/routine-consegna-ripetibile.test.js di filo-security.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { fileRispostaCritica } from '../../scripts/lib/risposta-critica.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';
import {
  deliver, esitoDaAspettare, improntaConsegna, testoConsegnaSospesa, atteseDallAmbiente, ATTESE_CONSEGNA_MS,
} from '../../scripts/routine-channel.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GITHUB = { ok: false, reason: 'github_unreachable', detail: 'GitHub non ha risposto alla lettura dei commit fra la punta 02708a0c3bfb e 485ab9cbe07b (github_403: rate limit): il verdetto non è registrato, e il tuo commit non c\'entra' };

/** Un fetch finto che risponde con la coda data (l'ultima si ripete) e ricorda i corpi. */
function fetchFinto(risposte) {
  const corpi = [];
  const fetchImpl = async (_url, init) => {
    corpi.push(JSON.parse(init.body));
    const r = risposte[Math.min(corpi.length - 1, risposte.length - 1)];
    if (r instanceof Error) throw r;
    return { status: r.status, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
  };
  return { fetchImpl, corpi };
}
const pause = [];
const opts = (f) => ({ fetchImpl: f.fetchImpl, sleep: async (ms) => { pause.push(ms); }, atteseConsegna: [15000, 30000, 45000] });
const PAGINA = { status: 504, body: '<html><body>upstream request timeout</body></html>' };
const rifiutato = (codice) => Object.assign(new TypeError('fetch failed'), { cause: { code: codice } });

test('l\'impronta: la stessa consegna rifatta ha la stessa, ogni campo diverso ne dà un\'altra', () => {
  const d = { findings: [], critique: 'Provato.', sha: 'a'.repeat(40) };
  assert.equal(improntaConsegna('b1', 'verdict', d), improntaConsegna('b1', 'verdict', { ...d }));
  assert.match(improntaConsegna('b1', 'verdict', d), /^[0-9a-f]{32}$/);
  for (const [t, i, x] of [['b2', 'verdict', d], ['b1', 'fixed', d], ['b1', 'verdict', { ...d, critique: 'Provato!' }], ['b1', 'verdict', { ...d, sha: 'b'.repeat(40) }]]) {
    assert.notEqual(improntaConsegna(t, i, x), improntaConsegna('b1', 'verdict', d));
  }
});

test('cosa si aspetta: GitHub giù e risposta illeggibile sì; un rifiuto, un collegamento mai partito o un guasto dichiarato no', () => {
  const casi = [
    [503, GITHUB, 'github'], [503, { ok: false, reason: 'github_502' }, 'github'],
    [504, { ok: false, reason: 'malformed_response' }, 'ignoto'], [200, { ok: false, reason: 'malformed_response' }, 'ignoto'],
    [503, { ok: false, reason: 'server_error' }, 'ignoto'], [503, { ok: false, reason: 'consegna_in_corso' }, 'ignoto'],
    [0, { ok: false, reason: 'network', code: 'ECONNRESET' }, 'ignoto'], [0, { ok: false, reason: 'network' }, 'ignoto'],
    [502, {}, 'ignoto'],
    [0, { ok: false, reason: 'network', code: 'ECONNREFUSED' }, ''], [0, { ok: false, reason: 'network', code: 'ENOTFOUND' }, ''],
    [503, { ok: false, reason: 'state_unreadable' }, ''], [401, { ok: false, reason: 'illegal_transition' }, ''],
    [409, { ok: false, reason: 'commit_assente' }, ''], [200, { ok: true }, ''],
  ];
  for (const [s, b, atteso] of casi) assert.equal(esitoDaAspettare(s, b), atteso, `${s} ${JSON.stringify(b)}`);
});

test('#2809: risposta illeggibile e poi la stessa consegna già registrata → riuscita, con la risposta di allora', async () => {
  pause.length = 0;
  const f = fetchFinto([PAGINA, PAGINA, PAGINA, { status: 200, body: { ok: true, reply: { outcome: 'pass', derived: [] }, ripetuta: true } }]);
  const r = await deliver('biglietto', 'verdict', { findings: [], critique: 'Provato.', sha: 'c'.repeat(40) }, opts(f));
  assert.equal(r.outcome, 'ok', JSON.stringify(r));
  assert.equal(r.ripetuta, true);
  assert.equal(r.reply.outcome, 'pass');
  assert.equal(r.esitoIgnoto, undefined);
  assert.equal(f.corpi.length, 4);
  assert.equal(new Set(f.corpi.map((c) => c.consegna)).size, 1, 'tutte le richieste portano la stessa impronta');
  assert.equal(f.corpi[0].consegna, improntaConsegna('biglietto', 'verdict', { findings: [], critique: 'Provato.', sha: 'c'.repeat(40) }));
  assert.deepEqual(pause.filter((ms) => ms >= 15000), [15000], 'si è aspettato prima di richiederla');
});

test('#2808: esito ignoto fino in fondo → non «NON registrata»: rilancia lo stesso comando identico', async () => {
  pause.length = 0;
  const f = fetchFinto([PAGINA]);
  const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.esitoIgnoto, r.attesaS], ['fault', true, 90]);
  assert.equal(f.corpi.length, 6, 'tre lampo di call() e tre richieste dopo le pause');
  assert.deepEqual(pause.filter((ms) => ms >= 15000), [15000, 30000, 45000]);
  const t = testoConsegnaSospesa(r);
  assert.match(t, /^ESITO IGNOTO: .*può essere già registrata/);
  assert.match(t, /Rilancia lo stesso comando identico una volta/);
  assert.doesNotMatch(t, /NON è (stata )?registrata|CANALE NON RAGGIUNGIBILE/);
});

test('#2806.1: GitHub che non risponde al server → lo strumento aspetta, poi UNA istruzione: il guasto github nel rilascio', async () => {
  pause.length = 0;
  const f = fetchFinto([{ status: 503, body: GITHUB }]);
  const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.guastoGithub, r.reason], ['fault', true, 'github_unreachable']);
  assert.equal(f.corpi.length, 6);
  const t = testoConsegnaSospesa(r);
  assert.match(t, /^GITHUB NON RISPONDE AL SERVER: github_unreachable: GitHub non ha risposto[^\n]*rate limit/);
  assert.match(t, /Ho riprovato da solo per 90 s\. La consegna NON è registrata, e il tuo commit non c'entra/);
  assert.match(t, /--guasto "guasto: github: github_unreachable: GitHub non ha risposto/);
  assert.doesNotMatch(t, /CANALE NON RAGGIUNGIBILE|non ritentare|Rilancia/i, 'due istruzioni opposte');
  assert.equal(t.split('\n').filter((riga) => /Fermati|Rilancia|dichiara/i.test(riga)).length, 1, 'una riga sola dice cosa fare');
  // Tornato GitHub durante l'attesa, la consegna passa senza che chi lavora rifaccia niente.
  pause.length = 0;
  const g = fetchFinto([{ status: 503, body: GITHUB }, { status: 503, body: GITHUB }, { status: 503, body: GITHUB }, { status: 503, body: GITHUB }, { status: 200, body: { ok: true, reply: { outcome: 'fix' } } }]);
  const dopo = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(g));
  assert.deepEqual([dopo.outcome, dopo.reply.outcome, dopo.guastoGithub], ['ok', 'fix', undefined]);
});

test('un rifiuto, il commit che GitHub non trova o un collegamento rifiutato non aspettano: l\'esito si sa', async () => {
  for (const risposta of [{ status: 409, body: { ok: false, reason: 'commit_assente', detail: 'GitHub non trova il commit' } }, { status: 401, body: { ok: false, reason: 'illegal_transition' } }, rifiutato('ECONNREFUSED')]) {
    pause.length = 0;
    const f = fetchFinto([risposta]);
    const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
    assert.equal(pause.some((ms) => ms >= 15000), false, JSON.stringify(r));
    assert.equal(testoConsegnaSospesa(r), '');
  }
});

test('le pause: un minuto e mezzo in tutto, accorciabili solo con FILO_ROUTINE_ATTESE_MS ben scritto', () => {
  assert.equal(ATTESE_CONSEGNA_MS.reduce((a, b) => a + b, 0), 90000, 'dentro i due minuti di una chiamata in primo piano');
  assert.deepEqual(atteseDallAmbiente('0,0,0'), [0, 0, 0]);
  assert.deepEqual(atteseDallAmbiente(''), ATTESE_CONSEGNA_MS);
  assert.deepEqual(atteseDallAmbiente('1,x'), ATTESE_CONSEGNA_MS);
  assert.deepEqual(atteseDallAmbiente('-1'), ATTESE_CONSEGNA_MS);
});

test('domanda chiedi col biglietto: un esito ignoto non si dice «la domanda non è partita»', async () => {
  const { esegui } = await import('../../scripts/domanda.mjs');
  const DOMANDA = {
    titolo: 'Archiviare il doppione?', priorita: 'importante', contesto: 'Due feedback uguali.',
    opzioni: [
      { testo: 'Archivia', pro: 'Un lavoro in meno.', contro: 'Si perde la nota.', azione: { tipo: 'archivia', feedbackId: 'f1' } },
      { testo: 'Riprendi', pro: 'La nota resta.', contro: 'Un giro in più.', azione: { tipo: 'riprendi', feedbackId: 'f1' } },
    ],
    consiglio: { opzione: 0, perche: 'è un doppione' },
  };
  for (const [r, atteso, mai] of [
    [{ outcome: 'fault', reason: 'malformed_response', esitoIgnoto: true, attesaS: 90 }, /ESITO IGNOTO/, /non è partita/],
    [{ outcome: 'fault', reason: 'github_unreachable', detail: 'GitHub non ha risposto', guastoGithub: true, attesaS: 90 }, /guasto: github/, /non è partita/],
    [{ outcome: 'fault', reason: 'network' }, /guasto del canale delle routine \(network\): la domanda non è partita/, /ESITO IGNOTO/],
  ]) {
    const err = [];
    const io = {
      consegna: async () => r, biglietto: async () => 'b', leggiFile: () => JSON.stringify(DOMANDA),
      scrivi: () => {}, errore: (s) => err.push(String(s)), stdin: async () => '',
    };
    assert.equal(await esegui(['chiedi', 'd.json'], io), 3);
    assert.match(err.join('\n'), atteso);
    assert.doesNotMatch(err.join('\n'), mai);
  }
});

// ── Il comando vero: dispatch --record-verifier contro un server finto ─────────

/** Server finto: `risposta(n, corpo)` decide la risposta alla n-esima consegna. */
function fintoServer(risposta) {
  const consegne = [];
  const srv = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      if (!req.url.includes('routineDeliver')) { res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true}'); return; }
      const corpo = b ? JSON.parse(b) : {};
      consegne.push(corpo);
      const r = risposta(consegne.length, corpo);
      res.statusCode = r.status;
      res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, consegne, port: srv.address().port })));
}

function casaSulRamo() {
  const casa = cartellaTemporanea('filo-consegna-ignota-');
  const git = (...a) => execFileSync('git', a, { cwd: casa });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  writeFileSync(resolve(casa, 'segnaposto.txt'), 'x', 'utf8');
  writeFileSync(resolve(casa, '.gitignore'), 'stato/\n.claude/\n', 'utf8');
  git('add', '-A');
  git('commit', '-qm', 'init');
  git('checkout', '-q', '-b', 'worker/2810');
  mkdirSync(resolve(casa, 'stato'), { recursive: true });
  writeFileSync(resolve(casa, 'stato', 'fid-2810.json'), JSON.stringify({ id: 'fid-2810', branch: 'worker/2810', verifierVerdict: null }), 'utf8');
  return casa;
}

const ENV = (casa, port) => ({
  FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
  FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1',
  FILO_ROUTINE_ATTESE_MS: '0,0,0',
});
const CRITICA = 'Provato: aperta la pagina, salvato col titolo vuoto, trascinato in un\'altra finestra. Regge.';
const critica = (casa, port) => new Promise((ok) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-verifier', 'fid-2810', CRITICA], { env: { ...process.env, ...ENV(casa, port) } },
    (err, so, se) => ok({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
});

test('#2809 col comando vero: la critica registrata ma con la risposta persa esce ESITO IGNOTO; rilanciata identica riceve la risposta e la scrive', async () => {
  const casa = casaSulRamo();
  let registrata = '';
  // Il server registra la prima e risponde con una pagina; poi, finché il gateway non torna, ancora pagine.
  const { srv, consegne, port } = await fintoServer((n, corpo) => {
    if (n === 1) { registrata = corpo.consegna; return PAGINA; }
    if (n <= 6) return PAGINA;
    return corpo.consegna === registrata
      ? { status: 200, body: { ok: true, reply: { outcome: 'pass', derived: [] }, ripetuta: true } }
      : { status: 401, body: { ok: false, reason: 'illegal_transition', detail: 'la verifica è già superata e il lavoro aspetta il controllo di sicurezza' } };
  });
  try {
    const prima = await critica(casa, port);
    assert.equal(prima.code, 3, prima.se);
    assert.match(prima.se, /ESITO IGNOTO/);
    assert.match(prima.se, /Rilancia lo stesso comando identico/);
    assert.doesNotMatch(prima.se, /NON è stata registrata|CANALE NON RAGGIUNGIBILE/, 'detta «non registrata» quando il server l\'aveva');
    assert.equal(consegne.length, 6);
    const dopo = await critica(casa, port);
    assert.equal(dopo.code, 0, dopo.se);
    assert.match(dopo.se, /aveva già registrato questa stessa consegna/);
    assert.match(dopo.so, /esito=pass/);
    assert.equal(consegne[6].consegna, registrata, 'il comando rilanciato porta la stessa impronta');
    assert.equal(JSON.parse(readFileSync(resolve(casa, 'stato', 'fid-2810.json'), 'utf8')).verifierVerdict, 'pass');
    assert.match(readFileSync(fileRispostaCritica(casa), 'utf8'), /esito=pass/, 'la risposta si rilegge');
  } finally { srv.close(); togliCartella(casa); togliCartella(cartellaConsegna(casa)); }
});

test('#2806.1 col comando vero: GitHub giù per tutta l\'attesa → exit 3 con la sola istruzione del guasto github', async () => {
  const casa = casaSulRamo();
  const { srv, consegne, port } = await fintoServer(() => ({ status: 503, body: GITHUB }));
  try {
    const r = await critica(casa, port);
    assert.equal(r.code, 3, r.se);
    assert.match(r.se, /GITHUB NON RISPONDE AL SERVER/);
    assert.match(r.se, /--guasto "guasto: github: /);
    assert.doesNotMatch(r.se, /CANALE NON RAGGIUNGIBILE|non ritentare|canale non raggiungibile/i);
    assert.equal(consegne.length, 6, 'ritentata da sola dopo i lampo di call()');
  } finally { srv.close(); togliCartella(casa); }
});
