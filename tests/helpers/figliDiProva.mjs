// I processi node che una prova tiene vivi apposta muoiono con lei, comunque finisca: rossa, chiusa dal lanciatore,
// uccisa (#2864). Uno sopravvissuto nel clone teneva fermi «aspetta» e il rilascio: nascono fuori dal clone.
// Sentinella: tests/unit/figliDiProva.test.mjs.

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

const PADRE = 'FILO_PADRE_DELLA_PROVA';
// Il padre si legge dall'ambiente: un padre già morto prima che la guardia giri lascerebbe come padre l'adottivo.
const GUARDIA = `const p = Number(process.env.${PADRE}); delete process.env.${PADRE};
if (p) setInterval(() => { if (process.ppid !== p) process.kill(process.pid, 'SIGKILL'); }, 200).unref();`;
export const IMPORTA_GUARDIA = ['--import', `data:text/javascript,${encodeURIComponent(GUARDIA)}`];

const vivi = new Set();
let chiusuraRegistrata = false;

/**
 * Come `spawn(process.execPath, args, opzioni)`, con la cartella di lavoro fuori dal clone se non è data. Il figlio si
 * uccide quando il suo padre muore (Linux e Mac); un'uscita normale del padre, anche rossa, lo uccide prima.
 */
export function figlioDiProva(args, { cwd = tmpdir(), env = process.env, ...opzioni } = {}) {
  if (!chiusuraRegistrata) {
    chiusuraRegistrata = true;
    process.on('exit', () => { for (const c of vivi) { try { c.kill('SIGKILL'); } catch (_) { /* già uscito */ } } });
  }
  const c = spawn(process.execPath, [...IMPORTA_GUARDIA, ...args], { ...opzioni, cwd, env: { ...env, [PADRE]: String(process.pid) } });
  vivi.add(c);
  c.once('exit', () => vivi.delete(c));
  return c;
}
