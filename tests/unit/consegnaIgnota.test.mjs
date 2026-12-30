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

// ── #3536: il server ha finito le richieste a GitHub ─────────────────────────────────────────────────────────────────

const limite = (fraMs) => ({ status: 503, body: { ok: false, reason: 'github_limite', detail: 'GitHub ha finito le richieste concesse al server', riparteAlle: new Date(Date.now() + fraMs).toISOString(), limiteTipo: 'conto' } });
const inPausa = (fraMs) => { const r = limite(fraMs); Object.assign(r.body, { detail: 'GitHub ha chiesto al server una pausa per troppe richieste ravvicinate', limiteTipo: 'secondario' }); return r; };

test('#3536 ripartenza vicina: la consegna aspetta quell\'ora e passa da sola, senza insistere prima', async () => {
  pause.length = 0;
  const f = fetchFinto([limite(8 * 60000), { status: 200, body: { ok: true, reply: { outcome: 'pass' } } }]);
  const r = await deliver('biglietto', 'fixed', { riassunto: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.reply.outcome, r.guastoGithub], ['ok', 'pass', undefined], JSON.stringify(r));
  assert.equal(f.corpi.length, 2, 'una richiesta prima della ripartenza e una dopo');
  assert.equal(pause.length, 1);
  assert.ok(pause[0] > 7 * 60000 && pause[0] <= 8 * 60000, String(pause));
  assert.equal(new Set(f.corpi.map((c) => c.consegna)).size, 1, 'è la stessa consegna');
});

test('#3536 ripartenza lontana, o un limite che torna: si rilascia senza guasto, con l\'ora', async () => {
  pause.length = 0;
  const lontana = limite(40 * 60000);
  const f = fetchFinto([lontana]);
  const r = await deliver('biglietto', 'fixed', { riassunto: 'x' }, opts(f));
  assert.deepEqual([f.corpi.length, pause.length, r.outcome], [1, 0, 'fault'], 'niente attese inutili');
  const t = testoConsegnaSospesa(r);
  assert.match(t, new RegExp(`^GITHUB HA FINITO LE RICHIESTE DEL SERVER: .*Ripartono alle ${lontana.body.riparteAlle.slice(11, 16)} UTC\\.\\nRilascia il biglietto senza --guasto: `));
  assert.doesNotMatch(t, /guasto: github|NON RISPONDE/);

  const g = fetchFinto([limite(4 * 60000)]);
  const sempre = await deliver('biglietto', 'fixed', { riassunto: 'x' }, opts(g));
  assert.equal(sempre.guastoGithub, true);
  assert.ok(pause.reduce((a, b) => a + b, 0) <= 15 * 60000, 'il tetto vale per tutte le attese insieme');
  assert.match(testoConsegnaSospesa(sempre), /senza --guasto/);
});

test('#3536 il token di filo-security e il registro del ramo aspettano e parlano allo stesso modo', async () => {
  const { gitToken, ramoServer } = await import('../../scripts/routine-channel.mjs');
  const { testoDelLimite } = await import('../../scripts/lib/motivi-del-server.mjs');
  for (const [nome, chiama, si] of [['gitToken', (o) => gitToken('b', o), { ok: true, token: 't' }], ['ramoServer', (o) => ramoServer('b', 'worker/x', 'a'.repeat(40), o), { ok: true, sha: 'a'.repeat(40) }]]) {
    assert.equal((await chiama(opts(fetchFinto([limite(60000), { status: 200, body: si }])))).outcome, 'ok', nome);
    const r = await chiama(opts(fetchFinto([limite(50 * 60000)])));
    assert.equal(r.outcome, 'fault', nome);
    assert.match(testoDelLimite(r), /Ripartono alle \d\d:\d\d UTC\.\nRilascia il biglietto senza --guasto/, nome);
  }
});

test('#3850 fermata da una pausa di GitHub, la consegna, il token e il registro dicono la pausa e non il conto finito', async () => {
  const { gitToken, ramoServer } = await import('../../scripts/routine-channel.mjs');
  const { testoDelLimite } = await import('../../scripts/lib/motivi-del-server.mjs');
  const lontana = () => opts(fetchFinto([inPausa(40 * 60000)]));
  const esiti = [testoConsegnaSospesa(await deliver('biglietto', 'fixed', { riassunto: 'x' }, lontana())),
    testoDelLimite(await gitToken('b', lontana())), testoDelLimite(await ramoServer('b', 'worker/x', 'a'.repeat(40), lontana()))];
  for (const t of esiti) assert.match(t, /^GITHUB HA CHIESTO UNA PAUSA AL SERVER, troppe richieste ravvicinate: .*Ripartono alle \d\d:\d\d UTC\.\nRilascia il biglietto senza --guasto: /);
});

test('#3850 col comando vero: la riga d\'esito e l\'istruzione dicono la pausa', async () => {
  const casa = casaSulRamo();
  const { srv, port } = await fintoServer(() => inPausa(40 * 60000));
  try {
    const r = await fixed(casa, port);
    assert.equal(r.code, 3, r.se);
    assert.match(r.se, /\[dispatch\] GitHub ha chiesto al server una pausa per troppe richieste ravvicinate \(/);
    assert.match(ultimaRiga(r.se), /GITHUB HA CHIESTO UNA PAUSA AL SERVER[^\n]*\n[^\n]*senza --guasto/);
    assert.doesNotMatch(r.se, /ha finito le richieste|HA FINITO LE RICHIESTE/);
  } finally { srv.close(); togliCartella(casa); }
});

test('#3536 il ritiro del lavoro aspetta una ripartenza vicina: la sessione è già pagata', async () => {
  const { work } = await import('../../scripts/routine-channel.mjs');
  pause.length = 0;
  const f = fetchFinto([limite(2 * 60000), { status: 200, body: { ok: true, role: 'verifier', id: 'f1', num: '#1', branch: 'worker/x', payload: {} } }]);
  const r = await work('biglietto', opts(f));
  assert.deepEqual([r.ok, r.role, f.corpi.length, pause.length], [true, 'verifier', 2, 1], JSON.stringify(r));
  assert.ok(pause[0] > 60000 && pause[0] <= 2 * 60000, String(pause));
  const lontana = fetchFinto([limite(40 * 60000)]);
  const no = await work('biglietto', opts(lontana));
  assert.deepEqual([no.ok, no.reason, lontana.corpi.length], [false, 'github_limite', 1], 'una ripartenza lontana non tiene fermo nessuno');
});

test('#3536 col comando vero: la correzione fermata dal limite esce con 3 e dice di rilasciare senza guasto', async () => {
  const casa = casaSulRamo();
  const { srv, port } = await fintoServer(() => limite(40 * 60000));
  try {
    const r = await fixed(casa, port);
    assert.equal(r.code, 3, r.se);
    assert.match(ultimaRiga(r.se), /GITHUB HA FINITO LE RICHIESTE DEL SERVER[^\n]*\n[^\n]*senza --guasto/);
    assert.match(r.se, /\[dispatch\] GitHub ha finito le richieste concesse al server \(/);
    assert.doesNotMatch(r.se, /CANALE NON RAGGIUNGIBILE|guasto: github/i);
  } finally { srv.close(); togliCartella(casa); }
});

test('un rifiuto, il commit che GitHub non trova o un collegamento rifiutato non aspettano: l\'esito si sa', async () => {
  // L'errore vero di fetch: il «server giù» delle prove che lanciano il comando sta su queste porte (#3100).
  const vietate = await Promise.all([1, 9].map((p) => fetch(`http://127.0.0.1:${p}/`).then(() => null, (e) => e)));
  for (const risposta of [{ status: 409, body: { ok: false, reason: 'commit_assente', detail: 'GitHub non trova il commit' } }, { status: 401, body: { ok: false, reason: 'illegal_transition' } }, rifiutato('ECONNREFUSED'), ...vietate]) {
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

// ── #2810.1: l'esito ignoto non si dimentica, il tetto dei due minuti, le altre consegne ─────────────────────────────

const GIA_SUPERATA = { status: 401, body: { ok: false, reason: 'illegal_transition', detail: 'la verifica è già superata e il lavoro aspetta il controllo di sicurezza' } };

test('#2810.1 una richiesta forse arrivata e poi un no: resta esito ignoto, col no detto, e non si insiste', async () => {
  pause.length = 0;
  const f = fetchFinto([PAGINA, PAGINA, PAGINA, GIA_SUPERATA, { status: 200, body: { ok: true } }]);
  const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.esitoIgnoto, r.ultimaNonDice], ['fault', true, true], JSON.stringify(r));
  assert.equal(f.corpi.length, 4, 'dopo il no non si richiede: ridarebbe lo stesso no');
  const t = testoConsegnaSospesa(r);
  assert.match(t, /^ESITO IGNOTO: una richiesta è rimasta senza una risposta leggibile, e l'ultima \(illegal_transition: la verifica è già superata[^)]*\) non dice/);
  assert.match(t, /Rilancia lo stesso comando identico una volta/);
  assert.doesNotMatch(t, /NON è (stata )?registrata|RIFIUTAT/);
  // Lo stesso no subito, senza una richiesta forse arrivata prima, è un rifiuto e basta.
  const subito = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(fetchFinto([GIA_SUPERATA])));
  assert.deepEqual([subito.outcome, subito.esitoIgnoto], ['refused', undefined]);
});

test('#2810.1 un collegamento interrotto e poi uno mai partito: resta esito ignoto, e il canale si richiede finché torna', async () => {
  for (const codice of ['ECONNREFUSED', 'EAI_AGAIN', 'ENOTFOUND']) {
    pause.length = 0;
    const f = fetchFinto([rifiutato('ECONNRESET'), rifiutato(codice)]);
    const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
    assert.deepEqual([r.outcome, r.esitoIgnoto, r.reason], ['fault', true, 'network'], `${codice}: ${JSON.stringify(r)}`);
    assert.equal(f.corpi.length, 6, `${codice}: richiesta anche col canale caduto, la risposta di allora può tornare`);
    assert.match(testoConsegnaSospesa(r), /^ESITO IGNOTO: /);
  }
  // Tornato il canale, la consegna registrata la prima volta riceve la sua risposta.
  const f = fetchFinto([rifiutato('ECONNRESET'), rifiutato('ECONNREFUSED'), rifiutato('ECONNREFUSED'), { status: 200, body: { ok: true, ripetuta: true, reply: { outcome: 'pass' } } }]);
  const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.ripetuta, r.esitoIgnoto], ['ok', true, undefined]);
  // GitHub giù dopo una richiesta forse arrivata non dice niente di quella: vale l'esito ignoto.
  const g = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(fetchFinto([PAGINA, { status: 503, body: GITHUB }])));
  assert.deepEqual([g.esitoIgnoto, g.guastoGithub], [true, undefined]);
});

/** Un orologio finto: Date.now lo legge, le pause e le richieste lo spostano. */
async function conOrologio(fn) {
  const orologio = { ms: Date.parse('2026-12-02T12:00:00Z') };
  const vero = Date.now;
  Date.now = () => orologio.ms;
  try { return { r: await fn(orologio), durataS: (orologio.ms - Date.parse('2026-12-02T12:00:00Z')) / 1000 }; } finally { Date.now = vero; }
}
function lento(risposta, ms, orologio, conti = { n: 0 }) {
  return async () => {
    conti.n++;
    orologio.ms += ms;
    if (risposta instanceof Error) throw risposta;
    return { status: risposta.status, text: async () => (typeof risposta.body === 'string' ? risposta.body : JSON.stringify(risposta.body)) };
  };
}

test('#2810.1 il tetto: col gateway che risponde con una pagina dopo 25 s, o GitHub che rifiuta subito, la consegna finisce entro il minuto e mezzo', async () => {
  for (const [risposta, ms, atteso] of [[PAGINA, 25000, 'esitoIgnoto'], [{ status: 503, body: GITHUB }, 300, 'guastoGithub'], [PAGINA, 0, 'esitoIgnoto'], [rifiutato('ECONNRESET'), 40000, 'esitoIgnoto']]) {
    const conti = { n: 0 };
    const { r, durataS } = await conOrologio((orologio) => deliver('biglietto', 'verdict', { critique: 'x' }, {
      fetchImpl: lento(risposta, ms, orologio, conti), sleep: async (p) => { orologio.ms += p; },
    }));
    assert.equal(r[atteso], true, `${ms} ms: ${JSON.stringify(r)}`);
    assert.ok(durataS <= 90, `${ms} ms a richiesta: la consegna dura ${durataS} s`);
    assert.ok(conti.n >= 2, `${ms} ms a richiesta: almeno un ritentativo (${conti.n})`);
    assert.match(testoConsegnaSospesa(r), /^(ESITO IGNOTO|GITHUB NON RISPONDE AL SERVER)/);
  }
});

test('#2810.1 la pausa nel tetto: si accorcia perché pausa e richiesta ci stiano, e salta se non ci stanno', async () => {
  const { pausaNelTetto, codiceDelCollegamento, call, TETTO_CONSEGNA_MS } = await import('../../scripts/routine-channel.mjs');
  assert.ok(TETTO_CONSEGNA_MS <= 90000, 'il comando che consegna sta nei due minuti di una chiamata in primo piano');
  assert.equal(pausaNelTetto(15000, 1000, 60000), 15000);
  assert.equal(pausaNelTetto(45000, 25000, 40000), 15000);
  assert.equal(pausaNelTetto(15000, 25000, 20000), -1);
  // Una richiesta interrotta dal tetto può essere arrivata; un collegamento rifiutato no.
  const scaduta = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError', code: 23 });
  assert.equal(codiceDelCollegamento(scaduta), 'TIMEOUT');
  assert.equal(esitoDaAspettare(0, { ok: false, reason: 'network', code: codiceDelCollegamento(scaduta) }), 'ignoto');
  assert.equal(codiceDelCollegamento(rifiutato('ECONNREFUSED')), 'ECONNREFUSED');
  // Col tetto la richiesta porta il suo segnale di scadenza; senza (le altre chiamate) no.
  const segnali = [];
  const f = async (_u, init) => { segnali.push(init.signal); return { status: 200, text: async () => '{"ok":true}' }; };
  await call('routineDeliver', {}, { fetchImpl: f, entro: Date.now() + 60000 });
  await call('routineHeartbeat', {}, { fetchImpl: f });
  assert.equal(segnali[0] instanceof AbortSignal, true);
  assert.equal(segnali[1], undefined);
});

const fixed = (casa, port) => new Promise((ok) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-fixed', 'fid-2810', 'Corretto il salvataggio col titolo vuoto, con la prova che lo tiene chiuso; lasciato com\'era il resto della pagina.'], { env: { ...process.env, ...ENV(casa, port) } },
    (err, so, se) => ok({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
});
const secaudit = (casa, port, nota) => new Promise((ok) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-secaudit', 'fid-2810', 'pass', '--nota', nota], { env: { ...process.env, ...ENV(casa, port), FILO_ROUTINE_ROLE: 'secaudit' } },
    (err, so, se) => ok({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
});
const ultimaRiga = (s) => s.trim().split('\n').filter((r) => r.trim()).slice(-3).join('\n');

test('#2810.1 col comando vero, la consegna di una correzione e il verdetto di sicurezza: esito ignoto e GitHub giù finiscono con la loro istruzione', async () => {
  const fuori = cartellaTemporanea('filo-nota-2810-');
  const nota = resolve(fuori, 'nota.md');
  writeFileSync(nota, 'Letto il diff: niente input mostrato come markup, nessun canale nuovo, nessun indirizzo esterno.\n', 'utf8');
  try {
    for (const [nome, lancia] of [['fixed', fixed], ['secaudit', (c, p) => secaudit(c, p, nota)]]) {
      for (const [risposta, istruzione, riga] of [
        [PAGINA, /ESITO IGNOTO[^\n]*\n[^\n]*Rilancia lo stesso comando identico una volta/, /\[dispatch\] esito ignoto \(/],
        [{ status: 503, body: GITHUB }, /GITHUB NON RISPONDE AL SERVER[^\n]*\n[^\n]*\n[^\n]*--guasto "guasto: github: /, /\[dispatch\] GitHub non risponde al server \(/],
      ]) {
        const casa = casaSulRamo();
        const { srv, port } = await fintoServer(() => risposta);
        try {
          const r = await lancia(casa, port);
          assert.equal(r.code, 3, `${nome}: ${r.se}`);
          assert.match(ultimaRiga(r.se), istruzione, `${nome}: l'istruzione è in fondo\n${r.se}`);
          assert.match(r.se, riga, `${nome}: la riga dell'esito`);
          assert.doesNotMatch(r.se, /CANALE NON RAGGIUNGIBILE|canale non raggiungibile/i, nome);
        } finally { srv.close(); togliCartella(casa); }
      }
    }
  } finally { togliCartella(fuori); }
});

test('#2810.1 i passaggi di stato chiesti da dispatch dicono il loro esito: riuscito, non confermato o non registrato', async () => {
  const { esitoDelPassaggio, rigaConsegnaSospesa, consegnaNonRegistrata } = await import('../../scripts/dispatch.mjs');
  assert.equal(esitoDelPassaggio({ outcome: 'ok' }, 'design'), '→ design');
  const ignoto = { outcome: 'fault', reason: 'malformed_response', esitoIgnoto: true };
  assert.match(esitoDelPassaggio(ignoto, 'design'), /^→ design non confermato: esito ignoto \(malformed_response\): la decisione può essere registrata o no$/);
  const giu = { outcome: 'fault', reason: 'github_unreachable', detail: 'GitHub non ha risposto', guastoGithub: true };
  assert.match(esitoDelPassaggio(giu, 'design'), /non confermato: GitHub non risponde al server \(github_unreachable: GitHub non ha risposto\): la decisione NON è stata registrata/);
  assert.match(esitoDelPassaggio({ outcome: 'refused', reason: 'illegal_transition' }, 'design'), /^→ design NON registrato \(illegal_transition\)$/);
  assert.match(esitoDelPassaggio({ outcome: 'fault', reason: 'network' }, 'design'), /NON registrato \(network\)/);
  assert.match(rigaConsegnaSospesa(ignoto), /^esito ignoto/);
  // Le tre consegne di --record-* portano la stessa istruzione: una regola sola.
  const sent = { ...giu, sospesa: testoConsegnaSospesa(giu) };
  assert.deepEqual(consegnaNonRegistrata('verdetto non registrato', sent).sospesa, sent.sospesa);
  assert.equal(consegnaNonRegistrata('x', { outcome: 'fault', reason: 'network' }).sospesa, '');
});

// ── #2810.2: la consegna ignota si ricorda fra un lancio e l'altro; il server che l'ha vista partire lo dice ─────────

test('#2810.2 rilancio di una consegna rimasta ignota: un no resta esito ignoto con l\'istruzione di fermarsi, mai «non registrata»', async () => {
  const fuori = cartellaTemporanea('filo-ignote-2810-2-');
  const memoriaIgnote = resolve(fuori, 'consegne-ignote.json');
  const o = (f) => ({ ...opts(f), memoriaIgnote });
  try {
    const prima = await deliver('biglietto', 'verdict', { critique: 'y' }, o(fetchFinto([PAGINA])));
    assert.equal(prima.esitoIgnoto, true);
    assert.match(testoConsegnaSospesa(prima), /Rilancia lo stesso comando identico una volta/);
    const f = fetchFinto([GIA_SUPERATA]);
    const dopo = await deliver('biglietto', 'verdict', { critique: 'y' }, o(f));
    assert.deepEqual([dopo.outcome, dopo.esitoIgnoto, dopo.daFermare, dopo.ultimoNo], ['fault', true, true, true], JSON.stringify(dopo));
    assert.equal(f.corpi.length, 1, 'il no non si richiede');
    const t = testoConsegnaSospesa(dopo);
    assert.match(t, /^ESITO IGNOTO: questa stessa consegna era rimasta senza esito al lancio di prima, e la risposta di adesso \(illegal_transition: la verifica è già superata/);
    assert.match(t, /Non rilanciarla ancora[^\n]*Fermati e rilascia il biglietto/);
    assert.doesNotMatch(t, /NON è (stata )?registrata|RIFIUTAT|Rilancia lo stesso/);
    // Un'altra consegna non c'entra: il suo no è un rifiuto.
    const altra = await deliver('biglietto', 'verdict', { critique: 'z' }, o(fetchFinto([GIA_SUPERATA])));
    assert.equal(altra.outcome, 'refused');
    // Arrivata la risposta, la consegna si dimentica: un no dopo è di nuovo un rifiuto.
    assert.equal((await deliver('biglietto', 'verdict', { critique: 'y' }, o(fetchFinto([{ status: 200, body: { ok: true, ripetuta: true } }])))).outcome, 'ok');
    assert.equal((await deliver('biglietto', 'verdict', { critique: 'y' }, o(fetchFinto([GIA_SUPERATA])))).outcome, 'refused');
  } finally { togliCartella(fuori); }
});

test('#2810.2 il server ha visto partire la stessa consegna senza esito: esito ignoto con l\'istruzione di fermarsi, al primo lancio', async () => {
  const PERSO = { status: 409, body: { ok: false, reason: 'consegna_esito_perso', detail: 'la stessa consegna era partita alle 12:00 UTC e non ha lasciato il suo esito; il no di adesso: illegal_transition: la verifica è già superata' } };
  const f = fetchFinto([PERSO]);
  const r = await deliver('biglietto', 'verdict', { critique: 'x' }, opts(f));
  assert.deepEqual([r.outcome, r.esitoIgnoto, r.daFermare], ['fault', true, true], JSON.stringify(r));
  assert.equal(f.corpi.length, 1);
  assert.match(testoConsegnaSospesa(r), /^ESITO IGNOTO: il server ha visto partire questa stessa consegna senza che lasciasse il suo esito \(consegna_esito_perso: /);
  assert.match(testoConsegnaSospesa(r), /Fermati e rilascia il biglietto/);
});

test('#2810.3 dentro l\'esito perso il no di adesso intero arriva a chi lo giudica, anche dal server che porta solo il motivo', async () => {
  const perso = (extra) => ({ status: 409, body: { ok: false, reason: 'consegna_esito_perso', motivo: 'branch_mismatch', detail: 'la stessa consegna era partita alle 12:00:00 UTC senza lasciare il suo esito: …', ...extra } });
  const nuovo = await deliver('biglietto', 'status', { status: 'working' }, opts(fetchFinto([perso({ no: { reason: 'branch_mismatch', detail: 'worker/x ≠ worker/y' } })])));
  assert.deepEqual(nuovo.noDentro, { reason: 'branch_mismatch', detail: 'worker/x ≠ worker/y' });
  assert.equal(nuovo.reason, 'consegna_esito_perso', 'la consegna resta senza esito: la busta non cambia');
  const vecchio = await deliver('biglietto', 'status', { status: 'working' }, opts(fetchFinto([perso({})])));
  assert.deepEqual(vecchio.noDentro, { reason: 'branch_mismatch', detail: '' });
  // Un no secco non ne porta uno dentro.
  assert.equal((await deliver('biglietto', 'status', { status: 'working' }, opts(fetchFinto([GIA_SUPERATA])))).noDentro, undefined);
});

test('#2810.2 col comando vero: la critica registrata senza la sua risposta, rilanciata come chiede lo strumento, non esce «rifiutata»', async () => {
  const casa = casaSulRamo();
  const { srv, port } = await fintoServer((n) => (n === 1 ? PAGINA : GIA_SUPERATA));
  try {
    const prima = await critica(casa, port);
    assert.match(prima.se, /ESITO IGNOTO/);
    assert.match(prima.se, /Rilancia lo stesso comando identico/);
    const dopo = await critica(casa, port);
    assert.equal(dopo.code, 3, dopo.se);
    assert.match(ultimaRiga(dopo.se), /ESITO IGNOTO: questa stessa consegna era rimasta senza esito[^\n]*\n[^\n]*Fermati e rilascia il biglietto/);
    assert.doesNotMatch(dopo.se, /RIFIUTATA|non viene registrata|NON è stata registrata/);
  } finally { srv.close(); togliCartella(casa); togliCartella(cartellaConsegna(casa)); }
});
