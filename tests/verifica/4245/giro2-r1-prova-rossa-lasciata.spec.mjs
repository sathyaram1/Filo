// Chi corregge consegna con la prova del rilievo ancora rossa, lasciata al suo posto e senza dirlo. In un lavoro con una
// verifica sola nessuno la rilancia dopo: la consegna si ferma, o chiede un'altra verifica. Server finto, git vero.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withCheckpoint, writeBranchState, writeExpectation } from '../../../scripts/lib/branch-integrity.mjs';
import { writeTicket } from '../../../scripts/lib/routine-ticket.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ID = 'fid-4245';
const RAMO = `worker/${ID}-20261227T120000Z`;
const PROVA = 'tests/verifica/4245/giro1-r1-titolo.spec.mjs';
const REPORT = 'Corretto il rilievo: ora il titolo vuoto si salva come gli altri, da tutte e due le strade.';

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function commit(cwd, file, testo) {
  mkdirSync(dirname(resolve(cwd, file)), { recursive: true });
  writeFileSync(resolve(cwd, file), testo, 'utf8');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', `add ${file}`);
  return git(cwd, 'rev-parse', 'HEAD');
}

test('r1 una prova del giro ancora rossa e non contestata non va dritta al controllo di sicurezza', async () => {
  const base = mkdtempSync(join(tmpdir(), 'filo-4245-'));
  const origin = resolve(base, 'origin.git');
  const casa = resolve(base, 'casa');
  const consegne = [];
  // Il server risponde come quello vero: senza `riverifica` un lavoro minore va dritto al controllo di sicurezza.
  const srv = createServer((req, res) => {
    let testo = '';
    req.on('data', (c) => { testo += c; });
    req.on('end', () => {
      const corpo = JSON.parse(testo || '{}');
      const diretta = !(corpo.data && corpo.data.riverifica === true);
      if (req.url.endsWith('/routineDeliver')) consegne.push({ diretta });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, id: ID, reply: diretta ? { outcome: 'fixed', status: 'revision_security', controlloUnico: true } : undefined }));
    });
  });
  try {
    mkdirSync(casa);
    git(base, 'init', '-q', '--bare', '-b', 'main', origin);
    git(casa, 'init', '-q', '-b', 'main');
    git(casa, 'config', 'user.email', 't@t');
    git(casa, 'config', 'user.name', 't');
    git(casa, 'config', 'commit.gpgsign', 'false');
    symlinkSync(resolve(REPO, 'node_modules'), resolve(casa, 'node_modules'), 'junction');
    writeFileSync(resolve(casa, 'package.json'), '{"type":"commonjs"}\n');
    writeFileSync(resolve(casa, 'playwright.config.js'), "module.exports = { testDir: './tests' };\n");
    commit(casa, '.gitignore', '.claude/\nnode_modules\ntest-results\n');
    git(casa, 'remote', 'add', 'origin', origin);
    git(casa, 'push', '-q', '-u', 'origin', 'main');
    git(casa, 'checkout', '-q', '-b', RAMO);
    commit(casa, 'lavoro.js', 'uno\n');
    const critica = commit(casa, PROVA, "import { test, expect } from '@playwright/test';\ntest('r1 il titolo vuoto si salva', () => { expect('niente').toBe('salvato'); });\n");
    git(casa, 'push', '-q', 'origin', `${RAMO}:refs/heads/${RAMO}`);
    const corretto = commit(casa, 'lavoro.js', 'due\n');
    writeTicket(casa, 'f'.repeat(43));
    writeBranchState(casa, withCheckpoint({ id: ID, num: '4245', branch: RAMO, verifierSha: critica, verifierVerdict: 'fix-pending', criticaNelGiro: true }, corretto, 'verifier:critica'));
    writeExpectation(casa, { branch: RAMO, id: ID });

    await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
    const env = {
      ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa, FILO_ROUTINE_TICKET: '', FILO_NO_BEAT: '1',
    };
    delete env.FILO_DISPATCH_STATE_DIR;
    const testo = await new Promise((fine) => {
      const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-fixed', ID, REPORT], { cwd: casa, env });
      let t = '';
      p.stdout.on('data', (c) => { t += c; });
      p.stderr.on('data', (c) => { t += c; });
      p.on('close', () => fine(t));
    });
    expect(consegne.filter((c) => c.diretta), `la prova è ancora rossa, e la consegna dice: ${testo}`).toEqual([]);
    expect(git(casa, 'ls-files', 'tests/verifica'), 'la prova rossa resta nel ramo').toBe(PROVA);
  } finally {
    srv.close();
    rmSync(base, { recursive: true, force: true });
  }
});
