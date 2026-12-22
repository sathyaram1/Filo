// Giro 1 della verifica di #2516.2: la fermata consegnata fuori dal ramo del lavoro, coi passi della segnalazione.
// Non apre Filo: lancia gli strumenti delle routine contro un deposito e un server finti.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { withCheckpoint, writeBranchState, writeExpectation } from '../../../scripts/lib/branch-integrity.mjs';
import { writeTicket } from '../../../scripts/lib/routine-ticket.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ID = 'fid-verifica-2516-2';
const RAMO = `worker/${ID}-20261107T120000Z`;
const NOTE = 'La prima parte è fatta e provata; la seconda si fa solo sulla macchina di chi possiede il server.';

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_EDITOR: 'true' } }).trim();
function commit(cwd, file, testo) {
  writeFileSync(resolve(cwd, file), testo, 'utf8');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', `add ${file}`);
  return git(cwd, 'rev-parse', 'HEAD');
}

async function scena(corpo) {
  const base = cartellaTemporanea('filo-verifica-2516-2-');
  const origin = resolve(base, 'origin.git');
  const casa = resolve(base, 'casa');
  mkdirSync(casa, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(casa, 'init', '-q', '-b', 'main');
  writeFileSync(resolve(casa, '.gitignore'), '.claude/\n', 'utf8');
  commit(casa, 'base.txt', 'x\n');
  git(casa, 'remote', 'add', 'origin', origin);
  git(casa, 'push', '-q', '-u', 'origin', 'main');
  git(casa, 'checkout', '-q', '-b', RAMO);
  const prima = commit(casa, 'parte-1.js', 'uno\n');
  git(casa, 'push', '-q', 'origin', `${RAMO}:refs/heads/${RAMO}`);
  writeTicket(casa, 'v'.repeat(43));
  writeBranchState(casa, withCheckpoint({ id: ID, branch: RAMO }, prima, 'new-work:checkout'));
  writeExpectation(casa, { branch: RAMO, id: ID });
  let consegne = 0;
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url.endsWith('/routineDeliver')) consegne += 1;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, id: ID, reply: { outcome: 'stop' } }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const ferma = () => new Promise((risolvi) => {
    const env = {
      ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa,
      FILO_ROUTINE_TICKET: '', FILO_NO_BEAT: '1',
    };
    delete env.FILO_DISPATCH_STATE_DIR;
    const p = spawn(process.execPath, [resolve(REPO, 'scripts/routine-channel.mjs'),
      'deliver', 'status', '--status', 'design', '--reason', 'locale', '--notes', NOTE], { cwd: casa, env });
    let testo = '';
    p.stdout.on('data', (c) => { testo += c; });
    p.stderr.on('data', (c) => { testo += c; });
    p.on('close', (code) => risolvi({ code, testo }));
  });
  const suOrigin = (file) => {
    try { return git(origin, 'show', `refs/heads/${RAMO}:${file}`); } catch (_) { return null; }
  };
  try {
    await corpo({ casa, prima, ferma, suOrigin, consegne: () => consegne });
  } finally {
    srv.close();
    togliCartella(base);
  }
}

for (const [luogo, vai] of [['punta staccata', ['checkout', '-q', '--detach']], ['linea principale', ['checkout', '-q', 'main']]]) {
  test(`la seconda parte fatta su ${luogo}: la fermata si rifiuta, e seguito il rimedio stampato arriva su GitHub`, async () => {
    await scena(async ({ casa, ferma, suOrigin, consegne }) => {
      git(casa, ...vai);
      commit(casa, 'parte-2.js', 'due\n');
      const no = await ferma();
      expect(no.code, no.testo).toBe(1);
      expect(consegne()).toBe(0);
      const rimedi = [...no.testo.matchAll(/\(git (checkout|merge) ([^\s)]+)\)/g)];
      expect(rimedi.map((r) => r[1]), no.testo).toEqual(['checkout', 'merge']);
      for (const [, cosa, dove] of rimedi) git(casa, cosa, '-q', dove);
      const si = await ferma();
      expect(si.code, si.testo).toBe(0);
      expect(consegne()).toBe(1);
      expect(suOrigin('parte-1.js')).toBe('uno');
      expect(suOrigin('parte-2.js')).toBe('due');
    });
  });
}

test('r1 la seconda parte fatta a riallineamento sospeso: annullato come dice il rifiuto, la fermata non parte senza di lei', async () => {
  await scena(async ({ casa, ferma, suOrigin }) => {
    commit(casa, 'c.txt', 'dal ramo\n');
    git(casa, 'checkout', '-q', 'main');
    commit(casa, 'c.txt', 'da main\n');
    git(casa, 'checkout', '-q', RAMO);
    expect(() => git(casa, 'rebase', 'main')).toThrow();
    writeFileSync(resolve(casa, 'c.txt'), 'risolto\n', 'utf8');
    git(casa, 'add', '-A');
    git(casa, 'commit', '-qm', 'conflitto risolto');
    const seconda = commit(casa, 'parte-2.js', 'due\n');
    const no = await ferma();
    expect(no.code, no.testo).toBe(1);
    console.log(no.testo);
    git(casa, 'rebase', '--abort');
    const poi = await ferma();
    console.log(poi.code, poi.testo);
    expect(no.testo.includes(seconda.slice(0, 9)) || poi.code !== 0 || suOrigin('parte-2.js') === 'due',
      'il rifiuto propone di annullare, non dice che ci sono commit che si perdono, e la fermata dopo passa senza la seconda parte').toBe(true);
  });
});
