// Su Windows «bash» è quella di WSL finché Git mette nel PATH la sola cartella cmd (la sua installazione di serie): lì i
// ganci di Filo, che Claude Code lancia con la bash di Git, non partono (#1326). Le prove la chiedono a git, una volta per
// corsa. Sentinella: tests/unit/bashDiGit.test.mjs.

import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { win32 } from 'node:path';

const chiediAGit = () => {
  const r = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  return r.status === 0 ? r.stdout.trim() : '';
};

/** La cartella della bash di Git, risalendo da `git --exec-path`; null fuori da Windows o se lì non c'è. */
export function cartellaBashDiGit({ platform = process.platform, git = chiediAGit, esiste = existsSync } = {}) {
  if (platform !== 'win32') return null;
  let d = String(git() || '').trim();
  if (!d) return null;
  for (d = win32.normalize(d); ; d = win32.dirname(d)) {
    const bin = win32.join(d, 'bin');
    if (esiste(win32.join(bin, 'bash.exe'))) return bin;
    if (win32.dirname(d) === d) return null;
  }
}

/** `env` con la bash di Git davanti a quella di WSL. Il PATH di Windows può chiamarsi «Path»: si riscrive il suo nome. */
export function conBashDiGit(env, opzioni) {
  const bin = cartellaBashDiGit(opzioni);
  if (!bin) return env;
  const chiave = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  return { ...env, [chiave]: env[chiave] ? `${bin};${env[chiave]}` : bin };
}
