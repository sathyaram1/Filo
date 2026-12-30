// Il verdetto di verify-local con un ramo omonimo nel checkout del server (#1062): lo sha verificato è una coppia,
// `corretto` vede i commit di tutti e due i rami, un server mosso dopo il verdetto lo fa decadere, e server:fondi
// fonde solo lo sha verificato. Logica pura e poi i comandi veri su due repo usa-e-getta, app e server affiancati.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';
import { avviaConfigRoutinesFinto } from '../helpers/server-finto.mjs';
import {
  checkoutDelRamo, confrontaServer, soloFusioniPulite, statoRamoServer, testoServerMossoDallAvvio,
} from '../../scripts/lib/ramo-server.mjs';
import { perimetroNote } from '../../scripts/lib/verifier-scope.mjs';
import { sessione } from '../../scripts/owner-feedback.mjs';
import { PULITO } from '../helpers/bigliettoFinto.mjs';
import { faiLaLettura } from '../helpers/letturaDiff.mjs';

// Una sessione col biglietto pulito: la nota su un fidato da una sessione sporca ha le sue prove in notaTogliFiducia.test.mjs.
sessione.biglietto = async () => PULITO;

const VL = await import('../../scripts/verify-local.mjs');
const CAPS = { cap3: 5, cap2: 5, cap1: 2 };
const A = 'a'.repeat(40);
const S1 = '1'.repeat(40);
const S2 = '2'.repeat(40);
const ora = (o) => ({ ramo: 'claude/x', sha: S1, sporchi: [], dentroMain: false, verificatoInMain: false, soloFusioniDiMain: false, ...o });

test('confrontaServer: regge solo lo stesso server, o quello che non aggiunge niente a main', () => {
  const v = { ramo: 'claude/x', sha: S1 };
  assert.deepEqual(confrontaServer(v, ora()), { ok: true, sha: S1 });
  assert.equal(confrontaServer(null, null).ok, true, 'niente server, niente da confrontare');
  assert.equal(confrontaServer(null, ora({ sha: '' })).ok, true);
  assert.equal(confrontaServer(null, ora({ dentroMain: true })).ok, true, 'un ramo omonimo già tutto su main non porta niente');
  assert.equal(confrontaServer(v, ora({ sha: '', verificatoInMain: true })).ok, true, 'fuso e cancellato: lo sha verificato è su main');
  assert.equal(confrontaServer(v, ora({ sha: S2, soloFusioniDiMain: true })).tollerato, true);
  const no = [
    [v, ora({ sha: S2 }), /si è mosso dopo la verifica \(11111111 → 22222222\)/],
    [null, ora(), /fuori da main del server che la verifica non comprendeva/],
    [v, null, /non trovo il checkout del server/],
    [v, ora({ sha: '' }), /non c'è più e quel commit non è su main/],
    [v, ora({ sporchi: [' M functions/index.js'], checkout: '/srv' }), /modifiche non salvate[\s\S]*functions\/index\.js/],
    [v, ora({ sha: S2, dentroMain: true }), /si è mosso/],
  ];
  for (const [a, b, motivo] of no) {
    const r = confrontaServer(a, b);
    assert.equal(r.ok, false, JSON.stringify([a, b]));
    assert.match(r.reason, motivo);
  }
});

test('checkVerdict: il pass decade se il server si muove, e chi non guarda il server non lo conferma', () => {
  const entry = { verdict: 'pass', sha: A, server: { ramo: 'claude/x', sha: S1 } };
  const ok = VL.checkVerdict(entry, A, false, null, ora());
  assert.equal(ok.ok, true);
  assert.match(ok.reason, /insieme al ramo del server claude\/x su 11111111/);
  assert.deepEqual(ok.server, { ramo: 'claude/x', sha: S1, tollerato: false });
  const mosso = VL.checkVerdict(entry, A, false, null, ora({ sha: S2 }));
  assert.equal(mosso.ok, false);
  assert.match(mosso.reason, /si è mosso dopo la verifica/);
  assert.equal(VL.checkVerdict(entry, A).ok, false, 'senza lo stato del server il verdetto che lo comprende non regge');
  // Un verdetto senza server, e un server che nel frattempo ha commit suoi: la verifica non li ha visti.
  assert.equal(VL.checkVerdict({ verdict: 'pass', sha: A }, A, false, null, ora()).ok, false);
  assert.equal(VL.checkVerdict({ verdict: 'pass', sha: A }, A, false, null, null).ok, true);
  assert.equal(VL.checkVerdict({ verdict: 'pass', sha: A }, A).ok, true, 'senza server la regola di sempre');
});

test('withCritique lega il verdetto al server; un server con modifiche non salvate respinge la critica', () => {
  const s = VL.withRequest({}, 'r', { request: 'fai X', sha: A, server: ora() });
  assert.deepEqual(s.r.requestedServer, { ramo: 'claude/x', sha: S1 });
  const pass = VL.withCritique(s, 'r', { critique: 'Provato tutto, app e server: funziona.', sha: A, caps: CAPS, server: ora() });
  assert.deepEqual(pass.state.r.server, { ramo: 'claude/x', sha: S1 });
  const fix = VL.withCritique(s, 'r', { critique: 'Provato.\n[2i] il server non salva', sha: A, caps: CAPS, server: ora() });
  assert.equal(fix.state.r.pending.serverSha, S1);
  const sporco = VL.withCritique(s, 'r', { critique: 'Provato tutto: funziona.', sha: A, caps: CAPS, server: ora({ sporchi: [' M a.js'], checkout: '/srv' }) });
  assert.equal(sporco.ok, false);
  assert.match(sporco.reason, /critica non registrata: nel checkout del server \(\/srv\)/);
  assert.equal(sporco.state.r.verdict, undefined);
});

test('withFixed: una correzione solo sul server è una correzione (#715), e il giro dopo sa da dove parte', () => {
  const s = VL.withRequest({}, 'r', { request: 'fai X', sha: A, server: ora() });
  const fix = VL.withCritique(s, 'r', { critique: 'Provato.\n[2i] il server non salva', sha: A, caps: CAPS, server: ora() });
  const soloServer = VL.withFixed(fix.state, 'r', { report: 'corretto il server', sha: A, server: ora({ sha: S2 }) });
  assert.equal(soloServer.outcome, 'fixed', 'senza #1062 qui usciva «verifica superata» col rilievo non corretto');
  assert.equal(soloServer.state.r.verdict, 'fixed');
  assert.deepEqual(soloServer.state.r.chiusura.shaPrimaServer, S1);
  assert.match(perimetroNote('chiusura', soloServer.state.r.chiusura), /ramo del server claude\/x: nel checkout di filo-security il diff è `git diff 1{40}\.\.claude\/x`/);
  const niente = VL.withFixed(fix.state, 'r', { report: 'niente', sha: A, server: ora() });
  assert.equal(niente.ok, false, 'nessun commit nuovo da nessuna parte: la consegna è respinta, come nelle routine');
  assert.match(niente.reason, /consegna non registrata/);
  const nato = VL.withFixed(VL.withCritique(VL.withRequest({}, 'r', { request: 'X', sha: A }), 'r', { critique: 'Provato.\n[2i] manca il server', sha: A, caps: CAPS }).state,
    'r', { report: 'aggiunto il server', sha: A, server: ora() });
  assert.equal(nato.outcome, 'fixed', 'un ramo del server nato con la correzione è un commit nuovo');
  assert.match(perimetroNote('chiusura', nato.state.r.chiusura), /è nato con la correzione: .*git diff origin\/main\.\.\.claude\/x/);
  const sporco = VL.withFixed(fix.state, 'r', { report: 'corretto', sha: A, server: ora({ sha: S2, sporchi: [' M a.js'], checkout: '/srv' }) });
  assert.equal(sporco.ok, false);
  assert.match(sporco.reason, /consegna non registrata: nel checkout del server/);
});

test('testoServerMossoDallAvvio, checkoutDelRamo e il nome del ramo nel perimetro', () => {
  assert.equal(testoServerMossoDallAvvio({ ramo: 'claude/x', sha: S1 }, ora()), '');
  assert.equal(testoServerMossoDallAvvio(null, null), '');
  assert.equal(testoServerMossoDallAvvio(null, ora({ dentroMain: true })), '', 'nato da main senza commit suoi');
  assert.match(testoServerMossoDallAvvio({ ramo: 'claude/x', sha: S1 }, ora({ sha: S2 })), /si è mosso \(11111111 → 22222222\)[\s\S]*riportalo a 11111111/);
  assert.match(testoServerMossoDallAvvio(null, ora()), /è comparso il ramo del server claude\/x/);
  const porcelain = 'worktree /a\nHEAD 1\nbranch refs/heads/main\n\nworktree /b c\nHEAD 2\nbranch refs/heads/claude/x\n';
  assert.equal(checkoutDelRamo(porcelain, 'claude/x'), '/b c');
  assert.equal(checkoutDelRamo(porcelain, 'claude/y'), '');
  assert.doesNotMatch(perimetroNote('chiusura', { rilievi: [], shaPrima: A, ramoServer: 'claude/x; rm -rf /', shaPrimaServer: S1 }), /rm -rf/);
});

// ─── I comandi veri: app in <base>/work, server in <base>/filo-security, come sulla macchina dell'owner ──────────

const VERIFY = fileURLToPath(new URL('../../scripts/verify-local.mjs', import.meta.url));
const RAMO = 'claude/prova';
const g = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const scrivi = (dir, file, testo) => { mkdirSync(resolve(dir, file, '..'), { recursive: true }); writeFileSync(resolve(dir, file), testo, 'utf8'); };
const commit = (dir, file, testo, msg) => { scrivi(dir, file, testo); g(dir, 'add', '-A'); g(dir, 'commit', '-q', '-m', msg); return g(dir, 'rev-parse', 'HEAD'); };
const identita = (dir) => { g(dir, 'config', 'user.email', 't@t'); g(dir, 'config', 'user.name', 't'); };

const FINTO = await (async () => {
  const srv = await avviaConfigRoutinesFinto({ FINTO_CAPS: JSON.stringify(CAPS) });
  process.on('exit', srv.kill);
  return srv.url;
})();

function scenario() {
  const base = cartellaTemporanea('filo-ramo-server-');
  const work = resolve(base, 'work');
  const server = resolve(base, 'filo-security');
  const srvOrigin = resolve(base, 'srv-origin.git');
  mkdirSync(work);
  g(work, 'init', '-q', '-b', 'main');
  identita(work);
  scrivi(work, '.gitignore', '.claude/\n');
  commit(work, 'app.txt', 'app\n', 'app');
  g(work, 'checkout', '-q', '-b', RAMO);
  commit(work, 'lavoro.txt', 'lavoro\n', 'lavoro dell\'app');

  mkdirSync(srvOrigin);
  g(srvOrigin, 'init', '--bare', '-q', '--initial-branch=main');
  mkdirSync(server);
  g(server, 'init', '-q', '-b', 'main');
  identita(server);
  g(server, 'remote', 'add', 'origin', srvOrigin);
  commit(server, 'functions/tools/server-pubblica.js', '// finto\n', 'server');
  commit(server, 'functions/index.js', 'uno\n', 'index');
  g(server, 'push', '-q', 'origin', 'refs/heads/main:refs/heads/main');
  g(server, 'checkout', '-q', '-b', RAMO);
  commit(server, 'functions/lavoro.js', 'v1\n', 'lavoro del server');
  g(server, 'push', '-q', '-u', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  return { base, work, server, srvOrigin };
}

function vl(work, ...args) {
  if (args[0] === 'critica') faiLaLettura(work);
  const r = spawnSync(process.execPath, [VERIFY, ...args], {
    cwd: work, encoding: 'utf8',
    env: { ...process.env, FILO_REPO_ROOT: work, FILO_ROUTINE_CONFIG_URL: FINTO, FILO_ADMIN_ID_TOKEN: 'finto-id-token' },
  });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const PASS = 'Provato il lavoro intero, app e server insieme, con inserimenti vuoti e lunghi: regge in ogni caso provato.';
const FIX = 'Provato il lavoro intero, app e server insieme: l\'app regge, il server no.\n[2i] il server non salva il campo nuovo';

function verificato(sc) {
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  const c = vl(sc.work, 'critica', PASS);
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /verifica superata per 'claude\/prova' su [0-9a-f]{8} e il server claude\/prova su [0-9a-f]{8}/);
}

test('#2049: in locale la lettura del diff legge anche il ramo omonimo del server, con le sue prove', (t) => {
  const sc = scenario();
  t.after(() => togliCartella(sc.base));
  t.after(() => togliCartella(cartellaConsegna(sc.work)));
  commit(sc.server, 'functions/test/lavoro.test.js', "test('il lavoro del server regge', () => {});\n", 'prova del server');
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  const r = faiLaLettura(sc.work);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /## Il diff del server\n\nQuesto è un lavoro server\. Il ramo `claude\/prova` di filo-security/);
  assert.match(r.stdout, /## Le prove del server contate[\s\S]*prove aggiunte 1 \(unit 1, spec 0\)[\s\S]*Codice cambiato fuori da functions\/test\/: 1 file[\s\S]*- functions\/lavoro\.js/);
});

test('#715: una correzione fatta solo sul ramo del server non passa per «verifica superata»', () => {
  const sc = scenario();
  const avvio = vl(sc.work, 'start', 'fai X su app e server');
  assert.equal(avvio.code, 0, avvio.out);
  assert.match(avvio.out, /PARTE DEL SERVER: il ramo claude\/prova di filo-security/);
  assert.match(avvio.out, /Parte del server: claude\/prova di filo-security su [0-9a-f]{8}/);
  assert.equal(vl(sc.work, 'critica', FIX).code, 0);
  commit(sc.server, 'functions/lavoro.js', 'v2, corretto\n', 'correzione del server');
  const c = vl(sc.work, 'corretto', 'Corretto il salvataggio del campo nuovo nel ramo del server; l\'app non andava toccata, è rimasta com\'era.');
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /Correzione consegnata/);
  assert.doesNotMatch(c.out, /Verifica superata/);
  const st = vl(sc.work, 'status');
  assert.equal(st.code, 1, 'la correzione del server deve passare da un\'altra verifica');
  assert.match(st.out, /serve un'altra verifica/);
  const giro2 = vl(sc.work, 'start');
  assert.match(giro2.out, /PARTE DEL SERVER/);
  assert.equal(vl(sc.work, 'critica', PASS).code, 0);
  const ok = vl(sc.work, 'status');
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /insieme al ramo del server claude\/prova/);
});

test('un commit sul ramo del server dopo il verdetto lo fa decadere: status, finish e server:fondi dicono di no', async () => {
  const sc = scenario();
  verificato(sc);
  assert.equal(VL.verdettoDelRamo(RAMO, { radice: sc.work }).ok, true);
  commit(sc.server, 'functions/lavoro.js', 'v2\n', 'dopo il verdetto');
  const st = vl(sc.work, 'status');
  assert.equal(st.code, 1);
  assert.match(st.out, /il ramo del server claude\/prova si è mosso dopo la verifica/);
  const v = VL.verdettoDelRamo(RAMO, { radice: sc.work });
  assert.equal(v.ok, false);
  assert.match(v.reason, /si è mosso dopo la verifica/);
  // server:fondi, dal comando vero: si ferma prima di parlare con la pratica e prima di lanciare il server.
  const { esegui } = await import('../../scripts/server-fondi-pratica.mjs');
  const righe = [];
  const k = await esegui([RAMO, '--feedback', '910'], {
    env: {}, radice: sc.work, funzioni: join(sc.server, 'functions'), bearer: 'finto', base: 'http://127.0.0.1:9/nessuno',
    log: (x) => righe.push(String(x)), err: (x) => righe.push(String(x)),
    chiediAlCancello: () => { throw new Error('al cancello non si doveva chiedere'); },
  });
  assert.equal(k, 1, righe.join('\n'));
  assert.match(righe.join('\n'), /la sua verifica non regge: il ramo del server claude\/prova si è mosso dopo la verifica/);
  // Riportato dov'era, il verdetto torna a valere: conta il contenuto, non la storia.
  g(sc.server, 'reset', '-q', '--hard', 'HEAD~1');
  assert.equal(vl(sc.work, 'status').code, 0);
});

test('server:fondi guarda la punta su origin, quella che fonde', () => {
  const sc = scenario();
  verificato(sc);
  const altro = resolve(sc.base, 'altro-server');
  execFileSync('git', ['clone', '-q', '--branch', RAMO, sc.srvOrigin, altro], { stdio: ['ignore', 'pipe', 'pipe'] });
  identita(altro);
  commit(altro, 'functions/lavoro.js', 'da un\'altra macchina\n', 'spinto da fuori');
  g(altro, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  assert.equal(vl(sc.work, 'status').code, 0, 'in locale il ramo è ancora quello verificato');
  const v = VL.verdettoDelRamo(RAMO, { radice: sc.work });
  assert.equal(v.ok, false);
  assert.match(v.reason, /^su origin: .*si è mosso dopo la verifica/);
});

test('una fusione pulita di main del server dopo il verdetto (server:fondi la chiede) lo lascia valido; una risolta a mano no', () => {
  const sc = scenario();
  verificato(sc);
  const altro = resolve(sc.base, 'altro-main');
  execFileSync('git', ['clone', '-q', sc.srvOrigin, altro], { stdio: ['ignore', 'pipe', 'pipe'] });
  identita(altro);
  commit(altro, 'functions/altro.js', 'altro lavoro\n', 'main avanza');
  g(altro, 'push', '-q', 'origin', 'refs/heads/main:refs/heads/main');
  g(sc.server, 'fetch', '-q', 'origin');
  g(sc.server, 'merge', '-q', '--no-edit', 'origin/main');
  const st = vl(sc.work, 'status');
  assert.equal(st.code, 0, st.out);
  assert.match(st.out, /dopo è entrato solo main del server/);
  assert.equal(VL.verdettoDelRamo(RAMO, { radice: sc.work }).ok, true);

  // Un conflitto risolto è contenuto che nessuno ha verificato, anche se dopo il verdetto c'è solo la fusione.
  const gitN = (cwd, a) => { try { return g(cwd, ...a); } catch (_) { return null; } };
  commit(altro, 'functions/index.js', 'main\n', 'main tocca index');
  g(altro, 'push', '-q', 'origin', 'refs/heads/main:refs/heads/main');
  const verificatoQui = commit(sc.server, 'functions/index.js', 'ramo\n', 'il ramo tocca index');
  g(sc.server, 'fetch', '-q', 'origin');
  assert.throws(() => g(sc.server, 'merge', '--no-edit', 'origin/main'), 'la fusione va in conflitto');
  scrivi(sc.server, 'functions/index.js', 'risolto a mano\n');
  g(sc.server, 'commit', '-q', '-am', 'fusione risolta');
  const risolta = g(sc.server, 'rev-parse', 'HEAD');
  assert.equal(soloFusioniPulite(gitN, sc.server, verificatoQui, risolta, 'refs/remotes/origin/main'), false);
  assert.equal(soloFusioniPulite(gitN, sc.server, verificatoQui, verificatoQui, 'refs/remotes/origin/main'), true, 'controllo: niente in mezzo');
});

test('una fusione di un ramo che non è main non è tollerata', () => {
  const sc = scenario();
  verificato(sc);
  const v = g(sc.server, 'rev-parse', 'HEAD');
  g(sc.server, 'checkout', '-q', '-b', 'claude/altro', 'main');
  commit(sc.server, 'functions/estraneo.js', 'mai verificato\n', 'estraneo');
  g(sc.server, 'checkout', '-q', RAMO);
  g(sc.server, 'merge', '-q', '--no-edit', 'claude/altro');
  const s = statoRamoServer(RAMO, { cartellaServer: join(sc.server, 'functions'), shaVerificato: v });
  assert.equal(s.soloFusioniDiMain, false);
  assert.equal(vl(sc.work, 'status').code, 1);
});

test('la critica si rifiuta se il server si è mosso dall\'avvio o ha modifiche non salvate', () => {
  const sc = scenario();
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  const sha = g(sc.server, 'rev-parse', 'HEAD');
  commit(sc.server, 'functions/lavoro.js', 'toccato durante la verifica\n', 'durante');
  const mosso = vl(sc.work, 'critica', PASS);
  assert.equal(mosso.code, 1);
  assert.match(mosso.out, /dall'avvio della verifica il ramo del server claude\/prova si è mosso/);
  g(sc.server, 'reset', '-q', '--hard', sha);
  scrivi(sc.server, 'functions/lavoro.js', 'non salvato\n');
  scrivi(sc.server, 'functions/node_modules', 'collegamento\n');
  const sporco = vl(sc.work, 'critica', PASS);
  assert.equal(sporco.code, 1);
  assert.match(sporco.out, /modifiche non salvate[\s\S]*functions\/lavoro\.js/);
  assert.doesNotMatch(sporco.out, /node_modules/, 'il collegamento a node_modules non è codice');
  g(sc.server, 'checkout', '--', 'functions/lavoro.js');
  assert.equal(vl(sc.work, 'critica', PASS).code, 0);
  assert.equal(vl(sc.work, 'status').code, 0);
});

test('senza checkout del server accanto, tutto come prima', () => {
  const base = cartellaTemporanea('filo-senza-server-');
  const work = resolve(base, 'work');
  mkdirSync(work);
  g(work, 'init', '-q', '-b', 'main');
  identita(work);
  scrivi(work, '.gitignore', '.claude/\n');
  commit(work, 'app.txt', 'app\n', 'app');
  g(work, 'checkout', '-q', '-b', RAMO);
  assert.equal(vl(work, 'start', 'fai X').code, 0);
  const c = vl(work, 'critica', PASS);
  assert.match(c.out, /verifica superata per 'claude\/prova' su [0-9a-f]{8} ══/);
  assert.equal(vl(work, 'status').code, 0);
  assert.equal(VL.verdettoDelRamo('claude/nessuno', { radice: work }), null, 'nessuna verifica di un ramo omonimo: server:fondi come prima');
});

// ─── server:fondi fonde lo sha verificato, non la punta del momento (#1062, verifica del giro 1) ─────────────────

const { FIRESTORE_BASE } = await import('../../scripts/lib/firestore-auth.mjs');
const PRATICA = {
  name: 'projects/x/databases/(default)/documents/feedback/p',
  fields: {
    seq: { integerValue: '910' }, clientId: { stringValue: 'local:claude' }, status: { stringValue: 'todo' },
    statusPublic: { stringValue: 'open' }, notes: { stringValue: '' }, senderProof: { stringValue: 'admin' },
    // #1148: server:fondi lega solo pratiche fidate; questa l'ha aperta una sessione col biglietto pulito.
    fiducia: { stringValue: 'fidato' },
    localOnly: { mapValue: { fields: { by: { stringValue: 'local:claude' }, at: { integerValue: '1' } } } },
  },
};

/** L'app in un worktree come in locale: il checkout principale resta su main. */
function scenarioInWorktree() {
  const sc = scenario();
  g(sc.work, 'checkout', '-q', 'main');
  g(sc.work, 'worktree', 'add', '-q', join('.claude', 'worktrees', 'prova'), RAMO);
  return { ...sc, main: sc.work, work: resolve(sc.work, '.claude', 'worktrees', 'prova') };
}

function spintoDaFuori(sc) {
  const altro = resolve(sc.base, `altro-${Math.random().toString(16).slice(2)}`);
  execFileSync('git', ['clone', '-q', '--branch', RAMO, sc.srvOrigin, altro], { stdio: ['ignore', 'pipe', 'pipe'] });
  identita(altro);
  const sha = commit(altro, 'functions/lavoro.js', 'mai verificato\n', 'spinto da fuori');
  g(altro, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  return sha;
}

/** server:fondi dal comando vero; il cancello finto porta main, su origin, sullo sha che gli si chiede. */
async function fondi(sc, radice, primaDelServer = () => {}, argv = [RAMO, '--feedback', 'p']) {
  const { esegui } = await import('../../scripts/server-fondi-pratica.mjs');
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method && init.method !== 'GET') return new Response('{}', { status: 200 });
    return String(url).includes('/feedback/p') ? new Response(JSON.stringify(PRATICA), { status: 200 }) : new Response('{}', { status: 404 });
  };
  const righe = [];
  const passati = [];
  try {
    const k = await esegui(argv, {
      env: {}, radice, funzioni: join(sc.server, 'functions'), bearer: 'finto', base: FIRESTORE_BASE, ramiAperti: () => [],
      // Un lavoro locale di prima del registro dei rami (#1159): vale la verifica, come qui si prova.
      lavoroDelRamo: async () => ({ ok: true, registro: false, lavoroFidato: false, attesa: '' }),
      log: (x) => righe.push(String(x)), err: (x) => righe.push(String(x)),
      chiediAlCancello: async ({ sha }) => {
        primaDelServer();
        passati.push(sha);
        g(sc.srvOrigin, 'update-ref', 'refs/heads/main', sha);
        return { outcome: 'merged', sha };
      },
    });
    return { k, passati, testo: righe.join('\n') };
  } finally { globalThis.fetch = vero; }
}

const mainDelServer = (sc) => { g(sc.server, 'fetch', '-q', 'origin'); return g(sc.server, 'rev-parse', 'refs/remotes/origin/main'); };
const dentroDi = (cwd, a, b) => spawnSync('git', ['merge-base', '--is-ancestor', a, b], { cwd }).status === 0;

test('un push sul ramo del server mentre server:fondi parla con la pratica non entra in main: si fonde lo sha verificato', async () => {
  const sc = scenarioInWorktree();
  verificato(sc);
  const v = g(sc.server, 'rev-parse', RAMO);
  let estraneo = '';
  const r = await fondi(sc, sc.work, () => { estraneo = spintoDaFuori(sc); });
  assert.equal(r.k, 0, r.testo);
  assert.equal(mainDelServer(sc), v, r.testo);
  assert.equal(dentroDi(sc.server, estraneo, v), false);
  assert.deepEqual(r.passati, [v]);
});

test('tolto il worktree dell\'app, server:fondi trova ancora il verdetto: rifiuta un server mosso, fonde quello verificato', async () => {
  const sc = scenarioInWorktree();
  verificato(sc);
  g(sc.main, 'worktree', 'remove', '--force', sc.work);
  const estraneo = spintoDaFuori(sc);
  g(sc.server, 'fetch', '-q', 'origin');
  g(sc.server, 'merge', '-q', '--ff-only', `origin/${RAMO}`);
  const no = await fondi(sc, sc.main);
  assert.equal(no.k, 1, no.testo);
  assert.match(no.testo, /la sua verifica non regge: il ramo del server claude\/prova si è mosso dopo la verifica/);
  assert.equal(dentroDi(sc.server, estraneo, mainDelServer(sc)), false);

  // Riportato allo sha verificato, e con l'app già fusa e il suo ramo cancellato: si fonde.
  g(sc.server, 'reset', '-q', '--hard', 'HEAD~1');
  g(sc.server, 'push', '-q', '--force', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  g(sc.main, 'merge', '-q', '--ff-only', RAMO);
  g(sc.main, 'branch', '-q', '-D', RAMO);
  const v = VL.verdettoDelRamo(RAMO, { radice: sc.main });
  assert.equal(v.ok, true, v.reason);
  const si = await fondi(sc, sc.main);
  assert.equal(si.k, 0, si.testo);
  assert.equal(mainDelServer(sc), g(sc.server, 'rev-parse', RAMO));
});

test('lo sha verificato del server committato e non spinto: server:fondi lo porta su main lui, senza chiedere un\'altra verifica', async () => {
  const sc = scenarioInWorktree();
  const v = commit(sc.server, 'functions/lavoro.js', 'v2, non spinto\n', 'correzione del server');
  verificato(sc);
  const r = await fondi(sc, sc.work);
  assert.equal(r.k, 0, r.testo);
  assert.equal(mainDelServer(sc), v, r.testo);
  assert.match(r.testo, /su origin il ramo del server è ancora a [0-9a-f]{8}, indietro: porto io lo sha verificato/);
  assert.doesNotMatch(r.testo, /Serve un'altra verifica/);
});

test('una verifica senza commit del server: server:fondi non fonde la punta che trova, nemmeno se compare durante il giro', async () => {
  const sc = scenarioInWorktree();
  g(sc.server, 'checkout', '-q', 'main');
  g(sc.server, 'branch', '-q', '-D', RAMO);
  g(sc.server, 'push', '-q', 'origin', `:refs/heads/${RAMO}`);
  g(sc.server, 'fetch', '-q', '--prune', 'origin');
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  assert.match(vl(sc.work, 'critica', PASS).out, /verifica superata per 'claude\/prova' su [0-9a-f]{8} ══/);
  const prima = mainDelServer(sc);
  const altro = resolve(sc.base, 'altro-nuovo');
  execFileSync('git', ['clone', '-q', sc.srvOrigin, altro], { stdio: ['ignore', 'pipe', 'pipe'] });
  identita(altro);
  g(altro, 'checkout', '-q', '-b', RAMO);
  commit(altro, 'functions/nuovo.js', 'mai verificato\n', 'spinto da fuori');
  const r = await fondi(sc, sc.work, () => g(altro, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`));
  assert.equal(r.k, 1, r.testo);
  assert.deepEqual(r.passati, [], 'al cancello non si chiede');
  assert.match(r.testo, /la sua verifica non comprende commit del server[\s\S]*Non ho toccato niente/);
  assert.equal(mainDelServer(sc), prima);
});

// ─── Verifica del giro 3: il nome cercato è quello che si fonde; i file nuovi del server contano ─────────────────

test('server:fondi con origin/<ramo> o refs/heads/<ramo> cerca il verdetto del ramo: un commit mai verificato non entra', async () => {
  for (const forma of [`origin/${RAMO}`, `refs/heads/${RAMO}`]) {
    const sc = scenarioInWorktree();
    verificato(sc);
    const prima = mainDelServer(sc);
    commit(sc.server, 'functions/lavoro.js', 'mai verificato\n', 'dopo il verdetto');
    g(sc.server, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
    const r = await fondi(sc, sc.work, () => {}, [forma, '--feedback', 'p']);
    assert.equal(r.k, 1, r.testo);
    assert.match(r.testo, /claude\/prova è un lavoro con l'app, e la sua verifica non regge: il ramo del server claude\/prova si è mosso/);
    assert.deepEqual(r.passati, []);
    assert.equal(mainDelServer(sc), prima);
  }
});

test('un nome diverso solo nelle maiuscole non trova un verdetto altrui per sbaglio, né lo scavalca', () => {
  const sc = scenarioInWorktree();
  verificato(sc);
  const v = VL.verdettoDelRamo('claude/Prova', { radice: sc.work });
  assert.equal(v && v.ok, false);
  assert.match(v.reason, /la verifica è del ramo claude\/prova, che si scrive diverso da claude\/Prova solo nelle maiuscole/);
});

test('un file nuovo non aggiunto nel checkout del server ferma critica e consegna, e viene nominato', () => {
  const sc = scenario();
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  scrivi(sc.server, 'functions/nuovo-modulo.js', 'module.exports = 1;\n');
  scrivi(sc.server, '.claude/worktrees/x/a.txt', 'non è codice\n');
  const c = vl(sc.work, 'critica', PASS);
  assert.equal(c.code, 1, c.out);
  assert.match(c.out, /modifiche non salvate[\s\S]*functions\/nuovo-modulo\.js/);
  assert.doesNotMatch(c.out, /\.claude\//);
  g(sc.server, 'add', 'functions/nuovo-modulo.js');
  g(sc.server, 'commit', '-q', '-m', 'modulo nuovo');
  assert.equal(vl(sc.work, 'start').code, 0);
  assert.equal(vl(sc.work, 'critica', FIX).code, 0);
  scrivi(sc.server, 'functions/altro-modulo.js', 'module.exports = 2;\n');
  const k = vl(sc.work, 'corretto', 'Corretto il salvataggio del campo nuovo con un modulo nuovo nel ramo del server; app invariata.');
  assert.equal(k.code, 1, k.out);
  assert.doesNotMatch(k.out, /Nessun commit nuovo/);
  assert.match(k.out, /functions\/altro-modulo\.js/);
});

// ─── #1648: ogni punta del server che la sessione scrive entra nel registro, solo se è quella su filo-security ────

const REPORT = 'Corretto il salvataggio del campo nuovo nel ramo del server; l\'app non andava toccata, è rimasta com\'era.';

test('registraPunteScritte: il server spinto entra con la sua punta e il suo deposito; non spinto no, e lo dice', async () => {
  const sc = scenario();
  const viste = [];
  const registra = async (a) => { viste.push([a.repo, a.sha, a.cartella]); return { ok: true, ramoFidato: true, fiducia: 'fidato' }; };
  const app = g(sc.work, 'rev-parse', 'HEAD');
  const v1 = g(sc.server, 'rev-parse', 'HEAD');
  let righe = await VL.registraPunteScritte({ ramo: RAMO, sha: app, serverAtteso: v1, root: sc.work }, { registra });
  assert.deepEqual(viste, [['app', app, sc.work], ['server', v1, sc.server]]);
  assert.equal(righe.length, 2);
  assert.match(righe[1], /^Registro del ramo del server: lavoro fidato/);

  // Committato e non spinto: la voce resterebbe davanti a GitHub, quindi non si scrive e si dice come chiudere.
  viste.length = 0;
  const v2 = commit(sc.server, 'functions/lavoro.js', 'v2\n', 'correzione non spinta');
  righe = await VL.registraPunteScritte({ ramo: RAMO, sha: app, serverAtteso: v2, root: sc.work }, { registra });
  assert.deepEqual(viste.map((x) => x[0]), ['app']);
  assert.match(righe.at(-1), new RegExp(`su filo-security claude/prova è a ${v1.slice(0, 8)}, qui a ${v2.slice(0, 8)}`));
  assert.match(righe.at(-1), /git push nel checkout del server\), poi node scripts\/verify-local\.mjs registra/);

  // Spinto da un'altra macchina mentre qui si lavora: la punta su GitHub non è quella di questa sessione.
  viste.length = 0;
  const fuori = spintoDaFuori(sc);
  righe = await VL.registraPunteScritte({ ramo: RAMO, sha: app, serverAtteso: v2, root: sc.work }, { registra });
  assert.deepEqual(viste.map((x) => x[0]), ['app']);
  assert.match(righe.at(-1), new RegExp(`è a ${fuori.slice(0, 8)}, qui a ${v2.slice(0, 8)}`));

  // Su filo-security il ramo non c'è (server:fondi porta lui lo sha verificato): niente da confrontare, la voce si
  // scrive come a start, e server:fondi la trova.
  viste.length = 0;
  g(sc.server, 'push', '-q', 'origin', `:refs/heads/${RAMO}`);
  righe = await VL.registraPunteScritte({ ramo: RAMO, sha: app, serverAtteso: v2, root: sc.work }, { registra });
  assert.deepEqual(viste, [['app', app, sc.work], ['server', v2, sc.server]]);
  assert.equal(righe.length, 2);
  assert.doesNotMatch(righe.join('\n'), /non aggiornato/);

  assert.equal(VL.rigaServerNonSpinto(RAMO, v2, null), 'Registro del ramo del server non aggiornato: accanto al repo non trovo più il checkout del server.');
  assert.match(VL.rigaServerNonSpinto(RAMO, v2, { sha: v1, origine: '' }), new RegExp(`si è mosso mentre lo registravo \\(${v2.slice(0, 8)} → ${v1.slice(0, 8)}\\)\\. Rilancia node scripts/verify-local\\.mjs registra`));
});

test('corretto registra la correzione spinta sul server; una non spinta la chiude registra, dopo la spinta', () => {
  const sc = scenario();
  assert.equal(vl(sc.work, 'start', 'fai X su app e server').code, 0);
  assert.equal(vl(sc.work, 'critica', FIX).code, 0);
  commit(sc.server, 'functions/lavoro.js', 'v2, corretto\n', 'correzione del server');
  g(sc.server, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  const c = vl(sc.work, 'corretto', REPORT);
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /Registro del ramo del server: questa sessione non ha un biglietto/, 'la voce del server si chiede anche alla consegna');
  assert.doesNotMatch(c.out, /non aggiornato/);

  assert.equal(vl(sc.work, 'start').code, 0);
  assert.equal(vl(sc.work, 'critica', FIX).code, 0);
  const v3 = commit(sc.server, 'functions/lavoro.js', 'v3, corretto ancora\n', 'seconda correzione del server');
  const k = vl(sc.work, 'corretto', REPORT);
  assert.equal(k.code, 0, k.out);
  assert.match(k.out, new RegExp(`non aggiornato: su filo-security claude/prova è a [0-9a-f]{8}, qui a ${v3.slice(0, 8)}`));
  assert.doesNotMatch(k.out, /Registro del ramo del server: questa sessione/);
  g(sc.server, 'push', '-q', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`);
  const r = vl(sc.work, 'registra');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Registro del ramo dell’app: questa sessione non ha un biglietto/);
  assert.match(r.out, /Registro del ramo del server: questa sessione non ha un biglietto/);
  assert.doesNotMatch(r.out, /non aggiornato/);
});

test('registra su main non scrive niente', () => {
  const sc = scenario();
  g(sc.work, 'checkout', '-q', 'main');
  const r = vl(sc.work, 'registra');
  assert.equal(r.code, 1);
  assert.match(r.out, /registra vale per un ramo di lavoro, e qui sei su main: non ho scritto niente/);
});
