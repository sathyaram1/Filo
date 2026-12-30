// I processi node che una prova tiene vivi apposta muoiono con lei, comunque finisca: rossa, chiusa dal lanciatore,
// uccisa (#2864). Uno sopravvissuto nel clone teneva fermi «aspetta» e il rilascio: nascono fuori dal clone.
// Sentinella: tests/unit/figliDiProva.test.mjs.

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

// Un file e non un `data:`: chi legge la riga di comando di questi processi («lavoro vivo») ci trova ancora il programma.
const IMPORTA_GUARDIA = ['--import', new URL('./guardiaDelFiglio.mjs', import.meta.url).href];

const vivi = new Map();
let chiusuraRegistrata = false;

// Un figlio staccato è capo del suo gruppo: muore il gruppo, o i processi lanciati da lui resterebbero.
function uccidi(c, gruppo) {
  try { if (gruppo) process.kill(-c.pid, 'SIGKILL'); else c.kill('SIGKILL'); } catch (_) { /* già uscito */ }
}

// Il figlio tiene acceso il file di prova: senza questa chiusura un controllo rosso prima del suo kill lasciava il file
// appeso fino al tetto del lanciatore. `after` si lega alla prova in corso.
// Un programma che non è un file di prova non carica node:test: accenderebbe il lanciatore delle prove dentro di lui.
const { after } = /\.test\.m?js$/.test(process.argv[1] || '') ? await import('node:test') : {};

/**
 * Come `spawn(process.execPath, args, opzioni)`, con la cartella di lavoro fuori dal clone se non è data. Il figlio si
 * chiude alla fine della prova che lo lancia, verde o rossa, e muore se il padre viene ucciso (Linux e Mac).
 * `perIlFile`: serve a più prove e si chiude all'uscita del file; chi lo lancia fa `unref`, o il file non esce. Fuori
 * dalle prove serve sempre: lì la chiusura scatta appena finiscono quelle già lette, col file ancora a metà.
 */
export function figlioDiProva(args, { cwd = tmpdir(), env = process.env, perIlFile = false, detached = false, ...opzioni } = {}) {
  if (!chiusuraRegistrata) {
    chiusuraRegistrata = true;
    process.on('exit', () => { for (const [c, gruppo] of vivi) uccidi(c, gruppo); });
  }
  const gruppo = detached && process.platform !== 'win32';
  // `detached:` scritto per esteso: la regola sulle uccisioni di gruppo (#3248) lo cerca nel file che uccide.
  const c = spawn(process.execPath, [...IMPORTA_GUARDIA, ...args],
    { ...opzioni, detached: detached, cwd, env: { ...env, FILO_PADRE_DELLA_PROVA: String(process.pid), ...(gruppo ? { FILO_CAPO_DEL_GRUPPO: '1' } : {}) } });
  if (!c.pid) return c;
  vivi.set(c, gruppo);
  const uscito = new Promise((ok) => c.once('exit', () => { vivi.delete(c); ok(); }));
  // `ref`: con un figlio `unref` la coda si svuoterebbe durante l'attesa, e la prova verde uscirebbe rossa.
  if (!perIlFile) after?.(() => { if (!vivi.has(c)) return undefined; c.ref(); uccidi(c, gruppo); return uscito; });
  return c;
}
