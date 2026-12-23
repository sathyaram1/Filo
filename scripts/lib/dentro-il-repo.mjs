// «Sta dentro Filo?»: la risposta sola per chi scrive ciò che non deve finire online (la chiave Android, i testi dei
// feedback, il codice del server). Il salvataggio pubblica ogni copia del repo, non solo quella da cui parte il comando.
// Prove: tests/unit/dentroIlRepo.test.mjs.

import { spawnSync } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Il percorso vero, collegamenti e nomi corti di Windows risolti; di ciò che non c'è ancora vale la cartella esistente più vicina. */
export function canonicoVero(p) {
  const coda = [];
  let d = p;
  for (;;) {
    try { return join(realpathSync.native(d), ...coda); } catch (_) { /* si sale */ }
    const su = dirname(d);
    if (su === d) return p;
    coda.unshift(basename(d));
    d = su;
  }
}

/** `percorso` è `cartella` o ci sta sotto? */
export function sottoLaCartella(percorso, cartella) {
  const norm = (p) => { const v = canonicoVero(resolve(p)); return process.platform === 'win32' ? v.toLowerCase() : v; };
  const r = relative(norm(cartella), norm(percorso));
  // `..chiavi` è una cartella dentro, non un'uscita.
  return r === '' || (r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r));
}

/** Il repo git che contiene `percorso`: la cartella git comune alle sue copie di lavoro, e chi e come si chiama su GitHub. null se nessuno. */
function repoDi(percorso) {
  let d = canonicoVero(resolve(percorso));
  while (!statSync(d, { throwIfNoEntry: false })?.isDirectory()) {
    if (dirname(d) === d) return null;
    d = dirname(d);
  }
  // Il repo lo decide la cartella: un GIT_DIR ereditato da un hook darebbe a tutti lo stesso.
  const env = { ...process.env };
  for (const v of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[v];
  const git = (...args) => spawnSync('git', args, { cwd: d, env, encoding: 'utf8', windowsHide: true });
  const comune = git('rev-parse', '--git-common-dir');
  if (comune.status !== 0) return null;
  // Gli ultimi due pezzi: lo stesso repo si raggiunge per https, per ssh e dal proxy del cloud, con indirizzi diversi.
  const nome = (git('config', '--get', 'remote.origin.url').stdout || '').trim().toLowerCase()
    .replace(/\/+$/, '').replace(/\.git$/, '').split(/[\\/:]/).slice(-2).join('/');
  return { comune: canonicoVero(resolve(d, comune.stdout.trim())), nome };
}

/** `percorso` cade in una copia del repo di `root`: la sua cartella, un'altra copia di lavoro, o un clone a parte? */
export function dentroIlRepo(percorso, root) {
  if (sottoLaCartella(percorso, root)) return true;
  const suo = repoDi(percorso);
  const nostro = suo && repoDi(root);
  return !!nostro && (suo.comune === nostro.comune || (!!suo.nome && suo.nome === nostro.nome));
}
