// piano-e-pagina.mjs — i due testi che chi lavora attacca al feedback da un file: la pagina di disegno (#3488) e il
// piano di un lavoro grosso (#1680). Forma e tetto li ricontrolla il server (functions/src/routine/piano.js).
// Prove: tests/unit/disegno.test.mjs e tests/unit/ridisegnoLavoroCanale.test.mjs.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

// Largo, ma con un tetto detto: chi manda sceglie cosa tenere.
export const MAX_PIANO_BYTES = 64 * 1024;

const PAROLE = Object.freeze({
  piano: { chi: 'il piano', vuoto: 'vuoto', rimedio: 'accorcialo (le parti fatte bastano in una riga) e rilancia' },
  pagina: { chi: 'la pagina', vuoto: 'vuota', rimedio: 'accorciala e rilancia' },
});
export const INTENTI_DA_FILE = Object.freeze(Object.keys(PAROLE));

/** Il testo dal file di `--piano` o `--pagina`: { ok, testo } o { ok: false, errore } col rimedio. */
export function leggiDaFile(campo, file) {
  const p = PAROLE[campo];
  const Chi = p.chi[0].toUpperCase() + p.chi.slice(1);
  let testo = '';
  try { testo = readFileSync(resolve(String(file || '')), 'utf8'); } catch (e) {
    return { ok: false, errore: `Non leggo ${p.chi} in ${file} (${e.code || e.message}): non ho consegnato niente.` };
  }
  if (!testo.trim()) return { ok: false, errore: `${Chi} in ${file} è ${p.vuoto}: non ho consegnato niente.` };
  const byte = Buffer.byteLength(testo, 'utf8');
  if (byte > MAX_PIANO_BYTES) return { ok: false, errore: `${Chi} è di ${byte} byte, il massimo è ${MAX_PIANO_BYTES}: ${p.rimedio}.` };
  return { ok: true, testo };
}

/**
 * I dati di `deliver piano` o `deliver pagina`: il testo del file e nient'altro. → { dati } | { errore }
 * `campi`: quelli scritti sulla riga di comando.
 */
export function datiDaFile(intento, campi) {
  const altri = Object.keys(campi).filter((k) => k !== intento);
  if (typeof campi[intento] !== 'string' || altri.length) {
    return { errore: `deliver ${intento} vuole solo --${intento} <file.md>${altri.length ? ` (non ${altri.map((k) => `--${k}`).join(', ')})` : ''}: non ho consegnato niente.` };
  }
  const letto = leggiDaFile(intento, campi[intento]);
  return letto.ok ? { dati: { [intento]: letto.testo } } : { errore: letto.errore };
}

/**
 * Quanti commit di lavoro ha già il ramo, nell'app e nel clone del server se sta sullo stesso ramo: la pagina va prima
 * del codice, e l'owner legge se è stato così. null se l'app non si legge: un numero che non si sa non si inventa.
 */
export function commitGiaFatti(root, server = '') {
  const g = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
  const conta = (dir) => Number(g(dir, ['rev-list', '--count', '--no-merges', 'origin/main..HEAD']));
  const ramo = (dir) => g(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  try {
    let n = conta(root);
    if (server) {
      try { if (ramo(server) === ramo(root)) n += conta(server); } catch (_) { /* nessun clone del server: il lavoro è tutto nell'app */ }
    }
    return Number.isInteger(n) ? n : null;
  } catch (_) { return null; }
}
