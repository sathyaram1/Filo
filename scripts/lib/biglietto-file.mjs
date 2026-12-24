// Dove sta il biglietto della sessione locale e come si legge. Niente import da src/: lo carica anche dispatch, che gira
// da copie degli strumenti senza src/shared (tests/unit/toolsPin.test.mjs). Il resto sta in biglietto-locale.mjs.

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, resolve } from 'node:path';

export const CARTELLA = join('.claude', 'biglietti');
export const ENV_FILE = 'FILO_BIGLIETTO_FILE';
export const FP_RE = /^[0-9a-f]{64}$/;

/** La radice del repo della cartella `cwd`, '' fuori da un repo. */
export function radiceRepo(cwd = process.cwd()) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
  } catch (_) {
    return '';
  }
}

/**
 * La radice del checkout principale del repo di `cwd`, uguale da ogni suo worktree: lì vivono i biglietti, così chi
 * lavora in un worktree trova quello della sessione anche senza la variabile, che PowerShell non riceve mai (è un
 * percorso). '' fuori da un repo.
 */
export function radiceCondivisa(cwd = process.cwd()) {
  const radice = radiceRepo(cwd);
  if (!radice) return '';
  try {
    const comune = resolve(radice, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: radice, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim());
    return basename(comune) === '.git' ? dirname(comune) : radice;
  } catch (_) {
    return radice;
  }
}

export function cartellaBiglietti(radice) {
  return resolve(radice, CARTELLA);
}

/** { ticket, fp, natoIl, trascrizione?, path } o null se il file non c'è o non ha la forma giusta. */
export function leggiFile(path) {
  try {
    const d = JSON.parse(readFileSync(path, 'utf8'));
    if (!d || typeof d.ticket !== 'string' || d.ticket.length < 32 || !FP_RE.test(String(d.fp || ''))) return null;
    const b = { ticket: d.ticket, fp: d.fp, natoIl: Number(d.natoIl) || 0, path };
    if (typeof d.trascrizione === 'string' && d.trascrizione) b.trascrizione = d.trascrizione;
    return b;
  } catch (_) {
    return null;
  }
}
