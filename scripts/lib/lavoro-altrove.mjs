// I commit di un lavoro nati fuori dalla cartella posizionata, o fuori dal suo ramo (#772): chi consegna si ferma e
// porta-commit.mjs li porta al loro posto. Qui si guarda soltanto. Regole: tests/unit/consegnaDalRamoAssegnato.test.mjs.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { currentBranch, gitIn, percorsoVero } from './branch-integrity.mjs';

/**
 * Un worktree dello stesso deposito da cui parte la registrazione, diverso dalla cartella posizionata (`root`): lì
 * ramo e commit non sono quelli che il controllo guarda (#772). null se no; fuori da ogni deposito, o in un altro, non conta.
 */
export function altraCartellaDelDeposito(root, da = process.cwd()) {
  const chiedi = (dir) => {
    const r = gitIn(dir)(['rev-parse', '--show-toplevel', '--git-common-dir']);
    if (!r.ok) return null;
    const [top, comune] = r.out.split(/\r?\n/);
    return top && comune ? { top: percorsoVero(resolve(dir, top)), comune: percorsoVero(resolve(dir, comune)) } : null;
  };
  const qui = chiedi(da);
  const lavoro = qui ? chiedi(root) : null;
  if (!qui || !lavoro || qui.comune !== lavoro.comune || qui.top === lavoro.top) return null;
  return { cartella: qui.top, radice: lavoro.top, ramo: currentBranch(da) };
}

/** I riferimenti della linea principale che ci sono in `root`: i loro commit non sono di nessun lavoro. */
function lineaPrincipale(g) {
  const def = g(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  const principale = def.ok && def.out ? def.out.replace(/^origin\//, '') : 'main';
  return [`refs/heads/${principale}`, `refs/remotes/origin/${principale}`].filter((r) => g(['rev-parse', '--verify', '--quiet', `${r}^{commit}`]).ok);
}

/**
 * Gli originali già portati su `ref` con `cherry-pick -x`. Dopo un conflitto risolto la copia ha un contenuto suo, e
 * `--cherry-pick` darebbe per mancante un commit che c'è: la riga del messaggio lo dice, e regge a un rebase.
 */
export function giaPortati(g, ref, fuori = lineaPrincipale(g)) {
  const r = g(['log', '--grep=cherry picked from commit', '--format=%b', ref, ...fuori.map((x) => `^${x}`)]);
  return new Set(r.ok ? [...r.out.matchAll(/^\(cherry picked from commit ([0-9a-f]{40,64})\)$/gm)].map((m) => m[1]) : []);
}

// Le azioni del reflog che fanno un commit; checkout, reset, merge e i fast-forward spostano soltanto la punta.
const HA_FATTO_UN_COMMIT = /^(?:commit|revert|am|(?:cherry-pick|rebase)(?!.*: fast-forward$))(?: -i)?(?: \((?!start|finish|abort|skip)[a-z-]+\))?: /;

/** I worktree del deposito di `root`: { cartella, testa, ramo }, senza quelli nudi o spariti. */
function worktree(g) {
  const elenco = g(['worktree', 'list', '--porcelain']);
  if (!elenco.ok) return [];
  return elenco.out.split(/\r?\n\s*\r?\n/).map((blocco) => {
    const righe = blocco.split(/\r?\n/);
    const campo = (nome) => (righe.find((r) => r.startsWith(`${nome} `)) || '').slice(nome.length + 1).trim();
    return { cartella: campo('worktree'), testa: campo('HEAD'), ramo: campo('branch').replace(/^refs\/heads\//, ''), nudo: righe.includes('bare') };
  // Una cartella sparita (worktree da potare) non è dove si lavora adesso.
  }).filter((w) => w.cartella && /^[0-9a-f]{7,64}$/i.test(w.testa) && !w.nudo && existsSync(w.cartella));
}

/**
 * I commit fatti in questo deposito da `dal` (senza, da sempre): lo dice il reflog, che un commit scaricato non ha e la
 * sua data, scritta da chi l'ha fatto, non può fingere. È ciò che un lavoro può chiamare suo (#1736).
 */
export function natiQui(root, { dal = '' } = {}) {
  const inizio = Math.floor(Date.parse(String(dal || '')) / 1000);
  const g = gitIn(root);
  const leggi = (dove, cosa) => gitIn(dove)(['log', '-g', '--date=unix', '--format=%H%x09%gd%x09%gs', cosa, '--']);
  const nati = new Set();
  for (const r of [leggi(root, '--branches'), ...worktree(g).map((w) => leggi(w.cartella, 'HEAD'))]) {
    for (const riga of r.ok ? r.out.split(/\r?\n/) : []) {
      const [sha, quando, ...azione] = riga.split('\t');
      const ora = Number((/@\{(\d+)\}$/.exec(quando || '') || [])[1]);
      if (HA_FATTO_UN_COMMIT.test(azione.join('\t')) && (!Number.isFinite(inizio) || ora >= inizio)) nati.add(sha);
    }
  }
  return nati;
}

/** I commit di `testa` nati qui da `dal` che `ref` non contiene, dal più vecchio; null se `dal` non è un'ora. */
export function commitFuoriDa(root, ref, testa, { dal = '', escludi = '' } = {}) {
  if (!Number.isFinite(Date.parse(String(dal || '')))) return null;
  const g = gitIn(root);
  const fuori = lineaPrincipale(g).filter((x) => x !== `refs/heads/${escludi}`);
  const r = g(['log', '--no-merges', '--right-only', '--cherry-pick', '--format=%H', `${ref}...${testa}`, ...fuori.map((x) => `^${x}`)]);
  if (!r.ok || !r.out) return [];
  const portati = giaPortati(g, ref, fuori);
  const nati = natiQui(root, { dal });
  return r.out.split(/\r?\n/).map((l) => l.trim()).filter((sha) => nati.has(sha) && !portati.has(sha)).reverse();
}

/**
 * Un altro worktree dello stesso deposito con commit nati da `dal` (l'inizio del lavoro) che la cartella posizionata
 * non contiene (#772.1). Non contano la linea principale né i commit già portati qui con un cherry-pick.
 * @returns {null | { cartella: string, ramo: string, radice: string, commit: string[] }} i commit dal più vecchio
 */
export function lavoroInUnAltroWorktree(root, { dal = '' } = {}) {
  if (!Number.isFinite(Date.parse(String(dal || '')))) return null;
  const g = gitIn(root);
  const top = g(['rev-parse', '--show-toplevel']);
  const elenco = g(['worktree', 'list', '--porcelain']);
  if (!top.ok || !elenco.ok) return null;
  const radice = percorsoVero(top.out);
  for (const blocco of elenco.out.split(/\r?\n\s*\r?\n/)) {
    const righe = blocco.split(/\r?\n/);
    const campo = (nome) => (righe.find((r) => r.startsWith(`${nome} `)) || '').slice(nome.length + 1).trim();
    const cartella = campo('worktree');
    const testa = campo('HEAD');
    // Una cartella sparita (worktree da potare) non è dove si lavora adesso.
    if (!cartella || !/^[0-9a-f]{7,64}$/i.test(testa) || righe.includes('bare') || !existsSync(cartella)) continue;
    if (percorsoVero(cartella) === radice) continue;
    const commit = commitFuoriDa(root, 'HEAD', testa, { dal });
    if (commit && commit.length) return { cartella: percorsoVero(cartella), ramo: campo('branch').replace(/^refs\/heads\//, ''), radice, commit };
  }
  return null;
}
