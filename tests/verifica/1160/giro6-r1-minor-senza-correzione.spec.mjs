// Giro 6, rilievo 1: la minor del lunedì costruita su un commit che non ha ancora la correzione di una priorità 3 appena
// fusa. Lo script vero di release.yml contro un main e un `gh` finti (come tests/unit/ultimaSuiteVerde.test.mjs).
import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve('scripts/ultima-suite-verde.mjs');
const oreFa = (h) => new Date(Date.now() - h * 3.6e6).toISOString();

test('r1 — la minor non esce da un commit senza la correzione di priorità 3 già fusa su main', () => {
  test.skip(process.platform === 'win32', 'il gh finto è uno script con lo shebang');
  const tmp = mkdtempSync(join(tmpdir(), 'filo-1160-g6-'));
  try {
    const repo = join(tmp, 'main');
    const bin = join(tmp, 'bin');
    mkdirSync(repo);
    mkdirSync(bin);
    const git = (args, env = {}) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } }).trim();
    git(['init', '-q', '-b', 'main']);
    git(['config', 'user.email', 'p@f']);
    git(['config', 'user.name', 'p']);
    const sha = [];
    // La terza fusione chiude il feedback di sicurezza a priorità 3 venti minuti prima di mezzanotte.
    for (const [h, msg] of [[23, 'release: v0.3.71 [skip ci]'], [5, 'merge-gate: #1 via server'], [0.33, 'merge-gate: #2 via server\n\nRilascio: subito']]) {
      writeFileSync(join(repo, 'f.txt'), `${msg}\n`, { flag: 'a' });
      git(['add', 'f.txt']);
      git(['commit', '-qm', msg], { GIT_AUTHOR_DATE: oreFa(h), GIT_COMMITTER_DATE: oreFa(h) });
      sha.push(git(['rev-parse', 'HEAD']));
    }
    git(['tag', 'v0.3.71', sha[0]]);
    const corse = [{ id: 1, head_sha: sha[1], conclusion: 'success', status: 'completed', event: 'push', head_branch: 'main', created_at: oreFa(4), updated_at: oreFa(3), html_url: 'https://github.com/o/r/actions/runs/1' }];
    writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const p = process.argv.find((a) => a.startsWith('repos/')) || '';
if (p.includes('importanti.yml/runs')) console.log(${JSON.stringify(JSON.stringify({ workflow_runs: corse }))});
else if (p.includes('/jobs')) console.log(JSON.stringify({ jobs: [{ name: 'unit-windows', conclusion: 'success' }] }));
else if (p.includes('/releases/tags/')) console.log(JSON.stringify({ published_at: ${JSON.stringify(oreFa(23))} }));
else process.exit(1);
`);
    chmodSync(join(bin, 'gh'), 0o755);
    const r = spawnSync(process.execPath, [SCRIPT, '--stabile'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'schedule', SOLO_URGENTI: '', GITHUB_OUTPUT: join(tmp, 'out'), GITHUB_STEP_SUMMARY: join(tmp, 'sum') },
    });
    expect(r.status, r.stderr).toBe(0);
    const scelto = readFileSync(join(tmp, 'out'), 'utf8').trim().replace(/^sha=/, '');
    // Va bene aspettare la corsa dopo, o prendere il commit con la correzione: mai quello senza.
    expect(scelto, 'la minor esce senza la correzione già fusa').not.toBe(sha[1]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
