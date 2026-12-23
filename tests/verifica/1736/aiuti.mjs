// Il clone del server finto e il canale lanciato dalla riga di comando, per le prove del giro. Non apre Filo.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeExpectation } from '../../../scripts/lib/branch-integrity.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CANALE = join(ROOT, 'scripts', 'routine-channel.mjs');

export const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export function scrivi(cwd, file, testo) { writeFileSync(join(cwd, file), testo); }

export function committa(cwd, file, testo) {
  scrivi(cwd, file, testo);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', file);
  return git(cwd, 'rev-parse', 'HEAD');
}

export function nasci(base, nome) {
  const dir = join(base, nome);
  mkdirSync(dir);
  git(dir, 'init', '-q', '--initial-branch=main');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'user.name', 't');
  return dir;
}

export function lancia(root, ...args) {
  const r = spawnSync(process.execPath, [CANALE, ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, FILO_REPO_ROOT: root, FILO_TOOLS_ROOT: root, FILO_NO_BEAT: '1', FILO_ROUTINE_API: 'http://127.0.0.1:9' },
  });
  return { code: r.status, testo: `${r.stdout}${r.stderr}` };
}

/** Il clone sul ramo nuovo, con due tentativi di prima già scaricati: `primo` cambia f.txt, `secondo` porta altro.txt. */
export function cloneDelServer() {
  const base = cartellaTemporanea('filo-1736-');
  const app = nasci(base, 'app');
  committa(app, 'x.txt', 'x\n');
  const clone = nasci(base, 'filo-security');
  git(clone, 'remote', 'add', 'origin', 'https://github.com/sathyaram1/filo-security.git');
  committa(clone, 'f.txt', 'base\n');
  git(clone, 'checkout', '-q', '-b', 'v1');
  committa(clone, 'f.txt', 'primo\n');
  git(clone, 'update-ref', 'refs/remotes/origin/worker/primo', 'HEAD');
  git(clone, 'checkout', '-q', '-b', 'v2', 'main');
  committa(clone, 'altro.txt', 'secondo\n');
  git(clone, 'update-ref', 'refs/remotes/origin/worker/secondo', 'HEAD');
  git(clone, 'checkout', '-q', '-b', 'worker/nuovo', 'main');
  writeExpectation(app, { branch: 'worker/nuovo', id: 'fid', tentativi: ['worker/primo', 'worker/secondo'] });
  return { app, clone };
}
