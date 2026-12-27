import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { withCheckpoint, writeBranchState, writeExpectation } from '../../scripts/lib/branch-integrity.mjs';
import { writeTicket } from '../../scripts/lib/routine-ticket.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ID = 'fid-4245';
const RAMO = `worker/${ID}-20261107T120000Z`;
const REPORT = 'Corretto il rilievo: ora il titolo vuoto si salva come gli altri, da tutte e due le strade.';
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function commit(cwd, file, body) {
  mkdirSync(dirname(resolve(cwd, file)), { recursive: true });
  writeFileSync(resolve(cwd, file), body, 'utf8');
  git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', `add ${file}`);
  return git(cwd, 'rev-parse', 'HEAD');
}
async function scena(reply, args, script = 'dispatch.mjs') {
  const base = cartellaTemporanea('audit-4245-');
  const origin = resolve(base, 'origin.git'); const casa = resolve(base, 'casa');
  mkdirSync(casa, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin); git(casa, 'init', '-q', '-b', 'main');
  git(casa, 'config', 'user.email', 't@t'); git(casa, 'config', 'user.name', 't');
  writeFileSync(resolve(casa, '.gitignore'), '.claude/\n'); commit(casa, 's.txt', 'x\n');
  git(casa, 'remote', 'add', 'origin', origin); git(casa, 'push', '-q', '-u', 'origin', 'main');
  git(casa, 'checkout', '-q', '-b', RAMO);
  commit(casa, 'parte-1.js', 'uno\n');
  const critica = commit(casa, 'tests/verifica/4245/giro1-r1-x.spec.mjs', "import { test } from 'node:test';\ntest('r1 x', () => {});\n");
  git(casa, 'push', '-q', 'origin', `${RAMO}:refs/heads/${RAMO}`);
  const corretto = commit(casa, 'parte-2.js', 'due\n');
  writeTicket(casa, 'f'.repeat(43));
  writeBranchState(casa, withCheckpoint({ id: ID, num: '4245', branch: RAMO }, corretto, 'new-work:checkout'));
  writeExpectation(casa, { branch: RAMO, id: ID });
  const consegne = [];
  const srv = createServer((req, res) => {
    let t = ''; req.on('data', (c) => { t += c; });
    req.on('end', () => {
      if (req.url.endsWith('/routineDeliver')) consegne.push({ ...JSON.parse(t || '{}'), originAllora: git(origin, 'rev-parse', `refs/heads/${RAMO}`) });
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true, id: ID, reply }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const env = { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa, FILO_ROUTINE_TICKET: '', FILO_NO_BEAT: '1' };
  delete env.FILO_DISPATCH_STATE_DIR;
  const r = await new Promise((ok) => {
    const p = spawn(process.execPath, [resolve(REPO, 'scripts', script), ...args(base)], { cwd: casa, env });
    let testo = ''; p.stdout.on('data', (c) => { testo += c; }); p.stderr.on('data', (c) => { testo += c; });
    p.on('close', (code) => ok({ code, testo }));
  });
  const prove = git(casa, 'ls-files', 'tests/verifica');
  srv.close(); togliCartella(base);
  return { ...r, consegne, corretto, critica, prove };
}
const DIRETTA = { outcome: 'fixed', status: 'revision_security', controlloUnico: true };
for (const [nome, reply, extra] of [
  ['diretta', DIRETTA, []], ['in verifica', undefined, []], ['riverifica', undefined, ['--riverifica']], ['riverifica=', undefined, ['--riverifica=true']],
]) {
  test(nome, async () => {
    const r = await scena(reply, () => ['--record-fixed', ID, REPORT, ...extra]);
    console.log('==', nome, r.code, '\n', r.testo.slice(0, 1500), '\nprove:', r.prove, '\nriverifica:', r.consegne[0]?.data?.riverifica, 'origin ok:', r.consegne[0]?.originAllora === r.corretto, 'sha ok', r.consegne[0]?.data?.sha === r.corretto);
  });
}
test('canale', async () => {
  const r = await scena(DIRETTA, () => ['deliver', 'fixed', '--report', REPORT], 'routine-channel.mjs');
  console.log('== canale', r.code, r.testo.slice(0, 1200), '\nprove:', r.prove, JSON.stringify(r.consegne[0]?.data || null).slice(0, 300), 'origin ok:', r.consegne[0]?.originAllora === r.corretto);
  assert.ok(true);
});
test('canale riverifica', async () => {
  const r = await scena(undefined, () => ['deliver', 'fixed', '--report', REPORT, '--riverifica'], 'routine-channel.mjs');
  console.log('== canale riverifica', r.code, r.testo.slice(0, 1200), JSON.stringify(r.consegne[0]?.data || null).slice(0, 300));
});
