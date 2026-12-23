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

/** I worktree del deposito: { cartella, testa, ramo }, senza quelli nudi o spariti (da potare: lì non si lavora adesso). */
function worktree(g) {
  const elenco = g(['worktree', 'list', '--porcelain']);
  if (!elenco.ok) return [];
  return elenco.out.split(/\r?\n\s*\r?\n/).map((blocco) => {
    const righe = blocco.split(/\r?\n/);
    const campo = (nome) => (righe.find((r) => r.startsWith(`${nome} `)) || '').slice(nome.length + 1).trim();
    return { cartella: campo('worktree'), testa: campo('HEAD'), ramo: campo('branch').replace(/^refs\/heads\//, ''), nudo: righe.includes('bare') };
  }).filter((w) => w.cartella && /^[0-9a-f]{7,64}$/i.test(w.testa) && !w.nudo && existsSync(w.cartella));
}

// Di queste, quelle che scrivono un contenuto nuovo. Le altre (amend, rebase, cherry-pick, am) rifanno un commit che
// c'era già, e tengono autore, data d'autore e titolo dell'originale.
const HA_SCRITTO_DA_ZERO = /^(?:commit(?: \((?:initial|merge)\))?|revert): /;
const FIRMA = '%an%x00%ae%x00%at%x00%s';

/**
 * I commit fatti in questo deposito da `dal` (senza, da sempre): lo dice il reflog, che un commit scaricato non ha e la
 * sua data, scritta da chi l'ha fatto, non può fingere. `nati` è ciò che un lavoro può chiamare suo (#1736); `copie` i
 * commit rifatti qui da un originale scaricato: un rebase non fa diventare proprio il lavoro di un altro. Gli originali
 * che stanno già su `ref`, il ramo del lavoro, sono del lavoro anche se scaricati.
 * @returns {{ nati: Set<string>, copie: Set<string> }}
 */
export function fattiQui(root, { dal = '', ref = '' } = {}) {
  const inizio = Math.floor(Date.parse(String(dal || '')) / 1000);
  const g = gitIn(root);
  const leggi = (dove, cosa) => gitIn(dove)(['log', '-g', '--date=unix', `--format=%H%x09%gd%x09${FIRMA}%x09%gs`, cosa, '--']);
  const voci = [];
  for (const r of [leggi(root, '--branches'), ...worktree(g).map((w) => leggi(w.cartella, 'HEAD'))]) {
    const ultima = new Map();
    for (const riga of r.ok ? r.out.split(/\r?\n/) : []) {
      // Il titolo può avere un tab dentro, l'azione anche: la forma dell'azione dice dove comincia.
      const [sha, quando = '', ...resto] = riga.split('\t');
      const i = resto.findIndex((_, n) => n > 0 && HA_FATTO_UN_COMMIT.test(resto.slice(n).join('\t')));
      const [, punta = '', ora = ''] = /^(.*)@\{(\d+)\}$/.exec(quando) || [];
      const voce = { sha, ora: Number(ora), azione: i > 0 ? resto.slice(i).join('\t') : '', firma: resto.slice(0, i > 0 ? i : 1).join('\t'), prima: '' };
      // Il reflog va dalla voce più nuova: quella dopo, sulla stessa punta, è il commit che un amend ha corretto.
      if (ultima.has(punta)) ultima.get(punta).prima = sha;
      ultima.set(punta, voce);
      if (voce.azione) voci.push(voce);
    }
  }
  const delRamo = ref ? g(['log', `--format=${FIRMA}`, ref, ...lineaPrincipale(g).map((x) => `^${x}`), '--']) : { ok: false };
  const firme = new Set(delRamo.ok ? delRamo.out.split(/\r?\n/) : []);
  const miei = new Set();
  const prendi = (v) => { miei.add(v.sha); firme.add(v.firma); };
  for (const v of voci) if (HA_SCRITTO_DA_ZERO.test(v.azione)) prendi(v);
  // Dalla voce più vecchia: un amend che cambia titolo o data si riconosce dal commit che ha corretto.
  for (const v of voci.reverse()) {
    if (firme.has(v.firma) || (v.azione.startsWith('commit (amend)') && miei.has(v.prima))) prendi(v);
  }
  const nelLavoro = voci.filter((v) => !Number.isFinite(inizio) || v.ora >= inizio).map((v) => v.sha);
  return { nati: new Set(nelLavoro.filter((s) => miei.has(s))), copie: new Set(nelLavoro.filter((s) => !miei.has(s))) };
}

/** I commit di `testa` nati qui da `dal` che `ref` non contiene, dal più vecchio; null se `dal` non è un'ora. */
export function commitFuoriDa(root, ref, testa, { dal = '', escludi = '', nati = () => fattiQui(root, { dal, ref }).nati } = {}) {
  if (!Number.isFinite(Date.parse(String(dal || '')))) return null;
  const g = gitIn(root);
  const fuori = lineaPrincipale(g).filter((x) => x !== `refs/heads/${escludi}`);
  const r = g(['log', '--no-merges', '--right-only', '--cherry-pick', '--format=%H', `${ref}...${testa}`, ...fuori.map((x) => `^${x}`)]);
  if (!r.ok || !r.out) return [];
  const portati = giaPortati(g, ref, fuori);
  const miei = nati();
  return r.out.split(/\r?\n/).map((l) => l.trim()).filter((sha) => miei.has(sha) && !portati.has(sha)).reverse();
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
  if (!top.ok) return null;
  const radice = percorsoVero(top.out);
  // Un reflog solo per tutti i worktree: sul PC dell'owner sono decine.
  let letti = null;
  const nati = () => (letti ||= fattiQui(root, { dal, ref: 'HEAD' }).nati);
  for (const { cartella, testa, ramo } of worktree(g)) {
    if (percorsoVero(cartella) === radice) continue;
    const commit = commitFuoriDa(root, 'HEAD', testa, { dal, nati });
    if (commit && commit.length) return { cartella: percorsoVero(cartella), ramo, radice, commit };
  }
  return null;
}
