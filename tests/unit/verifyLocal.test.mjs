// Unit test del cancello di verifica locale.
//
// PERCHÉ CONTA
//   È l'unica cosa che impedisce a chi ha scritto il codice di pubblicarlo senza
//   che nessun altro l'abbia provato. Se questa logica sbaglia in senso
//   permissivo, il cancello c'è ma non chiude — che è peggio di non averlo,
//   perché dà l'impressione che qualcuno abbia controllato.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const {
  checkVerdict, withRequest, withCritique: withCritiqueRaw, withFixed, buildVerifierBrief, codaText, historyFromRounds,
  realignPlan, afterRebase, leggiBilanciDalServer, numeroFirestore, bilanciText, SENZA_TOKEN_MSG,
  ambitoLocale, readRecipe,
} = await import('../../scripts/verify-local.mjs');

// I bilanci di QUESTI test. Dal 2026-09-16 nel codice non c'è un default: lo
// script li legge dal server, e withCritique li pretende da chi chiama.
const CAPS_TEST = { cap3: 5, cap2: 5, cap1: 2 };
const withCritique = (s, b, o) => withCritiqueRaw(s, b, { caps: CAPS_TEST, ...o });

// Il server finto che serve config/routines ai comandi del CLI (processo
// separato: i comandi si lanciano in modo sincrono). Vale per tutto il file.
import { avviaConfigRoutinesFinto as fintoConfigRoutines } from '../helpers/server-finto.mjs';
import { faiLaLettura } from '../helpers/letturaDiff.mjs';
import { spieNelTesto } from '../helpers/formule-vietate.mjs';
const FINTO = await fintoConfigRoutines({ FINTO_CAPS: JSON.stringify(CAPS_TEST) });
process.env.FILO_ROUTINE_CONFIG_URL = FINTO.url;
process.env.FILO_ADMIN_ID_TOKEN = 'finto-id-token';
process.on('exit', () => FINTO.kill());

const SHA = 'a'.repeat(40);
const ALTRO_SHA = 'b'.repeat(40);

test('checkVerdict: senza verifica non si pubblica', () => {
  assert.equal(checkVerdict(undefined, SHA).ok, false);
  assert.equal(checkVerdict(null, SHA).ok, false);
  // Verifica avviata ma mai conclusa: vale come non fatta.
  assert.equal(checkVerdict({ request: 'fai X', requestedSha: SHA }, SHA).ok, false);
  // Correzione in sospeso, o consegnata senza un'altra verifica: non si pubblica.
  assert.equal(checkVerdict({ verdict: 'fix-pending', sha: SHA }, SHA).ok, false);
  assert.equal(checkVerdict({ verdict: 'fixed', sha: SHA }, SHA).ok, false);
});

test('checkVerdict: una bocciatura blocca, e dice perché', () => {
  const r = checkVerdict({ verdict: 'fail', critique: 'il pulsante non salva', sha: SHA }, SHA);
  assert.equal(r.ok, false);
  assert.match(r.reason, /il pulsante non salva/);
});

test('checkVerdict: approvato sullo STESSO contenuto → si pubblica', () => {
  assert.equal(checkVerdict({ verdict: 'pass', sha: SHA }, SHA).ok, true);
});

// Il buco che questo cancello deve chiudere: farsi approvare una versione e
// pubblicarne un'altra. Senza il confronto sul contenuto, questo test passa
// anche col codice cambiato dopo il PASS.
test('checkVerdict: se il codice cambia dopo il PASS, l’esito decade', () => {
  const r = checkVerdict({ verdict: 'pass', sha: SHA }, ALTRO_SHA);
  assert.equal(r.ok, false);
  assert.match(r.reason, /cambiato dopo la verifica/);
  // E un verdetto senza contenuto associato non vale come approvazione.
  assert.equal(checkVerdict({ verdict: 'pass', sha: '' }, SHA).ok, false);
  assert.equal(checkVerdict({ verdict: 'pass', sha: SHA }, '').ok, false);
});

// Il secondo modo di farsi approvare una versione e pubblicarne un'altra: non
// serve nemmeno un commit nuovo, bastano modifiche non ancora salvate — e il
// confronto sul commit non le vede. Capitato davvero, su questo stesso lavoro.
test('checkVerdict: modifiche non salvate invalidano l’approvazione', () => {
  assert.equal(checkVerdict({ verdict: 'pass', sha: SHA }, SHA, false).ok, true);
  const sporco = checkVerdict({ verdict: 'pass', sha: SHA }, SHA, true);
  assert.equal(sporco.ok, false);
  assert.match(sporco.reason, /modifiche non salvate/);
});

test('lo stato è per ramo e non si calpesta', () => {
  let s = withRequest({}, 'claude/uno', { request: 'fai X', sha: SHA, at: 't0' });
  s = withRequest(s, 'claude/due', { request: 'fai Y', sha: ALTRO_SHA, at: 't0' });
  s = withCritique(s, 'claude/uno', { critique: 'Provato tutto, regge.', sha: SHA, at: 't1' }).state;

  assert.equal(s['claude/uno'].verdict, 'pass');
  assert.equal(s['claude/uno'].request, 'fai X');   // la richiesta non si perde
  assert.equal(s['claude/due'].verdict, undefined); // l'altro ramo resta com'era
  assert.equal(checkVerdict(s['claude/due'], ALTRO_SHA).ok, false);
});

// ─── Il giro di verifica, in locale (feedback #561) ──────────────────────────
//
// Stessa struttura del giro in cloud: critica coi livelli → l'esito lo
// calcolano le regole condivise → se c'è da correggere, la fase 2 (stampata
// SOLO adesso) → consegna → un'altra verifica.

test('critica senza rilievi: verifica superata sul contenuto', () => {
  const r = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: 'Provato tutto, regge.', sha: SHA });
  assert.equal(r.outcome, 'pass');
  assert.equal(checkVerdict(r.state.r, SHA).ok, true);
});

test('critica con un 2: finché il giro non è chiuso non si pubblica, e dopo serve un\'altra verifica', () => {
  let s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: 'funziona Y\n[2i] il pulsante non salva\n[1i] caso raro', sha: SHA });
  assert.equal(r.outcome, 'fix');
  assert.deepEqual(r.decision.fix.map((f) => f.level), [2, 1], 'gli 1 si correggono insieme a un 2');
  assert.equal(r.state.r.verdict, 'fix-pending');
  assert.equal(r.state.r.counts.count2, 1, 'il giro si paga da cap2');
  const bloccato = checkVerdict(r.state.r, SHA);
  assert.equal(bloccato.ok, false);
  assert.match(bloccato.reason, /giro di correzione aperto/);
  // Il testo in coda si vede solo adesso, coi rilievi e la consegna.
  const testo = codaText({ findings: r.decision.fix, derived: r.decision.derived, budgets: r.decision.budgets, branch: 'r' });
  assert.match(testo, /\[2i\] il pulsante non salva/);
  assert.match(testo, /verify-local\.mjs corretto/);
  // Consegna: chiude la fase 2, ma NON approva: serve un'altra verifica.
  const c = withFixed(r.state, 'r', { report: 'corretto', sha: ALTRO_SHA });
  assert.equal(c.ok, true);
  assert.equal(c.state.r.verdict, 'fixed');
  const dopo = checkVerdict(c.state.r, ALTRO_SHA);
  assert.equal(dopo.ok, false);
  assert.match(dopo.reason, /un'altra verifica/);
  // La richiesta e i bilanci sopravvivono al nuovo `start`.
  s = withRequest(c.state, 'r', { request: 'fai X', sha: ALTRO_SHA });
  assert.equal(s.r.counts.count2, 1, 'i bilanci sono del lavoro, non della singola verifica');
  assert.equal(s.r.verdict, undefined, 'la verifica nuova parte senza esito');
});

test('withFixed senza un giro aperto: rifiutata', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  assert.equal(withFixed(s, 'r', { report: 'x', sha: SHA }).ok, false);
});

test('un 3 a bilanci esauriti, o un 2 col segno ?!: esito stop; un 2 a bilanci esauriti passa e mette da parte', () => {
  let s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  s.r.counts = { count3: 5, count2: 5, count1: 2 };
  const r = withCritique(s, 'r', { critique: '[3i] ancora rotto', sha: SHA });
  assert.equal(r.outcome, 'stop');
  assert.equal(r.state.r.verdict, 'fail');
  assert.match(checkVerdict(r.state.r, SHA).reason, /bocciato/);
  const d = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: '[2i?!] quale formato su disco?', sha: SHA });
  assert.equal(d.outcome, 'stop');
  // Senza il segno «!» un 2 col ? non ferma più (#1202): si corregge con l'opzione consigliata.
  const q = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: '[2i?] quale strada? Consiglio A.', sha: SHA });
  assert.equal(q.outcome, 'fix');
  // Il 2 a bilanci finiti non ferma (2026-09-23): esce a parte, a priorità 1 (la 2 è del manutentore).
  let due = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  due.r.counts = { count2: 5, count1: 2 };
  const p = withCritique(due, 'r', { critique: 'P.\n[2i] ancora rotto', sha: SHA });
  assert.equal(p.outcome, 'pass');
  assert.deepEqual(p.state.r.derived.map((x) => [x.level, x.priority]), [[2, 1]]);
  // D88 (#744): finito solo cap2, il 2 si corregge col bilancio dell'1, anche da solo.
  let sotto = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  sotto.r.counts = { count2: 5 };
  const q2 = withCritique(sotto, 'r', { critique: 'P.\n[2i] ancora rotto', sha: SHA });
  assert.equal(q2.outcome, 'fix');
  assert.equal(q2.state.r.rounds.at(-1).consumed, 'cap1');
  assert.deepEqual([q2.state.r.counts.count2, q2.state.r.counts.count1], [5, 1]);
});

test('i rilievi fuori dal giro restano in `derived` per il report', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  s.r.counts = { count1: 2 };
  const r = withCritique(s, 'r', { critique: '[1i] caso raro', sha: SHA });
  assert.equal(r.outcome, 'pass');
  assert.equal(r.state.r.derived.length, 1);
  assert.equal(checkVerdict(r.state.r, SHA).ok, true, 'un 1 a cap1 finito non ferma la pubblicazione');
  // La scala vecchia (#2339): uno 0 non è più un rilievo, la critica si respinge e niente si scrive.
  const zero = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: '[0i] caso raro', sha: SHA });
  assert.equal(zero.ok, false);
  assert.match(zero.reason, /il livello 0 non c'è più/);
});

test('buildVerifierBrief: niente che non serva a criticare', () => {
  const brief = buildVerifierBrief({ request: 'x', branch: 'r', recipe: 'RECIPE' });
  assert.match(brief, /verify-local\.mjs critica/);
  assert.ok(!/corretto "/.test(brief), 'il comando della correzione non si annuncia prima');
  assert.ok(!/FASE 2/.test(brief));
  // La ricetta in coda al compito dice di allegare alla critica un file con le
  // scelte e i loro costi; in locale lo strumento non accetta opzioni. Chi
  // verifica deve saperlo prima di scrivere quel file, non dal rifiuto.
  assert.match(brief, /non c'è\s*\n?\s*`--segnala`/);
});

// L'isolamento è il motivo per cui questa verifica vale qualcosa: se al
// verificatore arriva il diff, sta rileggendo il lavoro di un altro invece di
// provare la cosa chiesta.
test('buildVerifierBrief: consegna la richiesta e il ramo, e vieta il diff', () => {
  const brief = buildVerifierBrief({
    request: 'voglio poter rimuovere le immagini allegate',
    branch: 'claude/immagini',
    recipe: 'RECIPE-QUI',
  });
  assert.match(brief, /voglio poter rimuovere le immagini allegate/);
  assert.match(brief, /claude\/immagini/);
  assert.match(brief, /RECIPE-QUI/);
  // Il divieto è esplicito, non implicito.
  assert.match(brief, /niente diff/i);
  assert.match(brief, /niente report/i);
});

// ─── Riallineamento alla linea principale (caso #500) ────────────────────────
//
// Un ramo che resta indietro mentre aspetta i controlli o l'approvazione
// finisce in conflitto di fusione, scoperto solo alla fine. La decisione
// (behind/pulito/sporco/conflitto → cosa fare) è pura; qui la si inchioda.

test('realignPlan: ramo indietro e pulito → rebase', () => {
  assert.deepEqual(realignPlan({ fetchOk: true, dirty: false, behind: 5 }), { action: 'rebase', message: '' });
});

test('realignPlan: ramo pari, o solo avanti → niente da fare, in silenzio', () => {
  assert.deepEqual(realignPlan({ fetchOk: true, dirty: false, behind: 0 }), { action: 'skip', message: '' });
  assert.deepEqual(realignPlan({ fetchOk: true, dirty: false, behind: -1 }), { action: 'skip', message: '' });
  // Conteggio illeggibile: non si rebasa alla cieca.
  assert.equal(realignPlan({ fetchOk: true, dirty: false, behind: NaN }).action, 'skip');
});

test('realignPlan: modifiche non salvate → niente rebase, ma DETTO', () => {
  const r = realignPlan({ fetchOk: true, dirty: true, behind: 2 });
  assert.equal(r.action, 'skip');
  assert.match(r.message, /non salvate/, 'un salto silenzioso è indistinguibile dal non avere il riallineamento');
});

test('realignPlan: fetch fallito (rete assente) → niente rebase, ma DETTO', () => {
  const r = realignPlan({ fetchOk: false, dirty: false, behind: 0 });
  assert.equal(r.action, 'skip');
  assert.ok(r.message.length > 0, 'la rete assente si dichiara, non si inghiotte');
});

test('realignPlan: su un ramo protetto nessun automatismo scrive', () => {
  assert.deepEqual(realignPlan({ fetchOk: true, dirty: false, behind: 3, workBranch: false }),
    { action: 'skip', message: '' });
});

test('afterRebase pulito → push, con un messaggio che dice cos\'è successo', () => {
  const r = afterRebase({ ok: true, behind: 4 });
  assert.equal(r.action, 'push');
  assert.match(r.message, /4 commit/);
  assert.match(r.message, /riallineato/);
});

test('afterRebase in conflitto → abort, coi file elencati e il rimedio', () => {
  const r = afterRebase({ ok: false, conflictFiles: ['src/a.js', 'src/b.js'] });
  assert.equal(r.action, 'abort');
  assert.match(r.message, /src\/a\.js/);
  assert.match(r.message, /src\/b\.js/);
  assert.match(r.message, /com'era/, 'deve dire che il ramo è rimasto intatto');
  assert.match(r.message, /rilancia/, 'deve dire cosa fare adesso');
});

test('afterRebase in conflitto senza elenco file: messaggio comunque utilizzabile', () => {
  const r = afterRebase({ ok: false, conflictFiles: null });
  assert.equal(r.action, 'abort');
  assert.ok(r.message.length > 0);
});

// ─── Il riallineamento ESEGUITO: `start` su un repo usa-e-getta ──────────────
//
// Le funzioni pure decidono; qui si controlla che `start` le esegua davvero:
// rebase quando è pulito (e il ramo rispedito su origin), abort quando è in
// conflitto (e il ramo ESATTAMENTE com'era, niente rebase a metà).

const VERIFY = fileURLToPath(new URL('../../scripts/verify-local.mjs', import.meta.url));
const sandbox = [];
test.after(() => {
  for (const d of sandbox) { try { togliCartella(d); } catch (_) {} }
});

function g(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * origin (bare) + due cloni: `work` col ramo di lavoro, `altro` che fa
 * avanzare main su origin alle spalle di work. `conflitto` decide se i due
 * toccano lo stesso file.
 */
function scenario({ conflitto }) {
  const base = cartellaTemporanea('filo-verify-');
  sandbox.push(base);
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  const altro = resolve(base, 'altro');
  mkdirSync(origin);
  mkdirSync(work);
  g(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  // L'identità va nel config del repo (non inline sul commit): il rebase la
  // farà servire anche al CLI sotto test, che non può passarla lui.
  const identita = (dir) => {
    g(dir, ['config', 'user.email', 't@t']);
    g(dir, ['config', 'user.name', 't']);
  };
  const commit = (dir, file, contenuto, msg) => {
    writeFileSync(resolve(dir, file), contenuto, 'utf8');
    g(dir, ['add', '-A']);
    g(dir, ['commit', '-q', '-m', msg]);
  };
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['remote', 'add', 'origin', origin]);
  identita(work);
  commit(work, 'comune.txt', 'base\n', 'base');
  g(work, ['push', '-q', 'origin', 'refs/heads/main:refs/heads/main']);

  // Il ramo di lavoro nasce da main e fa il suo commit…
  g(work, ['checkout', '-q', '-b', 'claude/prova']);
  commit(work, conflitto ? 'comune.txt' : 'lavoro.txt', 'mio\n', 'lavoro');
  g(work, ['push', '-q', 'origin', 'refs/heads/claude/prova:refs/heads/claude/prova']);

  // …mentre main su origin va avanti alle sue spalle.
  execFileSync('git', ['clone', '-q', origin, altro], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  identita(altro);
  commit(altro, conflitto ? 'comune.txt' : 'principale.txt', 'loro\n', 'avanzamento');
  g(altro, ['push', '-q', 'origin', 'refs/heads/main:refs/heads/main']);

  return { origin, work };
}

function lanciaStart(work) {
  return spawnSync(process.execPath, [VERIFY, 'start', 'richiesta di prova'], {
    env: { ...process.env, FILO_REPO_ROOT: work },
    encoding: 'utf8',
  });
}

test('start su un ramo rimasto indietro: riallinea e rispedisce (senza il fix resta indietro)', () => {
  const { origin, work } = scenario({ conflitto: false });
  const r = lanciaStart(work);
  assert.equal(r.status, 0, `start deve riuscire: ${r.stderr}`);
  assert.match(String(r.stdout), /riallineato/, 'il riallineamento va dichiarato, non fatto in silenzio');
  // Dopo: il ramo contiene l'avanzamento di main (behind = 0)…
  assert.equal(g(work, ['rev-list', '--count', 'HEAD..origin/main']), '0', 'il ramo non deve più essere indietro');
  // …il lavoro proprio non è andato perso…
  assert.ok(existsSync(resolve(work, 'lavoro.txt')), 'il commit del ramo sopravvive al riallineamento');
  // …e origin ha la versione riallineata: è quella che il server fonderebbe.
  assert.equal(g(origin, ['rev-parse', 'refs/heads/claude/prova']), g(work, ['rev-parse', 'HEAD']),
    'il ramo riallineato va rispedito, o il server guarderebbe la versione vecchia');
});

test('start col riallineamento in conflitto: abort, ramo intatto, niente rebase a metà', () => {
  const { work } = scenario({ conflitto: true });
  const prima = g(work, ['rev-parse', 'HEAD']);
  const r = lanciaStart(work);
  assert.equal(r.status, 1, 'sul conflitto la verifica non deve partire');
  assert.match(String(r.stderr), /conflitto/);
  assert.match(String(r.stderr), /comune\.txt/, 'il file in conflitto va nominato');
  assert.equal(g(work, ['rev-parse', 'HEAD']), prima, 'il ramo deve restare ESATTAMENTE com\'era');
  assert.equal(g(work, ['status', '--porcelain']), '', 'niente repo lasciato a metà rebase');
  assert.ok(!existsSync(resolve(work, '.git', 'rebase-merge')) && !existsSync(resolve(work, '.git', 'rebase-apply')),
    'nessun rebase in corso dopo l\'abort');
});

// ── Verifica del 2026-09-07 su #565: `start` era rimasto fuori dal controllo ──
// degli argomenti. Il controllo c'era, nominava anche `start`, ma stava DOPO il
// punto in cui `start` aveva già finito: per lui non scattava mai.

function statoDi(work) {
  const f = resolve(work, '.claude', 'verify-local.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
}

function lancia(work, args) {
  return spawnSync(process.execPath, [VERIFY, ...args], {
    env: { ...process.env, FILO_REPO_ROOT: work },
    encoding: 'utf8',
  });
}

test('#565 start --help stampa l\'aiuto e NON prende il posto della richiesta', () => {
  const { work } = scenario({ conflitto: false });
  assert.equal(lanciaStart(work).status, 0);
  const prima = statoDi(work)['claude/prova'].request;
  assert.equal(prima, 'richiesta di prova');
  for (const aiuto of ['--help', '-h']) {
    const r = lancia(work, ['start', aiuto]);
    assert.equal(r.status, 0, `${aiuto}: chiedere aiuto non è un errore`);
    assert.match(String(r.stdout), /Comandi: start/, `${aiuto}: deve stampare l'aiuto`);
    // La richiesta è l'unica cosa che chi verifica sa, e non sta scritta da
    // nessun'altra parte: sostituirla con «--help» azzera la verifica.
    assert.equal(statoDi(work)['claude/prova'].request, prima, `${aiuto}: la richiesta resta quella vera`);
  }
});

test('#565 start con un argomento non capito si ferma, e il giro non si apre', () => {
  for (const arg of ['--frase', '-frase', 'C:/Program Files/Git/dry-run']) {
    const { work } = scenario({ conflitto: false });
    const r = lancia(work, ['start', 'la richiesta vera', arg]);
    assert.equal(r.status, 1, `${arg}: deve fermare`);
    assert.match(String(r.stderr), /non ho toccato niente/, `${arg}: e dirlo`);
    assert.deepEqual(statoDi(work), {}, `${arg}: nessun giro aperto`);
  }
});

// ── Verifica del 2026-09-05 su #561: le porte trovate dal verificatore ──────
// (i rilievi registrati con `verify-local.mjs critica`, corretti nello stesso giro)

test('#561 verifica: una critica vuota non è un pass', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: '   ', sha: SHA });
  assert.equal(r.ok, false);
  assert.equal(checkVerdict(r.state.r, SHA).ok, false, 'niente pass registrato');
});

test('#561 verifica: una seconda critica sullo stesso giro è rifiutata e non paga un altro giro', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const uno = withCritique(s, 'r', { critique: '[2i] rotto', sha: SHA });
  const due = withCritique(uno.state, 'r', { critique: '[2i] rotto ancora', sha: SHA });
  assert.equal(due.ok, false);
  assert.equal(due.state.r.counts.count2, 1, 'un giro solo');
  assert.equal(due.state.r.verdict, 'fix-pending');
  assert.match(due.state.r.pending.findings[0].text, /^rotto$/, 'la critica registrata è ancora quella');
});

test('#561 verifica: il giro dopo vede il TESTO della critica precedente, mai il report di chi ha lavorato', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: 'ok\n[2i] il pulsante non salva col titolo vuoto', sha: SHA });
  const c = withFixed(r.state, 'r', { report: 'REPORT SEGRETO del correttore', sha: ALTRO_SHA });
  assert.equal(c.outcome, 'fixed');
  const h = historyFromRounds(c.state.r.rounds);
  assert.equal(h.length, 1);
  assert.match(h[0].critique, /il pulsante non salva col titolo vuoto/);
  assert.ok(!/REPORT SEGRETO/.test(h[0].critique));
  const brief = buildVerifierBrief({ request: 'x', branch: 'r', recipe: 'R', history: h });
  assert.match(brief, /il pulsante non salva col titolo vuoto/);
  assert.ok(!/REPORT SEGRETO/.test(brief));
});

test('#565: «corretto» senza un commit nuovo è rifiutata a ogni livello, e il giro resta aperto', () => {
  for (const critique of ['[1i] bordo grigio', '[2i] rotto']) {
    const s = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique, sha: SHA }).state;
    const c = withFixed(s, 'r', { report: 'non ci sono riuscito', sha: SHA });
    assert.equal(c.ok, false, critique);
    assert.match(c.reason, /nessun commit nuovo dopo la critica/);
    assert.match(c.reason, /git commit --allow-empty/, 'dice come contestare un rilievo');
    assert.equal(s.r.verdict, 'fix-pending');
    // Solo la pulizia delle prove non è una correzione; un commit dopo di lei sì, e un commit sul solo server anche.
    const pulito = { r: { ...s.r, pending: { ...s.r.pending, shaPulizia: ALTRO_SHA } } };
    assert.equal(withFixed(pulito, 'r', { report: 'x', sha: ALTRO_SHA }).ok, false);
    assert.equal(withFixed(pulito, 'r', { report: 'x', sha: 'c'.repeat(40) }).outcome, 'fixed');
    assert.equal(withFixed(s, 'r', { report: 'x', sha: SHA, server: { ramo: 'r', sha: ALTRO_SHA } }).outcome, 'fixed');
    // Con modifiche non salvate: rifiutata, la consegna vale per un commit.
    assert.equal(withFixed(s, 'r', { report: 'x', sha: ALTRO_SHA, dirty: true }).ok, false);
  }
});

test('#565: il report della correzione oltre il tetto è rifiutato col numero, sotto resta intero', () => {
  const s = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: '[2i] rotto', sha: SHA }).state;
  const c = withFixed(s, 'r', { report: 'è'.repeat(6001), sha: ALTRO_SHA });
  assert.equal(c.ok, false);
  assert.match(c.reason, /report della correzione troppo lungo: 12002 byte, il massimo è 12000/);
  const intero = 'è'.repeat(6000);
  assert.equal(withFixed(s, 'r', { report: intero, sha: ALTRO_SHA }).state.r.fixedReport, intero);
});

test('#565: l\'elenco dei non corretti perde quelli che un giro dopo ha corretto', () => {
  // Bilancio dell'1 finito: il bordo esce da parte. Al giro dopo torna, coi passi riscritti, insieme a un 2: si corregge.
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  s.r.derived = [
    { level: 1, sede: 'i', text: 'Il bordo è grigio freddo. Passi: apri.', priority: 1 },
    { level: null, sede: 'e', text: 'Preferenze cancella le modifiche.' },
    { level: 2, sede: 'i', text: 'Quale formato? Consiglio A.', decision: true, inCorrezione: true, domanda: { titolo: 'Quale formato' } },
  ];
  const due = withCritique(s, 'r', { critique: 'P.\n[2i] Il titolo non si salva.\n[1i] il bordo è grigio freddo. Passi: tema scuro.', sha: SHA });
  assert.deepEqual(due.decision.fix.map((f) => f.level), [2, 1]);
  const c = withFixed(due.state, 'r', { report: 'corretti tutti e due', sha: ALTRO_SHA });
  const testi = c.state.r.derived.map((f) => f.text);
  assert.equal(testi.length, 2, testi.join(' | '));
  assert.ok(!testi.some((t) => /bordo/.test(t)), 'il bordo è corretto');
  assert.ok(testi.some((t) => /Preferenze/.test(t)), 'quello mai toccato resta');
  assert.ok(testi.some((t) => /formato/.test(t)), 'la domanda del corretto con la consigliata resta');
});

// ── Verifica del giro 2 (2026-09-05) su #561 ─────────────────────────────────

test('#561 giro 2: chiuso un giro, la critica non si registra di nuovo: serve un nuovo start', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: 'ok\n[1i] bordo', sha: SHA });
  const c = withFixed(r.state, 'r', { report: 'corretto', sha: ALTRO_SHA });
  assert.equal(c.outcome, 'fixed');
  const auto = withCritique(c.state, 'r', { critique: 'Provato tutto: regge.', sha: ALTRO_SHA });
  assert.equal(auto.ok, false);
  assert.match(auto.reason, /start/);
  assert.equal(checkVerdict(auto.state.r, ALTRO_SHA).ok, false, 'niente pass: chi corregge non si approva da solo');
  // Dopo start, la critica di un'altra istanza passa.
  const di_nuovo = withCritique(withRequest(auto.state, 'r', { request: 'fai X', sha: ALTRO_SHA }), 'r', { critique: 'Provato tutto: regge.', sha: ALTRO_SHA });
  assert.equal(di_nuovo.ok, true);
  assert.equal(checkVerdict(di_nuovo.state.r, ALTRO_SHA).ok, true);
});

test('#561 giro 2: un livello scritto fuori posto non è un pass silenzioso; l\'elenco numerato vale', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const inline = withCritique(s, 'r', { critique: 'Provato. Rilievo [2]: il pulsante non salva.', sha: SHA });
  assert.equal(inline.ok, false);
  assert.match(inline.reason, /Rilievo \[2\]/);
  assert.equal(checkVerdict(inline.state.r, SHA).ok, false);
  const numerato = withCritique(s, 'r', { critique: 'Provato.\n1. [2i] il pulsante non salva\n2. [1i] bordo', sha: SHA });
  assert.equal(numerato.ok, true);
  assert.equal(numerato.outcome, 'fix');
  assert.deepEqual(numerato.decision.fix.map((f) => f.level), [2, 1]);
});

// ── Verifica del giro 3 (2026-09-05) su #561 ─────────────────────────────────

test('#561 giro 3: dopo un pass (o uno stop) una seconda critica senza un nuovo start è rifiutata', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const ok = withCritique(s, 'r', { critique: 'Regge tutto.', sha: SHA });
  assert.equal(ok.outcome, 'pass');
  const ripensa = withCritique(ok.state, 'r', { critique: 'Ripensandoci.\n[2i] ora lo vedo', sha: SHA });
  assert.equal(ripensa.ok, false);
  assert.match(ripensa.reason, /start/);
  assert.equal(ripensa.state.r.verdict, 'pass', 'il pass registrato resta quello');
  assert.equal(ripensa.state.r.counts.count2 || 0, 0, 'nessun giro pagato');
  const fermo = withCritique(s, 'r', { critique: 'P.\n[3i?] scelta', sha: SHA });
  assert.equal(fermo.outcome, 'stop');
  assert.equal(withCritique(fermo.state, 'r', { critique: 'Regge.', sha: SHA }).ok, false);
  // Dopo start la critica di un'altra istanza passa.
  const dopo = withCritique(withRequest(ok.state, 'r', { request: 'fai X', sha: ALTRO_SHA }), 'r', { critique: 'P.\n[2i] ora lo vedo', sha: ALTRO_SHA });
  assert.equal(dopo.ok, true);
  assert.equal(dopo.outcome, 'fix');
});

test('#561 giro 3: quando il lavoro si ferma i bilanci si azzerano (come sul server), la storia resta', () => {
  let s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  s.r.counts = { count2: 5, count1: 2 }; // finiti i bilanci sotto, il sesto 3 non ha con cosa pagare (D88)
  for (let i = 0; i < 5; i++) {
    const r = withCritique(s, 'r', { critique: `P.\n[3i] rotto ${i}`, sha: SHA });
    assert.equal(r.outcome, 'fix', `giro ${i}`);
    s = withRequest(withFixed(r.state, 'r', { report: 'ok', sha: ALTRO_SHA }).state, 'r', { request: 'fai X', sha: ALTRO_SHA });
  }
  const sesto = withCritique(s, 'r', { critique: 'P.\n[3i] rotto 6', sha: ALTRO_SHA });
  assert.equal(sesto.outcome, 'stop');
  assert.deepEqual(sesto.state.r.counts, {});
  assert.equal(sesto.state.r.rounds.length, 6, 'la storia dei giri resta');
  // L'owner decide, il lavoro si rifà: il primo [3i] si corregge, non ferma.
  const rifatto = withCritique(withRequest(sesto.state, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: 'P.\n[3i] rotto 7', sha: SHA });
  assert.equal(rifatto.outcome, 'fix');
  assert.equal(historyFromRounds(rifatto.state.r.rounds).length, 7);
});

test('#561 giro 3: «[4] gravissimo» a inizio riga non è un pass silenzioso', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: 'Provato.\n[4] gravissimo', sha: SHA });
  assert.equal(r.ok, false);
  assert.match(r.reason, /\[4\] gravissimo/);
  assert.equal(checkVerdict(r.state.r, SHA).ok, false);
});

test('#561 giro 4: «[2]» senza testo è respinto, non un pass; il riassunto può citare un livello in mezzo alla frase', () => {
  const s = withRequest({}, 'r', { request: 'x', sha: SHA });
  const vuoto = withCritique(s, 'r', { critique: 'Provato: regge quasi tutto.\n[2i]', sha: SHA });
  assert.equal(vuoto.ok, false);
  assert.match(vuoto.reason, /rilievo senza testo/);
  // E senza la sede si dice cosa manca: un «[2]» non vale interno in silenzio.
  const senzaSede = withCritique(s, 'r', { critique: 'Provato: regge quasi tutto.\n[2] il pulsante non salva', sha: SHA });
  assert.equal(senzaSede.ok, false);
  assert.match(senzaSede.reason, /manca la sede/);
  // Dal 2026-09-07 (#565, decisione dell'owner) le quadre col livello dentro
  // sono sempre un rilievo: nel riassunto il livello si cita a parole.
  const conQuadre = withCritique(s, 'r', { critique: 'Provato il caso [2i?] del giro prima: chiuso.', sha: SHA });
  assert.equal(conQuadre.ok, false);
  const aParole = withCritique(s, 'r', { critique: 'Provato il caso di livello 2 del giro prima: chiuso, e testi lunghi.', sha: SHA });
  assert.equal(aParole.ok, true);
  assert.equal(aParole.outcome, 'pass');
});

// ── Un modo solo per promuovere, uno solo per bocciare (#565) ────────────────────
//
// Un «pass» con dentro una riga di livello 2 vale il testo: lo stato diventa
// «sta correggendo» e la risposta deve dirlo, con la fase 2, come farebbe
// `critica`. Prima stampava «il lavoro torna a chi l'ha fatto» e la fase 2
// non usciva mai: start e critica respinti, e l'unica uscita era «corretto».
import { execFileSync as _exec } from 'node:child_process';
import { writeFileSync as _write } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
const _ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

function depositoUsaEGetta() {
  const casa = cartellaTemporanea('filo-vl-cli-');
  const g = (...a) => _exec('git', a, { cwd: casa, encoding: 'utf8' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  _write(resolve(casa, '.gitignore'), '.claude/\n', 'utf8');
  _write(resolve(casa, 'a.txt'), 'x', 'utf8');
  g('add', '-A'); g('commit', '-qm', 'init'); g('checkout', '-q', '-b', 'claude/prova');
  return casa;
}
// Una motivazione vera: sotto gli 80 caratteri il CLI la respinge, e con
// ragione (una verifica di due parole non è una verifica).
const LUNGA_FIX = 'Provato inserimento, tasto destro, tema scuro e finestra stretta: il resto regge bene.\n[2i] rotto';
function vl(casa, ...args) {
  if (args[0] === 'critica') faiLaLettura(casa);
  try {
    return { code: 0, out: _exec(process.execPath, [resolve(_ROOT, 'scripts', 'verify-local.mjs'), ...args], { cwd: casa, encoding: 'utf8', env: { ...process.env, FILO_REPO_ROOT: casa }, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) { return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` }; }
}

test('CLI: «pass» e «fail» non registrano più niente, e dicono cosa usare', () => {
  const casa = depositoUsaEGetta();
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  for (const parola of ['pass', 'fail']) {
    const r = vl(casa, parola, 'prova');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /non ho toccato niente/);
    assert.match(r.out, /verify-local\.mjs critica/);
    // E soprattutto: niente verdetto scritto da una sonda.
    assert.match(vl(casa, 'status').out, /senza esito/, `«${parola}» non deve registrare niente`);
  }
});

test('CLI: anche la consegna della correzione vuole il suo motivo', () => {
  const casa = depositoUsaEGetta();
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  assert.equal(vl(casa, 'critica', LUNGA_FIX).code, 0);
  // Da questa porta esce un esito come dall'altra: senza motivo, niente.
  const corto = vl(casa, 'corretto', 'fatto');
  assert.equal(corto.code, 1, corto.out);
  assert.match(corto.out, /troppo corto \(5 caratteri/);
  assert.match(vl(casa, 'status').out, /giro di correzione aperto/, 'niente scritto');
});

test('CLI: un report di correzione a elenco puntato passa; la critica resta sulla regola di sempre', () => {
  const casa = depositoUsaEGetta();
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  const critica = vl(casa, 'critica', `- ${LUNGA_FIX}`);
  assert.equal(critica.code, 1, 'cosa accetta il verificatore non cambia');
  assert.match(critica.out, /Argomento non capito/);
  assert.equal(vl(casa, 'critica', LUNGA_FIX).code, 0);
  const REPORT = '- Corretto il pulsante che non salvava col titolo vuoto.\n- Lasciato stare il resto, che era già a posto.';
  const fermo = vl(casa, 'corretto', REPORT);
  assert.equal(fermo.code, 1, fermo.out);
  assert.match(fermo.out, /nessun commit nuovo dopo la critica/);
  _exec('git', ['commit', '-q', '--allow-empty', '-m', 'il pulsante resta com\'è: non è un difetto'], { cwd: casa });
  const r = vl(casa, 'corretto', REPORT);
  assert.doesNotMatch(r.out, /Argomento non capito/, r.out);
  assert.doesNotMatch(vl(casa, 'status').out, /giro di correzione aperto/, 'la consegna è arrivata');
});

test('CLI: una motivazione di due parole è respinta, sia per promuovere sia per bocciare', () => {
  const casa = depositoUsaEGetta();
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  const corta = vl(casa, 'critica', 'ok');
  assert.equal(corta.code, 1, corta.out);
  assert.match(corta.out, /troppo corta \(2 caratteri/, 'il rifiuto dice il numero');
  assert.match(vl(casa, 'status').out, /senza esito/, 'niente scritto');
  const cortaBoccia = vl(casa, 'critica', '[2i] rotto');
  assert.equal(cortaBoccia.code, 1, cortaBoccia.out);
  assert.match(vl(casa, 'status').out, /senza esito/);
  // Con la motivazione vera passa, e l'esito è quello del testo.
  const buona = vl(casa, 'critica', LUNGA_FIX);
  assert.equal(buona.code, 0, buona.out);
  assert.match(buona.out, /c'è da correggere/);
});

// ─── Tetto abbondante, niente taglio silenzioso (CLAUDE.md § Limiti) ────────
//
// Al giro 8 su #561 le critiche dei giri passati arrivavano mozzate a 4000
// caratteri, e i rilievi (in coda) sparivano dal brief del verificatore dopo.

test('una critica lunga entra INTERA nella storia; oltre il tetto è respinta col numero, non tagliata', async () => {
  const { MAX_CRITIQUE_BYTES, leggiCoda } = await import('../../scripts/verify-local.mjs');
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const riassunto = 'provato '.repeat(700); // ~5600 caratteri: sopra il vecchio taglio a 4000
  const lunga = withCritique(s, 'r', { critique: `${riassunto}\n[2i] LA PORTA ROSSA: il salvataggio non salva col titolo vuoto`, sha: SHA });
  assert.equal(lunga.outcome, 'fix');
  assert.match(lunga.state.r.critique, /LA PORTA ROSSA/, 'il rilievo in coda sopravvive: non si taglia');
  const troppa = withCritique(s, 'r', { critique: `${'x'.repeat(MAX_CRITIQUE_BYTES + 1)}\n[2i] rotto`, sha: SHA });
  assert.equal(troppa.ok, false);
  assert.match(troppa.reason, /troppo lunga/);
  assert.match(troppa.reason, new RegExp(String(MAX_CRITIQUE_BYTES)), 'il rifiuto dice il tetto');
  assert.equal(troppa.state.r.verdict, undefined, 'respinta: niente scritto');
  assert.equal(typeof leggiCoda, 'function');
});

test('il tetto della critica conta i byte: in cirillico e in giapponese la stessa cifra non vale di più (#1333)', async () => {
  const { MAX_CRITIQUE_BYTES } = await import('../../scripts/verify-local.mjs');
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const coda = '\n[2i] rotto';
  for (const [lingua, lettera, byte] of [['cirillico', 'я', 2], ['giapponese', 'あ', 3], ['emoji', '😀', 4]]) {
    // Sotto il tetto in caratteri, sopra quello in byte: prima passava e valeva tre volte tanto.
    const sopra = lettera.repeat(Math.floor(MAX_CRITIQUE_BYTES / byte) + 1);
    const r = withCritique(s, 'r', { critique: `${sopra}${coda}`, sha: SHA });
    assert.equal(r.ok, false, `${lingua}: oltre i byte del tetto doveva essere respinta`);
    assert.match(r.reason, /troppo lunga: \d+ byte, il massimo è 12000/);
    assert.equal(r.state.r.verdict, undefined, `${lingua}: respinta, non tagliata a metà carattere`);
    const dentro = lettera.repeat(Math.floor((MAX_CRITIQUE_BYTES - coda.length) / byte) - 1);
    const ok = withCritique(s, 'r', { critique: `${dentro}${coda}`, sha: SHA });
    assert.equal(ok.outcome, 'fix', `${lingua}: dentro il tetto passa intera`);
    assert.ok(ok.state.r.critique.includes(dentro), `${lingua}: la critica resta intera`);
  }
});

// ─── #256 sulla strada locale: la critica non si registra con file non registrati ───
//
// Il salvataggio automatico committa DOPO, la punta si sposta e la chiusura
// respinge il pass come dato su un'altra versione: tutta la verifica da
// rifare. La strada delle routine rifiutava già prima; questa no.

test('#256 locale: con file non registrati la critica è respinta con l\'elenco, e niente viene scritto', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  const r = withCritique(s, 'r', { critique: 'Provato tutto: funziona.', sha: SHA, dirtyFiles: ['tests/verify-tmp.spec.mjs'] });
  assert.equal(r.ok, false);
  assert.match(r.reason, /tests\/verify-tmp\.spec\.mjs/, 'l\'elenco dice quale file');
  assert.match(r.reason, /git add -A && git commit/, 'e come si arriva al commit');
  assert.equal(r.state.r.verdict, undefined, 'niente pass registrato');
  assert.equal(checkVerdict(r.state.r, SHA).ok, false);
  // Vale anche per una bocciatura: il commit della pulizia passerebbe poi per una correzione.
  const boccia = withCritique(s, 'r', { critique: '[2i] rotto', sha: SHA, dirtyFiles: ['tests/x.spec.mjs'] });
  assert.equal(boccia.ok, false);
  assert.equal(boccia.state.r.verdict, undefined);
  // Con la directory pulita la stessa critica passa.
  const pulita = withCritique(s, 'r', { critique: 'Provato tutto: funziona.', sha: SHA, dirtyFiles: [] });
  assert.equal(pulita.ok, true);
  assert.equal(pulita.outcome, 'pass');
});

test('#256 locale (CLI): una spec cancellata dalla shell ma non committata ferma «critica»; committata, la critica passa sul commit nuovo', () => {
  const base = cartellaTemporanea('filo-verify-256-');
  sandbox.push(base);
  const work = resolve(base, 'work');
  mkdirSync(work);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['config', 'user.email', 't@t']);
  g(work, ['config', 'user.name', 't']);
  writeFileSync(resolve(work, 'base.txt'), 'base\n', 'utf8');
  // Come nel repo vero: i marcatori di sessione sotto .claude/ sono ignorati.
  writeFileSync(resolve(work, '.gitignore'), '.claude/\n', 'utf8');
  g(work, ['add', '-A']);
  g(work, ['commit', '-q', '-m', 'base']);
  g(work, ['checkout', '-q', '-b', 'claude/prova']);
  // Il salvataggio automatico ha già committato la spec temporanea della verifica…
  writeFileSync(resolve(work, 'verify-tmp.spec.mjs'), 'spec\n', 'utf8');
  g(work, ['add', '-A']);
  g(work, ['commit', '-q', '-m', 'auto: verify-tmp.spec.mjs']);
  const start = spawnSync(process.execPath, [VERIFY, 'start', 'richiesta di prova'], { env: { ...process.env, FILO_REPO_ROOT: work }, encoding: 'utf8' });
  assert.equal(start.status, 0, start.stderr);
  // …e chi verifica la toglie dalla shell, senza commit.
  rmSync(resolve(work, 'verify-tmp.spec.mjs'));
  const critica = 'Provato tutto quanto con calma e nel dettaglio, come farebbe l\'owner: funziona, nessun rilievo da segnalare.';
  const sporca = spawnSync(process.execPath, [VERIFY, 'critica', critica], { env: { ...process.env, FILO_REPO_ROOT: work }, encoding: 'utf8' });
  assert.equal(sporca.status, 1, 'con la directory sporca la critica non si registra');
  assert.match(String(sporca.stderr), /verify-tmp\.spec\.mjs/, 'e dice quale file');
  const status1 = spawnSync(process.execPath, [VERIFY, 'status'], { env: { ...process.env, FILO_REPO_ROOT: work }, encoding: 'utf8' });
  assert.match(String(status1.stdout), /senza esito/, 'nessun pass registrato');
  // Committata la pulizia, la stessa critica passa, e vale per il commit nuovo.
  g(work, ['add', '-A']);
  g(work, ['commit', '-q', '-m', 'verifica: pulizia']);
  faiLaLettura(work);
  const pulita = spawnSync(process.execPath, [VERIFY, 'critica', critica], { env: { ...process.env, FILO_REPO_ROOT: work }, encoding: 'utf8' });
  assert.equal(pulita.status, 0, pulita.stderr);
  assert.match(String(pulita.stdout), /Si può pubblicare/);
  const status2 = spawnSync(process.execPath, [VERIFY, 'status'], { env: { ...process.env, FILO_REPO_ROOT: work }, encoding: 'utf8' });
  assert.equal(status2.status, 0, 'il pass vale per il commit su cui è stato dato');
});

test('quando il testo in coda manca, il messaggio non tace', () => {
  const base = { findings: [{ level: 2, text: 'rotto' }], derived: [], budgets: {}, branch: 'r' };
  const conFile = codaText({ ...base, instructions: 'ISTRUZIONI SEGRETE DELL\'OWNER' });
  assert.match(conFile, /ISTRUZIONI SEGRETE DELL'OWNER/);
  assert.match(conFile, /\[2i\] rotto/);
  const senza = codaText(base);
  assert.match(senza, /CODA-GIRO-LOCALE\.md/, 'dice dove doveva essere il file');
  assert.match(senza, /verify-local\.mjs corretto/, 'e come si consegna comunque');
  assert.ok(!/ISTRUZIONI SEGRETE/.test(senza), 'il testo delle istruzioni non vive nello strumento');
});

// ─── Giro 10 su #561: la fase 2 persa si rilegge; il pass dice se si può pubblicare davvero ───

test('#561 giro 10: la STESSA critica rimandata a correzione in sospeso ridà la stessa risposta senza scrivere né ripagare; un\'altra è respinta', () => {
  let s = withRequest({}, 'b', { request: 'X', sha: SHA });
  const testo = 'Provato.\n[2i] rotto\n[1i] raro';
  const prima = withCritique(s, 'b', { critique: testo, sha: SHA });
  assert.equal(prima.outcome, 'fix');
  s = prima.state;
  const snap = JSON.stringify(s);
  const ridata = withCritique(s, 'b', { critique: testo, sha: SHA });
  assert.equal(ridata.ok, true);
  assert.equal(ridata.replayed, true);
  assert.equal(ridata.outcome, 'fix');
  assert.deepEqual(ridata.decision.fix.map((f) => f.level), [2, 1]);
  assert.equal(ridata.decision.budgets.cap2.left, 4, 'i bilanci della fase 2 sono quelli del giro');
  assert.equal(JSON.stringify(ridata.state), snap, 'niente scritto');
  // La barra-n letterale è la stessa critica.
  assert.equal(withCritique(s, 'b', { critique: 'Provato.\n[2i] rotto\n[1i] raro', sha: SHA }).replayed, true);
  // Un testo diverso non è un replay; lo stesso testo dopo un commit della correzione, o a file ancora aperti, sì (#565).
  assert.equal(withCritique(s, 'b', { critique: 'Provato.\n[2i] rotto in un altro modo', sha: SHA }).ok, false);
  const oltre = withCritique(s, 'b', { critique: testo, sha: ALTRO_SHA, dirtyFiles: ['src/x.js'] });
  assert.equal(oltre.replayed, true);
  assert.deepEqual(oltre.decision.fix.map((f) => f.level), [2, 1]);
  assert.equal(JSON.stringify(oltre.state), snap, 'niente scritto');
  // La riga che lo strumento mette davanti alla critica cambia col diff: non è un altro testo.
  const riga = 'Prove dei giri passati cambiate o tolte da questa verifica: tests/verifica/1/a.spec.mjs (cambiata).';
  assert.equal(withCritique(s, 'b', { critique: `${riga}\n${testo}`, sha: ALTRO_SHA }).replayed, true);
  // Consegnata la correzione, la stessa critica non si ridà più.
  const dopo = withFixed(s, 'b', { report: 'ok', sha: ALTRO_SHA }).state;
  assert.equal(withCritique(dopo, 'b', { critique: testo, sha: SHA }).ok, false);
  // E una seconda consegna dice che è già stata consegnata, non «prima la critica».
  const bis = withFixed(dopo, 'b', { report: 'ancora', sha: ALTRO_SHA });
  assert.equal(bis.ok, false);
  assert.match(bis.reason, /già stata consegnata/);
  assert.doesNotMatch(bis.reason, /prima la critica/);
});

test('CLI giro 10: la risposta persa si rilegge (stessa critica, o status); un pass con modifiche non salvate non dice «Si può pubblicare»', () => {
  const casa = depositoUsaEGetta();
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  const testo = LUNGA_FIX;
  assert.match(vl(casa, 'critica', testo).out, /c'è da correggere/);
  const st = vl(casa, 'status');
  assert.match(st.out, /giro di correzione aperto/);
  assert.match(st.out, /\[2i\] rotto/, 'status elenca i rilievi in sospeso');
  const ridata = vl(casa, 'critica', testo);
  assert.equal(ridata.code, 0, ridata.out);
  assert.match(ridata.out, /ristampo la fase 2/);
  assert.match(ridata.out, /Rilievi da correggere in questo giro[\s\S]*\[2i\] rotto/);
  assert.match(ridata.out, /cap2: 4 giri residui su 5/, 'il giro non si ripaga');
  // Anche dopo il primo commit della correzione, con un file ancora aperto (#565).
  _write(resolve(casa, 'a.txt'), 'metà correzione', 'utf8');
  _exec('git', ['commit', '-qam', 'metà'], { cwd: casa });
  _write(resolve(casa, 'a.txt'), 'ancora aperto', 'utf8');
  const tardi = vl(casa, 'critica', testo);
  assert.equal(tardi.code, 0, tardi.out);
  assert.match(tardi.out, /Rilievi da correggere in questo giro[\s\S]*\[2i\] rotto/);
  _exec('git', ['checkout', '-q', '--', '.'], { cwd: casa });
  const altra = vl(casa, 'critica', LUNGA_FIX.replace('rotto', 'rotto diversamente'));
  assert.equal(altra.code, 1);
  assert.match(altra.out, /già registrata/);
  // Pass su un albero sporco: NON si registra (#256 sulla strada locale — il
  // salvataggio automatico committerebbe dopo, la punta si sposterebbe e la
  // chiusura respingerebbe il pass). Si dice quale file, e niente resta scritto.
  _exec('git', ['checkout', '-q', '-b', 'claude/sporco'], { cwd: casa });
  assert.equal(vl(casa, 'start', 'richiesta').code, 0);
  _write(resolve(casa, 'a.txt'), 'modifica non salvata', 'utf8');
  const p = vl(casa, 'critica', 'Provato inserimento, tasto destro, tema scuro e finestra stretta: regge tutto quanto.');
  assert.equal(p.code, 1, p.out);
  assert.match(p.out, /file non registrati/);
  assert.match(p.out, /a\.txt/, 'dice quale file');
  assert.doesNotMatch(p.out, /verifica superata/);
  assert.match(vl(casa, 'status').out, /senza esito/, 'nessun pass registrato');
});

// ─── I bilanci si leggono dal server (decisione dell'owner, 2026-09-16) ──────

// `config/routines` da oggi si rilegge da una copia su file valida un minuto,
// condivisa con dispatch (#680). Ogni prova qui sotto vuole la lettura VERA:
// una cartella sua per chiamata, o risponderebbe quello che ha letto la prova
// prima — o, peggio, un'esecuzione di ieri.
const leggiBilanci = (o) => leggiBilanciDalServer({ copiaDir: cartellaTemporanea('bilanci-copia-'), ...o });

test('leggiBilanciDalServer: i tre numeri dal documento Firestore, col token dell\'owner; fixInstructions se c\'è; un cap0 rimasto si ignora', async () => {
  const chiamate = [];
  const fetchImpl = async (url, opts) => {
    chiamate.push({ url, auth: opts.headers.Authorization });
    return { ok: true, status: 200, json: async () => ({ fields: { cap3: { integerValue: '5' }, cap2: { integerValue: '10' }, cap1: { integerValue: '1' }, cap0: { integerValue: '4' }, fixInstructions: { stringValue: 'TESTO' } } }) };
  };
  const caps = await leggiBilanci({ fetchImpl, env: { FILO_ADMIN_ID_TOKEN: 'tok' } });
  assert.deepEqual(caps, { cap3: 5, cap2: 10, cap1: 1, fixInstructions: 'TESTO', parteLocale: 'catena' });
  assert.equal(chiamate.length, 1);
  assert.match(chiamate[0].url, /config\/routines/);
  assert.equal(chiamate[0].auth, 'Bearer tok');
  assert.equal(bilanciText(caps), 'Bilanci del giro (dal server, config/routines): cap3 5 · cap2 10 · cap1 1');
  // Anche un doubleValue o una stringa numerica valgono; vuoto e parole no.
  assert.equal(numeroFirestore({ doubleValue: 3 }), 3);
  assert.equal(numeroFirestore({ stringValue: '4' }), 4);
  assert.ok(Number.isNaN(numeroFirestore({ stringValue: '' })));
  assert.ok(Number.isNaN(numeroFirestore({ stringValue: 'due' })));
  assert.ok(Number.isNaN(numeroFirestore(undefined)));
});

test('config/routines si rilegge una volta al minuto, non a ogni invocazione — e mai senza il token dell\'owner', async () => {
  // Lo stesso documento lo leggevano dispatch e verify-local a ogni
  // invocazione: decine di letture per sessione, per nove sessioni (#680).
  const dir = cartellaTemporanea('bilanci-riuso-');
  const t0 = 1_700_000_000_000;
  let chiamate = 0;
  const fetchImpl = async () => {
    chiamate += 1;
    return { ok: true, status: 200, json: async () => ({ fields: { cap3: { integerValue: '5' }, cap2: { integerValue: '5' }, cap1: { integerValue: '2' } } }) };
  };
  const leggi = (now) => leggiBilanciDalServer({ fetchImpl, env: { FILO_ADMIN_ID_TOKEN: 'tok' }, copiaDir: dir, now });

  assert.equal((await leggi(t0)).cap3, 5);
  assert.equal((await leggi(t0 + 30_000)).cap1, 2);
  assert.equal(chiamate, 1, 'la seconda invocazione ha ripagato la stessa lettura');
  await leggi(t0 + 61_000);
  assert.equal(chiamate, 2, 'oltre il minuto si rilegge: un bilancio che l\'owner ha appena cambiato deve arrivare');

  // La copia è fresca, ma i bilanci sono dell'owner: senza il suo token non si
  // tira avanti con dei numeri trovati in giro.
  await assert.rejects(
    () => leggiBilanciDalServer({ fetchImpl, env: {}, trovaRefresh: () => null, copiaDir: dir, now: t0 + 61_500 }),
    (e) => e.message === SENZA_TOKEN_MSG,
  );
});

test('leggiBilanciDalServer: senza token, senza documento o senza uno dei tre numeri si FERMA e dice cosa manca — mai un default', async () => {
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: async () => { throw new Error('non deve chiamare'); }, env: {}, trovaRefresh: () => null }),
    (e) => e.message === SENZA_TOKEN_MSG && /FILO_ADMIN_REFRESH_TOKEN/.test(e.message) && /tests\/agent\/\.env/.test(e.message) && /admin-login/.test(e.message),
  );
  const conCampi = (fields) => async () => ({ ok: true, status: 200, json: async () => ({ fields }) });
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: conCampi({ cap3: { integerValue: '5' }, cap2: { integerValue: '10' }, cap0: { integerValue: '0' } }), env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /non ha cap1: l'owner li imposta in Gestione → Automazioni/,
    'un cap0 rimasto dalla scala vecchia non sostituisce il cap1',
  );
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: conCampi({ cap3: { integerValue: '5' }, cap2: { stringValue: '' }, cap1: { integerValue: '1' } }), env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /non ha cap2:/,
  );
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: conCampi({ cap2: { integerValue: '10' }, cap1: { integerValue: '1' } }), env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /non ha cap3/,
    'un documento di prima della separazione dei bilanci: manca il bilancio dei 3, e lo dice',
  );
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: async () => ({ ok: false, status: 404, text: async () => '' }), env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /config\/routines non esiste sul server/,
  );
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: async () => ({ ok: false, status: 403, text: async () => 'PERMISSION_DENIED' }), env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /HTTP 403.*PERMISSION_DENIED/,
  );
  await assert.rejects(
    () => leggiBilanci({ fetchImpl: async () => { throw new Error('ECONNREFUSED'); }, env: { FILO_ADMIN_ID_TOKEN: 't' } }),
    /rete.*ECONNREFUSED/,
  );
});

test('withCritique senza i bilanci lancia: non c\'è un default con cui rimpiazzarli', () => {
  const s = withRequest({}, 'r', { request: 'fai X', sha: SHA });
  assert.throws(() => withCritiqueRaw(s, 'r', { critique: LUNGA_FIX, sha: SHA }), /senza i bilanci cap3, cap2, cap1\b(?!, cap0)/);
  assert.throws(() => withCritiqueRaw(s, 'r', { critique: LUNGA_FIX, sha: SHA, caps: { cap3: 5, cap2: 5, cap0: 0 } }), /senza i bilanci cap1\b/);
  assert.equal(withCritiqueRaw(s, 'r', { critique: LUNGA_FIX, sha: SHA, caps: { cap3: 5, cap2: 5, cap1: 2 } }).ok, true, 'senza cap0 non manca niente');
});

test('CLI: né status né start mettono i bilanci davanti a chi verifica; con un server irraggiungibile o un documento incompleto si fermano con l\'errore', async () => {
  const casa = depositoUsaEGetta();
  // `status` è il primo comando che prova chi verifica: legge il documento del
  // server (così un token mancante si scopre subito) ma i numeri non li mostra
  // — sapere quanti giri restano per un livello orienta il livello.
  const st = vl(casa, 'status');
  assert.equal(st.code === 0 || st.code === 1, true, st.out);
  assert.deepEqual(spieNelTesto(st.out), [], 'spie di tests/helpers/formule-vietate.mjs nella stampa dello stato');
  assert.match(st.out, /Server raggiunto/);
  const start = vl(casa, 'start', 'richiesta di prova');
  assert.equal(start.code, 0, start.out);
  // Il compito consegnato a chi verifica (l'uscita normale) NON porta i
  // bilanci: sapere prima quanti giri restano orienta il livello che scrive.
  assert.deepEqual(spieNelTesto(start.out), [], 'spie di tests/helpers/formule-vietate.mjs nel compito di avvio');
  // Un giro con la critica: i bilanci residui sono quelli del server (5 → 4).
  const cr = vl(casa, 'critica', LUNGA_FIX);
  assert.equal(cr.code, 0, cr.out);
  assert.match(cr.out, /cap2: 4 giri residui su 5/);

  // Server irraggiungibile: errore evidente, uscita 1, niente scritto.
  const spento = { ...process.env, FILO_ROUTINE_CONFIG_URL: 'http://127.0.0.1:1/config/routines' };
  const giu = spawnSync(process.execPath, [resolve(_ROOT, 'scripts', 'verify-local.mjs'), 'status'], { cwd: casa, encoding: 'utf8', env: { ...spento, FILO_REPO_ROOT: casa } });
  assert.equal(giu.status, 1);
  assert.match(giu.stderr, /BILANCI DEL GIRO NON LETTI DAL SERVER — mi fermo/);
  assert.match(giu.stderr, /rete/);

  // Documento senza cap1: si ferma e dice quale manca, anche su critica.
  const parziale = await fintoConfigRoutines({ FINTO_CAPS: JSON.stringify({ cap3: 5, cap2: 5 }) });
  try {
    const env = { ...process.env, FILO_ROUTINE_CONFIG_URL: parziale.url, FILO_REPO_ROOT: casa };
    const r = spawnSync(process.execPath, [resolve(_ROOT, 'scripts', 'verify-local.mjs'), 'critica', LUNGA_FIX], { cwd: casa, encoding: 'utf8', env });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /non ha cap1/);
    assert.match(r.stderr, /Gestione → Automazioni/);
  } finally { parziale.kill(); }

});

test('la coda locale è il testo del server più le sole differenze locali', async () => {
  const { codaDalServer } = await import('../../scripts/verify-local.mjs');
  assert.equal(codaDalServer(''), '', 'senza testo dal server non si inventa niente: decide il ripiego');
  assert.equal(codaDalServer('   '), '');
  const t = codaDalServer('FASE 2 — il testo del server.\n8. Consegna: node scripts/dispatch.mjs --record-fixed <id>');
  assert.ok(t.startsWith('FASE 2 — il testo del server.'), 'il testo del server arriva intero e per primo');
  assert.match(t, /IN LOCALE/);
  assert.match(t, /verify-local\.mjs corretto/, 'la consegna locale è detta per esteso');
  assert.match(t, /non c'è un biglietto/);
  const coda = codaText({ findings: [{ level: 2, text: 'rotto' }], derived: [], budgets: {}, branch: 'claude/x', instructions: t });
  assert.match(coda, /FASE 2 — il testo del server\./);
  assert.match(coda, /verify-local\.mjs corretto/);
});

// ─── Giro stretto: dopo una correzione, la verifica controlla la chiusura ────

// Un giro locale non ha la classe della consegna: segue quella dell'irreparabile (#2506), il vecchio interruttore no.
test('giro stretto: la parte della classe irreparabile si legge coi bilanci; assente o storta vale la catena', async () => {
  const conCampi = (extra) => async () => ({ ok: true, status: 200, json: async () => ({ fields: { cap3: { integerValue: '5' }, cap2: { integerValue: '5' }, cap1: { integerValue: '2' }, ...extra } }) });
  const leggi = (extra) => leggiBilanci({ fetchImpl: conCampi(extra), env: { FILO_ADMIN_ID_TOKEN: 't' } });
  const classi = (parte) => ({ classiVerifica: { mapValue: { fields: { irreparabile: { mapValue: { fields: { parte } } } } } } });
  assert.equal((await leggi({})).parteLocale, 'catena', 'campo assente = la partenza');
  assert.equal((await leggi({ giroStretto: { booleanValue: true } })).parteLocale, 'catena', 'il vecchio interruttore non conta più');
  assert.equal((await leggi(classi({ stringValue: 'tutto' }))).parteLocale, 'catena', 'un valore storto non accorcia la verifica');
  assert.equal((await leggi(classi({ stringValue: 'verifica' }))).parteLocale, 'verifica');
});

test('giro stretto: il perimetro nasce dalla correzione consegnata e vale solo per la verifica subito dopo', () => {
  const giro = withCritique(withRequest({}, 'r', { request: 'fai X', sha: SHA }), 'r', { critique: 'Provato.\n[2i] Salva non salva col titolo vuoto\n[1i?] bordo caldo o freddo', sha: SHA });
  const corretto = withFixed(giro.state, 'r', { report: 'corretto il salvataggio', sha: ALTRO_SHA });
  assert.equal(corretto.outcome, 'fixed');
  const dopo = withRequest(corretto.state, 'r', { request: 'fai X', sha: ALTRO_SHA });
  assert.equal(dopo.r.chiusura.shaPrima, SHA, 'lo sha di prima è quello della critica');
  assert.deepEqual(dopo.r.chiusura.rilievi.map((f) => f.level), [2], 'solo i rilievi che il giro doveva correggere');
  const stretto = { parteLocale: 'verifica' };
  assert.equal(ambitoLocale(stretto, dopo.r), 'chiusura');
  assert.equal(ambitoLocale({ parteLocale: 'catena' }, dopo.r), 'pieno', 'la catena = verifica piena');
  assert.equal(ambitoLocale({}, dopo.r), 'pieno', 'parte assente = verifica piena');
  // Uno start rilanciato (verificatore morto a metà) resta di chiusura.
  assert.equal(ambitoLocale(stretto, withRequest(dopo, 'r', { request: 'fai X', sha: ALTRO_SHA }).r), 'chiusura');
  // Al primo giro, e dopo un pass, non c'è niente da chiudere: in locale il mandato corto non c'è, si verifica tutto.
  assert.equal(ambitoLocale(stretto, withRequest({}, 'r', { request: 'fai X', sha: SHA }).r), 'pieno');
  const passato = withCritique(dopo, 'r', { critique: 'Provato tutto il perimetro: regge.', sha: ALTRO_SHA });
  assert.equal(passato.outcome, 'pass');
  assert.equal(ambitoLocale(stretto, withRequest(passato.state, 'r', { request: 'fai X', sha: ALTRO_SHA }).r), 'pieno');
});

test('giro stretto: il compito consegna il testo di chiusura col perimetro leggibile; il giro pieno resta com\'era', () => {
  const chiusura = buildVerifierBrief({
    request: 'fai X', branch: 'claude/x', recipe: readRecipe(_ROOT, 'chiusura'), history: [], scope: 'chiusura',
    perimetro: { rilievi: [{ level: 2, text: 'Salva non salva col titolo vuoto' }], shaPrima: 'abc1234' },
  });
  assert.match(chiusura, /controllo di chiusura/);
  assert.match(chiusura, /Perimetro di questo giro[\s\S]*\[2i\] Salva non salva col titolo vuoto/);
  assert.match(chiusura, /git diff abc1234\.\.HEAD/);
  assert.match(chiusura, /seconda eccezione/, 'il divieto del diff dichiara la sua eccezione');
  assert.deepEqual(spieNelTesto(chiusura), [], 'spie di tests/helpers/formule-vietate.mjs nel compito di chiusura');
  const pieno = buildVerifierBrief({ request: 'fai X', branch: 'claude/x', recipe: readRecipe(_ROOT), history: [] });
  assert.doesNotMatch(pieno, /Perimetro di questo giro|seconda eccezione|controllo di chiusura/);
  assert.match(pieno, /prova a far fallire la cosa chiesta/);
  // Uno scope storto non restringe niente.
  assert.equal(readRecipe(_ROOT, 'lampo'), readRecipe(_ROOT));
});

test('CLI giro stretto: dopo «corretto», start consegna la chiusura solo con la classe irreparabile alla parte «verifica»', async () => {
  const acceso = await fintoConfigRoutines({ FINTO_CAPS: JSON.stringify({ ...CAPS_TEST, classiVerifica: { irreparabile: { parte: 'verifica' } } }) });
  try {
    const casa = depositoUsaEGetta();
    const env = { ...process.env, FILO_REPO_ROOT: casa, FILO_ROUTINE_CONFIG_URL: acceso.url };
    const lancia = (...args) => {
      if (args[0] === 'critica') faiLaLettura(casa);
      return spawnSync(process.execPath, [resolve(_ROOT, 'scripts', 'verify-local.mjs'), ...args], { cwd: casa, encoding: 'utf8', env });
    };
    const primo = lancia('start', 'richiesta di prova');
    assert.equal(primo.status, 0, primo.stderr);
    assert.doesNotMatch(primo.stdout, /Perimetro di questo giro/, 'il primo giro locale è pieno: il mandato corto vuole la tabella della consegna');
    assert.match(primo.stderr, /Ambito della verifica: pieno/);
    assert.equal(lancia('critica', LUNGA_FIX).status, 0);
    _write(resolve(casa, 'a.txt'), 'corretto', 'utf8');
    _exec('git', ['commit', '-qam', 'correzione'], { cwd: casa, encoding: 'utf8' });
    const consegna = lancia('corretto', 'Corretto il difetto segnalato: ora il salvataggio parte anche col titolo vuoto, provato a mano.');
    assert.equal(consegna.status, 0, consegna.stderr);
    const secondo = lancia('start');
    assert.equal(secondo.status, 0, secondo.stderr);
    assert.match(secondo.stdout, /Perimetro di questo giro[\s\S]*\[2i\] rotto/);
    assert.match(secondo.stderr, /Ambito della verifica: chiusura/);
    // Stesso stato, la catena di partenza (il server di tutto il file): pieno.
    const spento = vl(casa, 'start');
    assert.equal(spento.code, 0, spento.out);
    assert.doesNotMatch(spento.out, /Perimetro di questo giro/);
  } finally { acceso.kill(); }
});

test('giro stretto dopo un riallineamento a main: il diff della chiusura resta la sola correzione', async () => {
  const { shaPrimaAllineato } = await import('../../scripts/verify-local.mjs');
  const { work } = scenario({ conflitto: false });
  const partenza = g(work, ['rev-parse', 'HEAD']); // la critica è stata registrata qui
  writeFileSync(resolve(work, 'correzione.txt'), 'corretto\n', 'utf8');
  g(work, ['add', '-A']);
  g(work, ['commit', '-q', '-m', 'correzione']);
  g(work, ['fetch', '-q', 'origin', 'main']);
  g(work, ['rebase', '-q', 'origin/main']);
  const nomi = (da) => g(work, ['diff', '--name-only', `${da}..HEAD`]).split('\n').filter(Boolean).sort();
  assert.deepEqual(nomi(partenza), ['correzione.txt', 'principale.txt'], 'dal commit vecchio il diff porta dentro anche main');
  const adesso = shaPrimaAllineato(partenza, work);
  assert.ok(adesso && adesso !== partenza, 'il gemello del commit di partenza si ritrova nel ramo riscritto');
  assert.deepEqual(nomi(adesso), ['correzione.txt']);
  assert.equal(shaPrimaAllineato(adesso, work), adesso, 'un commit che è già nel ramo resta quello');
  assert.equal(shaPrimaAllineato('non-uno-sha', work), '');
  assert.equal(shaPrimaAllineato('', work), '');
});

test('la coda locale dice che fermare il lavoro da lì non si può, e cosa fare al suo posto', async () => {
  const { codaDalServer } = await import('../../scripts/verify-local.mjs');
  const t = codaDalServer('FASE 2 — il testo del server.');
  assert.match(t, /non c'è `--segnala`, quindi qui una segnalazione non ferma niente da sola/);
  assert.match(t, /PER PRIMO nel report/);
  assert.match(t, /fermare il lavoro/);
});
