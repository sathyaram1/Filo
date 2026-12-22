// I processi node che una prova tiene vivi apposta muoiono con lei, comunque finisca: rossa, chiusa dal lanciatore,
// uccisa (#2864). Uno sopravvissuto nel clone teneva fermi «aspetta» e il rilascio: nascono fuori dal clone.
// Sentinella: tests/unit/figliDiProva.test.mjs.

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

const PADRE = 'FILO_PADRE_DELLA_PROVA';
const CAPO = 'FILO_CAPO_DEL_GRUPPO';
// Il padre si legge dall'ambiente: un padre già morto prima che la guardia giri lascerebbe come padre l'adottivo. Un
// figlio staccato è capo del suo gruppo: muore il gruppo, o i processi lanciati da lui resterebbero.
const GUARDIA = `const p = Number(process.env.${PADRE}); const g = process.env.${CAPO}; delete process.env.${PADRE}; delete process.env.${CAPO};
if (p) setInterval(() => { if (process.ppid !== p) process.kill(g ? -process.pid : process.pid, 'SIGKILL'); }, 200).unref();`;
export const IMPORTA_GUARDIA = ['--import', `data:text/javascript,${encodeURIComponent(GUARDIA)}`];

const vivi = new Map();
let chiusuraRegistrata = false;

function uccidi(c, gruppo) {
  try { if (gruppo) process.kill(-c.pid, 'SIGKILL'); else c.kill('SIGKILL'); } catch (_) { /* già uscito */ }
}

// Il figlio tiene acceso il file di prova: senza questa chiusura un controllo rosso prima del suo kill lasciava il file
// appeso fino al tetto del lanciatore. `after` si lega alla prova in corso, o al file se il figlio nasce fuori dalle prove.
// Un programma che non è un file di prova non carica node:test: accenderebbe il lanciatore delle prove dentro di lui.
const { after } = /\.test\.m?js$/.test(process.argv[1] || '') ? await import('node:test') : {};

/**
 * Come `spawn(process.execPath, args, opzioni)`, con la cartella di lavoro fuori dal clone se non è data. Il figlio si
 * chiude alla fine della prova che lo lancia, verde o rossa, e muore se il padre viene ucciso (Linux e Mac).
 */
export function figlioDiProva(args, { cwd = tmpdir(), env = process.env, ...opzioni } = {}) {
  if (!chiusuraRegistrata) {
    chiusuraRegistrata = true;
    process.on('exit', () => { for (const [c, gruppo] of vivi) uccidi(c, gruppo); });
  }
  const gruppo = !!opzioni.detached && process.platform !== 'win32';
  const c = spawn(process.execPath, [...IMPORTA_GUARDIA, ...args],
    { ...opzioni, cwd, env: { ...env, [PADRE]: String(process.pid), ...(gruppo ? { [CAPO]: '1' } : {}) } });
  if (!c.pid) return c;
  vivi.set(c, gruppo);
  const uscito = new Promise((ok) => c.once('exit', () => { vivi.delete(c); ok(); }));
  // `ref`: con un figlio `unref` la coda si svuoterebbe durante l'attesa, e la prova verde uscirebbe rossa.
  after?.(() => { if (!vivi.has(c)) return undefined; c.ref(); uccidi(c, gruppo); return uscito; });
  return c;
}
