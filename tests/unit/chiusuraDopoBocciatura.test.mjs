// Dopo una bocciatura del controllo di sicurezza chi verifica guarda solo la correzione, dal commit approvato in poi (#4492).
// Se quel commit non fa da confronto riceve la verifica intera: una ristretta lascerebbe passare codice mai guardato.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const commit = (dir, file, testo, msg) => {
  writeFileSync(join(dir, file), testo);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', msg]);
  return git(dir, ['rev-parse', 'HEAD']);
};

// Main, il lavoro approvato e la sua correzione; `origin/main` è un riferimento scritto a mano.
const BASE = cartellaTemporanea('chiusura-bocciatura-');
function deposito(nome) {
  const dir = join(BASE, nome);
  mkdirSync(dir);
  git(dir, ['init', '-q', '--initial-branch=main']);
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['commit.gpgsign', 'false']]) git(dir, ['config', k, v]);
  writeFileSync(join(dir, '.gitignore'), '.claude/\n');
  commit(dir, 'a.js', 'uno\n', 'inizio');
  git(dir, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  git(dir, ['checkout', '-qb', 'worker/x']);
  const approvato = commit(dir, 'b.js', 'lavoro\n', 'il lavoro');
  commit(dir, 'b.js', 'lavoro corretto\n', 'la correzione');
  return { dir, approvato };
}
const app = deposito('app');
const server = deposito('server');

const STRUMENTI = cartellaTemporanea('chiusura-bocciatura-strumenti-');
mkdirSync(join(STRUMENTI, 'routines', 'roles'), { recursive: true });
writeFileSync(join(STRUMENTI, 'routines', 'roles', 'verifier.md'), '# verifica piena\n');
writeFileSync(join(STRUMENTI, 'routines', 'roles', 'verifier-chiusura.md'), '# verifica della correzione\n');
const TEMP = cartellaTemporanea('chiusura-bocciatura-tmp-');
Object.assign(process.env, {
  FILO_DISPATCH_STATE_DIR: cartellaTemporanea('chiusura-bocciatura-stato-'),
  FILO_REPO_ROOT: app.dir,
  FILO_TOOLS_ROOT: STRUMENTI,
  CLAUDE_CONFIG_DIR: cartellaTemporanea('filo-claude-utente-'),
  TMPDIR: TEMP, TEMP, TMP: TEMP,
});
const { emit, serverCtx } = await import('../../scripts/dispatch.mjs');
const { confrontoDellaChiusura } = await import('../../scripts/lib/dispatch-payload.mjs');

test.after(() => { for (const d of [BASE, STRUMENTI, TEMP]) { try { togliCartella(d); } catch (_) {} } });

function consegna(perimetro, payload = {}) {
  const bucket = { role: 'verifier', id: 'x', num: '#9', branch: 'worker/x' };
  let out = '';
  const [o, e] = [process.stdout.write, process.stderr.write];
  process.stdout.write = (s) => { out += s; return true; };
  process.stderr.write = () => true;
  try { emit(bucket, serverCtx(bucket, { payload: { feedback: { text: 't' }, scope: 'chiusura', perimetro, ...payload } })); } finally {
    process.stdout.write = o; process.stderr.write = e;
  }
  return JSON.parse(out);
}
const PERIMETRO = { shaPrima: app.approvato, rilievi: 'Il diff manda i dati\na un host nuovo.', risposta: 'Tieni i dati in locale.' };

test('chi verifica riceve i rilievi, la risposta e il comando che mostra la sola correzione', () => {
  const r = consegna(PERIMETRO);
  assert.equal(r.payload.scope, 'chiusura');
  assert.match(r.instructions, /# verifica della correzione/);
  assert.match(r.instructions, /> Il diff manda i dati\n> a un host nuovo\./);
  assert.match(r.instructions, /> Tieni i dati in locale\./);
  assert.ok(r.instructions.includes(`git diff ${app.approvato}..HEAD`), r.instructions);
});

test('un commit approvato riscritto o assente, e una parte del server mai approvata, danno la verifica intera', () => {
  git(app.dir, ['branch', 'riscritto', app.approvato]);
  git(app.dir, ['checkout', '-q', 'riscritto']);
  git(app.dir, ['commit', '-q', '--amend', '-m', 'riscritto']);
  const riscritto = git(app.dir, ['rev-parse', 'HEAD']);
  git(app.dir, ['checkout', '-q', 'worker/x']);
  for (const [nome, p, extra] of [['riscritto', { ...PERIMETRO, shaPrima: riscritto }], ['assente', { ...PERIMETRO, shaPrima: 'f'.repeat(40) }],
    ['server nuovo', PERIMETRO, { lavoroServer: { seServe: false } }]]) {
    const r = consegna(p, extra);
    assert.equal(r.payload.scope, 'pieno', nome);
    assert.match(r.instructions, /# verifica piena/, nome);
    assert.doesNotMatch(r.instructions, /Perimetro di questo giro/, nome);
  }
});

test('la parte del server ha il suo confronto; con main fuso dopo l\'approvazione il comando mostra solo la correzione', async () => {
  const { perimetroNote } = await import('../../scripts/lib/verifier-scope.mjs');
  const p = { ...PERIMETRO, server: { shaPrima: server.approvato } };
  const clone = { clone: server.dir };
  assert.deepEqual(confrontoDellaChiusura(p, clone, app.dir), { app: 'diretto', server: 'diretto' });

  git(server.dir, ['checkout', '-q', 'main']);
  commit(server.dir, 'altri.js', 'di un altro lavoro\n', 'arrivato su main');
  git(server.dir, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  git(server.dir, ['checkout', '-q', 'worker/x']);
  git(server.dir, ['merge', '-q', '--no-edit', 'main']);
  const confronto = confrontoDellaChiusura(p, clone, app.dir);
  assert.deepEqual(confronto, { app: 'diretto', server: 'con-main' });
  const comando = /`git -C "([^"]+)" (log [^`]+)`/.exec(perimetroNote('chiusura', p, { server: clone, confronto }));
  const mostrato = git(comando[1], comando[2].split(' '));
  assert.match(mostrato, /lavoro corretto/);
  assert.doesNotMatch(mostrato, /di un altro lavoro/);
});
