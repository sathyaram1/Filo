// #3279: il clone di filo-security lo fa dispatch, sul ramo giusto, prima di consegnare il ruolo; il ruolo non lancia
// git-server clone. Remoto del server finto (git init --bare), giro vero di dispatch contro un server finto.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';
import { preparaServer, reteDalCanale, rigaDelFallimento, serverPerIlRuolo, testoServerPronto } from '../../scripts/lib/server-pronto.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIGLIETTO = 'biglietto-di-prova';

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function commit(cwd, file, body) {
  writeFileSync(resolve(cwd, file), body, 'utf8');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', `add ${file}`);
  return git(cwd, 'rev-parse', 'HEAD');
}

/** Il remoto del server finto: main e, se dato, un ramo di lavoro con un commit suo. */
function remotoServer(base, rami = []) {
  const remoto = join(base, 'server.git');
  const lavoro = join(base, 'server-scrittura');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remoto]);
  mkdirSync(lavoro, { recursive: true });
  git(lavoro, 'init', '-q', '-b', 'main');
  const main = commit(lavoro, 'index.js', 'server\n');
  git(lavoro, 'remote', 'add', 'origin', remoto);
  git(lavoro, 'push', '-q', 'origin', 'main');
  const punte = { main };
  for (const r of rami) {
    git(lavoro, 'checkout', '-q', '-b', r, 'main');
    punte[r] = commit(lavoro, `${r.replace(/\W/g, '-')}.js`, `${r}\n`);
    git(lavoro, 'push', '-q', 'origin', r);
    git(lavoro, 'checkout', '-q', 'main');
  }
  return { remoto, punte };
}

/** Il git di rete come lo fa git-server: clone la prima volta, fetch di tutti i rami dopo. */
// core.autocrlf=false scritto nel clone: col true di Windows il checkout dà CRLF, e preparaServer (senza -c) e il git
// della prova (con -c) vedrebbero due stati diversi dello stesso file.
const reteSu = (remoto) => (dir) => {
  if (existsSync(join(dir, '.git'))) git(dir, 'fetch', '-q', 'origin');
  else execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', remoto, dir], { stdio: 'ignore' });
  return { uscita: 0, testo: '' };
};
const ramoDi = (dir) => git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');

test('lavoro nuovo: clone fatto e ramo nato da origin/main', (t) => {
  const base = cartellaTemporanea('filo-server-pronto-');
  t.after(() => togliCartella(base));
  const { remoto, punte } = remotoServer(base);
  const clone = join(base, 'filo-security');
  const e = preparaServer({ clone, ramo: 'worker/a-1', ruolo: 'new-work', rete: reteSu(remoto) });
  assert.equal(e.ok, true, e.testo);
  assert.equal(ramoDi(clone), 'worker/a-1');
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punte.main);
  assert.equal(e.stato.partenza, 'main');
  assert.equal(e.stato.main, punte.main);
});

test('verifica e correzione: il ramo sulla sua punta del server; senza ramo chi verifica resta su main, chi corregge lo apre', (t) => {
  const base = cartellaTemporanea('filo-server-pronto-');
  t.after(() => togliCartella(base));
  const { remoto, punte } = remotoServer(base, ['worker/v-1']);
  const clone = join(base, 'filo-security');
  const rete = reteSu(remoto);
  const v = preparaServer({ clone, ramo: 'worker/v-1', ruolo: 'verifier', rete });
  assert.equal(v.ok, true, v.testo);
  assert.equal(ramoDi(clone), 'worker/v-1');
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punte['worker/v-1'], 'la punta del server, non main');
  assert.equal(v.stato.partenza, 'remoto');

  const senza = preparaServer({ clone, ramo: 'worker/solo-app', ruolo: 'verifier', rete });
  assert.equal(senza.ok, true, senza.testo);
  assert.equal(senza.stato.partenza, 'assente');
  assert.equal(ramoDi(clone), 'HEAD', 'chi verifica non crea un ramo che il server non ha');
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punte.main);
  assert.throws(() => git(clone, 'rev-parse', '--verify', 'refs/heads/worker/solo-app'));

  const fix = preparaServer({ clone, ramo: 'worker/solo-app', ruolo: 'fixer', rete });
  assert.equal(fix.stato.partenza, 'main');
  assert.equal(ramoDi(clone), 'worker/solo-app');
});

test('clone già usato: modifiche lasciate messe da parte, ramo locale con commit propri tenuto, ripartenze dette', (t) => {
  const base = cartellaTemporanea('filo-server-pronto-');
  t.after(() => togliCartella(base));
  const { remoto, punte } = remotoServer(base, ['worker/f-1', 'worker/vecchio-1']);
  const clone = join(base, 'filo-security');
  const rete = reteSu(remoto);
  assert.equal(preparaServer({ clone, ramo: 'worker/altro', ruolo: 'new-work', rete }).ok, true);
  writeFileSync(join(clone, 'index.js'), 'modifica lasciata\n');
  writeFileSync(join(clone, 'nuovo.js'), 'file nuovo\n');
  const e = preparaServer({ clone, ramo: 'worker/f-1', ruolo: 'fixer', ripartenze: ['worker/vecchio-1', 'worker/senza-server'], rete });
  assert.equal(e.ok, true, e.testo);
  assert.equal(e.stato.messoDaParte, 'worker/altro');
  assert.match(git(clone, 'stash', 'list'), /dispatch: lasciato su worker\/altro prima di worker\/f-1/);
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punte['worker/f-1']);
  assert.deepEqual(e.stato.ripartenze, [{ ramo: 'worker/vecchio-1', sulServer: true }, { ramo: 'worker/senza-server', sulServer: false }]);
  git(clone, 'stash', 'pop', '-q');
  assert.equal(readFileSync(join(clone, 'nuovo.js'), 'utf8'), 'file nuovo\n', 'niente di quello che c\'era è perso');
  git(clone, 'add', '-A');
  git(clone, 'commit', '-qm', 'commit non spinto');
  const propria = git(clone, 'rev-parse', 'HEAD');
  git(clone, 'checkout', '-q', 'main');
  const ancora = preparaServer({ clone, ramo: 'worker/f-1', ruolo: 'fixer', rete });
  assert.equal(ancora.stato.partenza, 'locale');
  assert.equal(git(clone, 'rev-parse', 'HEAD'), propria, 'i commit che il server non ha restano');
});

test('#2433.1: chi riparte sa del lavoro rimasto solo sul server; fusi, superati, di altri e nati prima di un «da capo» no', (t) => {
  const base = cartellaTemporanea('filo-server-pronto-');
  t.after(() => togliCartella(base));
  const r = (id, giorno) => `worker/${id}-202611${giorno}T000000Z`;
  const { remoto } = remotoServer(base, [r('F', '01'), r('F', '02'), r('F', '03'), r('F', '04'), r('altro', '04'), 'claude/legato']);
  const scrittura = join(base, 'server-scrittura');
  git(scrittura, 'merge', '-q', '--no-ff', '-m', `cancello: #1 ${r('F', '02')} su main del server`, r('F', '02'));
  git(scrittura, 'push', '-q', 'origin', 'main');
  const clone = join(base, 'filo-security');
  const nomi = (bucket) => {
    const e = serverPerIlRuolo({ role: 'new-work', id: 'F', ...bucket }, { lavoroServer: { repo: 'r' } }, { clone, rete: reteSu(remoto) }).esito;
    assert.equal(e.ok, true, e.testo);
    return e.stato.ripartenze.map((x) => x.ramo);
  };
  assert.deepEqual(nomi({ branch: r('F', '10') }), [r('F', '04'), r('F', '03')], 'dal più recente');
  assert.deepEqual(nomi({ branch: r('F', '10') }), [r('F', '04'), r('F', '03')], 'anche se la preparazione si ripete sul ramo già nato');
  assert.deepEqual(nomi({ branch: r('F', '11'), ramoLegato: 'claude/legato', ripartenza: { ramo: r('F', '03') } }), [r('F', '03'), r('F', '04'), 'claude/legato']);
  assert.deepEqual(nomi({ branch: r('F', '12'), ramoLegato: 'claude/legato', daCapoMs: Date.UTC(2026, 10, 4) }), [r('F', '04')]);
  assert.deepEqual(nomi({ branch: r('F', '04') }), [], 'sul suo ramo, che il lavoro ce l\'ha già');
});

test('serverPerIlRuolo: un lavoro server senza clone è un guasto col messaggio esatto; il no del server e il «se serve» arrivano al ruolo', () => {
  const testo = 'Cloning into x...\nfatal: unable to access \'https://github.com/x.git/\': 403\ngit-server: git è uscito con 128. In cloud il motivo è nel testo di git, sopra.';
  const rete = (uscita) => () => ({ uscita, testo });
  const busta = (ls) => ({ feedback: { text: 'x' }, lavoroServer: ls });
  const nuovo = { role: 'new-work', branch: 'worker/n-1', id: 'n' };
  const g = serverPerIlRuolo(nuovo, busta({ repo: 'sathyaram1/filo-security' }), { clone: '/nessun/clone', rete: rete(1) });
  assert.match(g.guasto, /^guasto: filo-security: .*fatal: unable to access .*403 \| git-server: git è uscito con 128/);
  assert.doesNotMatch(g.guasto, /["`$]/, 'si ricopia dentro le virgolette di --guasto');
  assert.equal(serverPerIlRuolo(nuovo, busta({ repo: 'r', seServe: true }), { clone: '/nessun/clone', rete: rete(1) }).guasto, undefined);
  const no = serverPerIlRuolo(nuovo, busta({ repo: 'r' }), { clone: '/nessun/clone', rete: rete(4) });
  assert.equal(no.guasto, undefined);
  assert.match(testoServerPronto(no.esito), /NON è pronto[^]*uscita 4[^]*Non rilanciarlo tu/);
  let chiamata = false;
  const spia = () => { chiamata = true; return { uscita: 0, testo: '' }; };
  assert.equal(serverPerIlRuolo({ role: 'secaudit', branch: 'worker/n-1' }, busta({ repo: 'r' }), { clone: '/x', rete: spia }), null);
  assert.equal(serverPerIlRuolo(nuovo, { feedback: { text: 'x' } }, { clone: '/x', rete: spia }), null);
  assert.equal(chiamata, false, 'senza lavoro server niente rete');
  assert.equal(rigaDelFallimento({ testo: '' }), '');
});

test('reteDalCanale: lancia git-server clone del canale, col biglietto, dalla cartella di Filo', (t) => {
  const base = cartellaTemporanea('filo-server-pronto-');
  t.after(() => togliCartella(base));
  const canale = join(base, 'canale.mjs');
  writeFileSync(canale, "console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() })); console.error('git-server: no'); process.exit(4);\n");
  const r = reteDalCanale({ canale, root: base, ticket: BIGLIETTO })(join(base, 'fs'));
  assert.equal(r.uscita, 4);
  const visto = JSON.parse(r.testo.split('\n')[0]);
  assert.deepEqual(visto.argv, ['git-server', 'clone', join(base, 'fs'), '--ticket', BIGLIETTO]);
  assert.equal(resolve(visto.cwd), resolve(base));
  assert.match(r.testo, /git-server: no$/);
});

// ─── Il giro vero: dispatch col biglietto, un server finto e un canale finto che clona il remoto del server ──────────

const CANALE_FINTO = `import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const [cmd, azione, dir, ...resto] = process.argv.slice(2);
appendFileSync(process.env.FINTO_LOG, JSON.stringify({ cmd, azione, dir, resto }) + '\\n');
if (process.env.FINTO_ESITO) { console.error(process.env.FINTO_ESITO); process.exit(1); }
if (existsSync(join(dir, '.git'))) execFileSync('git', ['-C', dir, 'fetch', '-q', 'origin']);
else execFileSync('git', ['clone', '-q', process.env.FINTO_REMOTO, dir]);
`;

function fintoServer(busta) {
  const consegne = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) return res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      if (req.url.endsWith('/routineWork')) return res.end(JSON.stringify({ ok: true, id: 'fid-3279', num: '#3279', ...busta }));
      if (req.url.endsWith('/routineDeliver')) consegne.push((JSON.parse(corpo || '{}').data || {}).status);
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, consegne, port: srv.address().port })));
}

function casaDiFilo(base) {
  const origin = resolve(base, 'origin.git');
  const casa = resolve(base, 'casa');
  mkdirSync(join(casa, 'scripts'), { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(casa, 'init', '-q', '-b', 'main');
  cpSync(resolve(REPO, 'routines', 'roles'), resolve(casa, 'routines', 'roles'), { recursive: true });
  writeFileSync(join(casa, 'scripts', 'routine-channel.mjs'), CANALE_FINTO);
  writeFileSync(resolve(casa, '.gitignore'),
    '.claude/routine-ticket.json\n.claude/routine-beat.json\n.claude/routine-state/\n.claude/branch-expect.json\n.claude/routine-role.json\n', 'utf8');
  commit(casa, 'segnaposto.txt', 'x\n');
  git(casa, 'remote', 'add', 'origin', origin);
  git(casa, 'push', '-q', '-u', 'origin', 'main');
  return casa;
}

function giro(casa, port, env) {
  return new Promise((risolvi) => {
    const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--ticket', BIGLIETTO], {
      cwd: casa,
      env: {
        ...process.env, ...env,
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
        FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
        FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa,
        FILO_DISPATCH_STATE_DIR: resolve(casa, '..', 'stato'),
        FILO_ROUTINES_ENABLED: '1', FILO_FEEDBACK_PRIVKEY: '', FILO_NO_BEAT: '1',
      },
    });
    let so = ''; let se = '';
    p.stdout.on('data', (c) => { so += c; });
    p.stderr.on('data', (c) => { se += c; });
    p.on('close', (code) => {
      let json = null;
      try { json = JSON.parse(so.slice(so.indexOf('{'), so.lastIndexOf('}') + 1)); } catch (_) { /* lo dice l'assert */ }
      risolvi({ code, json, se });
    });
  });
}

async function conGiro(busta, env, prova, rami = []) {
  const base = cartellaTemporanea('filo-server-pronto-giro-');
  const { remoto, punte } = remotoServer(base, rami);
  const clone = join(base, 'filo-security');
  const log = join(base, 'canale.log');
  const casa = casaDiFilo(base);
  const { srv, consegne, port } = await fintoServer(busta);
  try {
    const r = await giro(casa, port, { FILO_SERVER_CLONE: clone, FINTO_REMOTO: remoto, FINTO_LOG: log, ...env });
    const chiamate = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
    let istruzioni = r.json ? r.json.instructions : '';
    if (r.json && r.json.istruzioniFile) istruzioni = readFileSync(r.json.istruzioniFile, 'utf8');
    await prova({ ...r, istruzioni, chiamate, clone, punte, consegne });
  } finally {
    srv.close();
    togliCartella(cartellaConsegna(casa));
    togliCartella(base);
  }
}

const bustaServer = (ls) => ({ role: 'new-work', branch: '', payload: { role: 'new-work', num: '#3279', feedback: { name: 'Lavoro server', text: 'Tocca il server.', num: '#3279' }, lavoroServer: ls } });

test('#3279 giro vero: il ruolo arriva col clone del server già sul suo ramo, e senza il comando di clone da lanciare', async () => {
  await conGiro(bustaServer({ repo: 'sathyaram1/filo-security' }), {}, async (r) => {
    assert.equal(r.json && r.json.role, 'new-work', `il lavoro parte (uscita ${r.code}): ${r.se}`);
    assert.deepEqual(r.chiamate.map((c) => [c.cmd, c.azione, c.dir, ...c.resto]), [['git-server', 'clone', r.clone, '--ticket', BIGLIETTO]],
      'dispatch chiede il clone al canale una volta, col biglietto');
    const ramoApp = git(join(dirname(r.clone), 'casa'), 'rev-parse', '--abbrev-ref', 'HEAD');
    assert.match(ramoApp, /^worker\/fid-3279-/);
    assert.equal(ramoDi(r.clone), ramoApp, 'il clone è sul ramo con lo stesso nome di quello dell\'app');
    assert.equal(git(r.clone, 'rev-parse', 'HEAD'), r.punte.main, 'nato da origin/main');
    assert.match(r.istruzioni, /### Il clone di questo lavoro, già pronto/);
    assert.ok(r.istruzioni.includes(`Ramo \`${ramoApp}\`: nuovo, nato da \`origin/main\``));
    assert.doesNotMatch(r.istruzioni, /node "[^"]*" git-server clone/, 'nessun clone da lanciare a mano');
  });
});

test('#2433.1 giro vero: il ramo dell\'app è vuoto, ma le istruzioni nominano il lavoro di prima rimasto sul server', async () => {
  const prima = 'worker/fid-3279-20261101T000000Z';
  await conGiro(bustaServer({ repo: 'sathyaram1/filo-security' }), {}, async (r) => {
    assert.equal(r.json && r.json.role, 'new-work', `${r.se}`);
    assert.equal(r.json.payload.ripartenza, undefined, 'dal lato dell\'app non riparte da niente');
    assert.ok(r.istruzioni.includes(`Tentativo di prima \`${prima}\`: ha una parte server`), r.istruzioni.slice(-1500));
    // porta-ramo accetta solo i tentativi scritti qui: quello nominato dalle istruzioni ci deve stare (#1736).
    const attesa = JSON.parse(readFileSync(join(dirname(r.clone), 'casa', '.claude', 'branch-expect.json'), 'utf8'));
    assert.deepEqual(attesa.tentativi, [prima]);
  }, [prima]);
});

test('#3279 giro vero: il clone che fallisce ferma il lavoro server con un guasto che porta il messaggio esatto', async () => {
  const esito = "fatal: unable to access 'https://github.com/sathyaram1/filo-security.git/': CONNECT tunnel failed, response 403";
  await conGiro(bustaServer({ repo: 'sathyaram1/filo-security' }), { FINTO_ESITO: esito }, async (r) => {
    assert.equal(r.json && r.json.role, 'halt', `${r.se}`);
    assert.equal(r.code, 3);
    assert.ok(r.json.payload.message.startsWith('guasto: filo-security: '), r.json.payload.message);
    assert.ok(r.json.payload.message.includes(esito.replace(/["`$]/g, "'")), 'il messaggio di git intero');
    assert.ok(r.istruzioni.includes('--role halt --guasto'), 'il guasto si dichiara nel rilascio');
  });
});

test('#3279 giro vero: un lavoro che tocca il server solo se serve parte anche col clone fallito, e lo sa', async () => {
  await conGiro(bustaServer({ repo: 'sathyaram1/filo-security', seServe: true }), { FINTO_ESITO: 'fatal: 403' }, async (r) => {
    assert.equal(r.json && r.json.role, 'new-work', `${r.se}`);
    assert.match(r.istruzioni, /### Il clone di questo lavoro NON è pronto[^]*fatal: 403[^]*guasto: filo-security: fatal: 403/);
  });
});
