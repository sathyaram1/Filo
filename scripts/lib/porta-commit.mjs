// I passi di git che i ruoli non lanciano da sé: l'owner li ha affidati a uno strumento invece che a un permesso in più
// (D-359, #1647). Ognuno prende solo roba di questo lavoro, mai main, mai una spinta: limiti contro l'errore, non contro un
// agente ostile (docs/ROUTINE-AUTH-SPEC.md, «Checkout e cherry-pick»). Prove: tests/unit/portaCommit.test.mjs.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { currentBranch, gitIn, isProtectedBranch, readExpectation, rigaDiErrore } from './branch-integrity.mjs';
import { dentroIlRepo } from './dentro-il-repo.mjs';
import { originDelServer, ramoAccettabile, urlSenzaSegreti } from './git-server.mjs';
import { statoDirectory } from './dirty-tree.mjs';
import { commitFuoriDa, fattiQui, giaPortati } from './lavoro-altrove.mjs';
import { leggiTentativo } from './tentativi.mjs';

const EDITOR_MUTO = ['-c', 'core.editor=true'];
const corti = (lista) => lista.map((c) => c.slice(0, 12)).join(' ');
const no = (...righe) => ({ ok: false, righe });
const si = (...righe) => ({ ok: true, righe });

/** git in `root`, con un'identità di riserva solo dove la macchina non ne ha una: senza, nessun commit parte. */
function gitCheCommitta(root) {
  const g = gitIn(root);
  const chi = g(['config', 'user.email']);
  const riserva = chi.ok && chi.out ? [] : ['-c', 'user.name=claude-local', '-c', 'user.email=claude@local'];
  return (args) => g([...riserva, ...args]);
}

const nellaGitDir = (g, root, nome) => {
  const p = g(['rev-parse', '--git-path', nome]);
  return p.ok ? resolve(root, p.out) : '';
};
const inGitDir = (g, root, nome) => { const p = nellaGitDir(g, root, nome); return !!p && existsSync(p); };

/** I file ancora in conflitto, coi nomi interi (anche con accenti e spazi). */
function inConflitto(g) {
  const r = g(['diff', '--name-only', '--diff-filter=U', '-z']);
  return r.ok ? r.out.split('\0').filter(Boolean) : [];
}

/** I file in conflitto che chi rilancia ha sistemato entrano nell'indice; '' o il perché non si può. */
function raccogliRisolti(g, root) {
  const file = inConflitto(g);
  const coiSegni = file.filter((f) => {
    try { return /^(<{7}|>{7}) /m.test(readFileSync(resolve(root, f), 'utf8')); } catch (_) { return false; }
  });
  if (coiSegni.length) return `restano segni di conflitto in ${coiSegni.join(', ')}: risolvili e rilancia lo stesso comando.`;
  if (!file.length) return '';
  const r = g(['--literal-pathspecs', 'add', '-A', '--', ...file]);
  return r.ok ? '' : `git add non riesce: ${rigaDiErrore(r.out)}`;
}

const fermoSulConflitto = (g, root, rilancio) => no(
  `conflitto in ${inConflitto(g).join(', ')} (cartella ${root}).`,
  `Risolvi i file tenendo le due intenzioni, senza git add né git commit, poi ${rilancio}: chiude e finisce da sé.`,
);

/** Porta avanti un cherry-pick finché c'è: un commit rimasto vuoto si tiene, con la riga che dice da dove viene. */
function finisci(g, root, primo) {
  let r = primo;
  while (!r.ok) {
    if (inConflitto(g).length) return fermoSulConflitto(g, root, 'rilancia porta-commit senza altro');
    if (!inGitDir(g, root, 'CHERRY_PICK_HEAD') || !g(['diff', '--cached', '--quiet']).ok) {
      const motivo = rigaDiErrore(r.out);
      if (inGitDir(g, root, 'sequencer')) g(['cherry-pick', '--quit']);
      return no(`git cherry-pick non riesce: ${motivo}`);
    }
    const c = g(['commit', '--allow-empty', '--no-edit', '--cleanup=strip']);
    if (!c.ok) return no(`il commit rimasto vuoto non si chiude: ${rigaDiErrore(c.out)}`);
    if (!inGitDir(g, root, 'sequencer')) break;
    r = g([...EDITOR_MUTO, 'cherry-pick', '--continue']);
  }
  return null;
}

/**
 * `porta-commit [<sha>…]`: porta quei commit sul ramo assegnato della cartella posizionata, da qualunque worktree dello
 * stesso deposito. Fuori dal ramo assegnato ci torna prima; senza sha porta quelli del ramo lasciato nati in questo
 * lavoro. Un commit che non è nato qui durante il lavoro (scaricato, o di prima) si rifiuta. Rilanciato dopo un conflitto
 * risolto, finisce. `aMeta`: l'operazione di git in corso, '' se nessuna. → { ok, righe }
 */
export function portaCommit({ root, sha = [], aMeta = '' } = {}) {
  const g = gitCheCommitta(root);
  const attesa = readExpectation(root) || {};
  const qui = currentBranch(root);
  const ramo = String(attesa.branch || '') || qui;
  if (!ramo) return no('la cartella non è su un ramo e non so qual è quello del lavoro.');
  if (isProtectedBranch(ramo)) return no(`"${ramo}" è la linea principale: i commit di un lavoro non ci vanno.`);

  if (aMeta) {
    if (aMeta !== 'un cherry-pick' || qui !== ramo) return no(`${aMeta} è a metà${qui ? ` su "${qui}"` : ''}: chiudi o annulla quello, poi rilancia.`);
    if (sha.length) return no('un cherry-pick è a metà: rilancia porta-commit senza commit per finirlo, gli altri dopo.');
    const errore = raccogliRisolti(g, root);
    if (errore) return no(errore);
    const fermo = finisci(g, root, g([...EDITOR_MUTO, 'cherry-pick', '--continue']));
    return fermo || si(`Commit portati su "${ramo}", punta ${g(['rev-parse', '--short=12', 'HEAD']).out}.`);
  }

  const st = statoDirectory(root);
  if (!st.ok) return no(`non so cosa c'è fuori dai commit: ${st.motivo}`);
  if (st.lines.length) return no(`la cartella ha modifiche fuori dai commit (${st.lines.slice(0, 3).join(', ')}): committale dove sei (git add -A && git commit), poi rilancia.`);

  const righe = [];
  let chiesti = [];
  for (const s of sha) {
    const intero = /^[0-9a-f]{7,64}$/i.test(s) ? g(['rev-parse', '--verify', '--quiet', `${s}^{commit}`]) : { ok: false };
    if (!intero.ok) return no(`«${s}» non è un commit di questo deposito.`);
    if (g(['rev-parse', '--verify', '--quiet', `${intero.out}^2`]).ok) return no(`${s} è una fusione: porta i commit che contiene.`);
    chiesti.push(intero.out);
  }
  if (chiesti.length) {
    const { nati, copie } = fattiQui(root, { dal: attesa.since, ref: `refs/heads/${ramo}` });
    const rifatti = chiesti.filter((c) => copie.has(c));
    if (rifatti.length) return no(`${corti(rifatti)}: ${rifatti.length === 1 ? 'è rifatto' : 'sono rifatti'} qui (rebase, cherry-pick, amend) da un commit che non è nato in questo lavoro. Il lavoro di altri non si porta nemmeno così, e se ti serve lo dici nel report.`);
    const estranei = chiesti.filter((c) => !nati.has(c));
    if (estranei.length) return no(`${corti(estranei)}: non ${estranei.length === 1 ? 'è nato' : 'sono nati'} qui durante questo lavoro. Porto solo i commit fatti in questo deposito${attesa.since ? ` dal ${attesa.since}` : ''}; il lavoro di altri non si porta, e se ti serve lo dici nel report.`);
  } else {
    if (qui === ramo) return no(`la cartella è già su "${ramo}": di' quali commit portarci (porta-commit <sha>…, dal più vecchio).`);
    const dove = `refs/heads/${ramo}`;
    const { nati, copie } = fattiQui(root, { dal: attesa.since, ref: dove });
    const fuori = (quali) => commitFuoriDa(root, dove, 'HEAD', { dal: attesa.since, escludi: qui, nati: () => quali });
    const trovati = fuori(nati);
    if (!trovati) return no(`non so quando è iniziato il lavoro: di' quali commit portare su "${ramo}" (porta-commit <sha>…, dal più vecchio).`);
    chiesti = trovati;
    const lasciati = fuori(copie);
    if (lasciati.length) righe.push(`Lasciati dove sono, perché rifatti da commit non nati in questo lavoro: ${corti(lasciati)}.`);
  }
  if (qui !== ramo) {
    const c = g(['checkout', '-q', ramo, '--']);
    if (!c.ok) return no(`la cartella non torna su "${ramo}": ${rigaDiErrore(c.out)}`);
    righe.push(`Cartella di nuovo su "${ramo}".`);
  }
  const portati = giaPortati(g, 'HEAD');
  const daPortare = chiesti.filter((c) => !portati.has(c) && !g(['merge-base', '--is-ancestor', c, 'HEAD']).ok);
  if (!daPortare.length) return si(...righe, `Nessun commit da portare: "${ramo}" ${chiesti.length ? 'li ha già' : 'ha già tutto il lavoro nato qui'}.`);
  const fermo = finisci(g, root, g(['cherry-pick', '-x', '--keep-redundant-commits', ...daPortare]));
  if (fermo) return no(...righe, ...fermo.righe);
  return si(...righe, `Portati su "${ramo}": ${corti(daPortare)}. Punta ${g(['rev-parse', '--short=12', 'HEAD']).out}.`);
}

/** Il clone del server in cui si può committare: fuori da Filo, con l'origin giusto e sul ramo di questo lavoro. '' o il perché no. */
function cloneInservibile(g, dir, root, assegnato) {
  if (!existsSync(resolve(dir, '.git'))) return `in ${dir} non c'è un clone.`;
  if (root && cloneDentroIlRepo(dir, root)) return `${dir} sta dentro il checkout di Filo, non è il clone del server.`;
  const origin = g(['remote', 'get-url', 'origin']);
  if (!origin.ok || !originDelServer(origin.out)) return `l'origin di ${dir} è «${origin.ok ? urlSenzaSegreti(origin.out) : 'assente'}», non filo-security.`;
  const ramo = currentBranch(dir);
  if (!ramo || isProtectedBranch(ramo)) return `il clone ${dir} è ${ramo ? `su "${ramo}"` : 'staccato, su nessun ramo'}: serve il ramo del lavoro.`;
  if (!assegnato) return 'non so qual è il ramo di questo lavoro: la cartella di Filo non l\'ha posizionata dispatch.';
  if (ramo !== assegnato) return `il clone ${dir} è su "${ramo}", ma il ramo di questo lavoro è "${assegnato}".`;
  return '';
}

// Quale tentativo è a metà nel clone, e da quale punta: git non lo dice, uno squash fermo non lascia MERGE_HEAD.
const A_META = 'filo-porta-ramo';

/**
 * `porta-ramo <clone> <ramo>`: il lavoro di `origin/<ramo>` nel ramo del clone, come un commit solo di chi riparte
 * (#2433). Solo un tentativo che dispatch ha scritto in questa consegna. Rilanciato dopo un conflitto risolto, chiude
 * il commit. → { ok, righe }
 */
export function portaRamoServer({ clone, ramo, root = '', aMeta = '' } = {}) {
  if (!String(clone || '').trim() || !ramoAccettabile(ramo)) return no('porta-ramo vuole la cartella del clone del server e il ramo da portarci.');
  const dir = resolve(String(clone));
  const g = gitCheCommitta(dir);
  const attesa = readExpectation(root) || {};
  const inutile = cloneInservibile(g, dir, root, String(attesa.branch || ''));
  if (inutile) return no(inutile);
  const tentativi = Array.isArray(attesa.tentativi) ? attesa.tentativi : [];
  if (!tentativi.includes(ramo)) {
    return no(`${ramo} non è un tentativo di prima di questo lavoro: ${tentativi.length ? `si portano solo ${tentativi.join(', ')}` : 'questa consegna non ne ha'}. Il lavoro di altri non si porta.`);
  }
  // L'elenco sta in un file che chi lavora può scrivere; il nome del ramo no: con un altro il server rifiuta la spinta.
  const suo = leggiTentativo(ramo);
  const mio = leggiTentativo(currentBranch(dir));
  if (suo && mio && suo.id !== mio.id) return no(`${ramo} è il lavoro di un altro feedback, anche se l'elenco della consegna lo nomina. Il lavoro di altri non si porta.`);
  const segno = nellaGitDir(g, dir, A_META);
  const punta = g(['rev-parse', 'HEAD']).out;
  // Un `git reset` di chi rinuncia toglie SQUASH_MSG, un commit a mano sposta la punta: in tutti e due il segno è scaduto.
  const [fermo, daPunta] = inGitDir(g, dir, A_META) && inGitDir(g, dir, 'SQUASH_MSG') ? readFileSync(segno, 'utf8').trim().split(' ') : [];
  const aMetaMio = daPunta === punta && ['', 'la risoluzione di un conflitto'].includes(aMeta) ? fermo : '';
  if (aMetaMio && aMetaMio !== ramo) return no(`${aMetaMio} è a metà nel clone: finiscilo rilanciando porta-ramo con quello, poi porta ${ramo}.`);
  if (aMeta && !aMetaMio) return no(`${aMeta} è a metà nel clone: chiudi o annulla quello, poi rilancia.`);
  if (aMetaMio) {
    const errore = raccogliRisolti(g, dir);
    if (errore) return no(errore);
  } else {
    const st = statoDirectory(dir);
    if (!st.ok || st.lines.length) return no(`il clone ha modifiche fuori dai commit (${st.ok ? st.lines.slice(0, 3).join(', ') : st.motivo}): committale, poi rilancia.`);
    if (!g(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${ramo}^{commit}`]).ok) return no(`nel clone non c'è origin/${ramo}: quel tentativo non aveva una parte server, o il nome è sbagliato.`);
    writeFileSync(segno, `${ramo} ${punta}\n`);
    const m = g(['merge', '--squash', `refs/remotes/origin/${ramo}`]);
    if (!m.ok && inConflitto(g).length) return fermoSulConflitto(g, dir, 'rilancia lo stesso comando');
    if (!m.ok) {
      rmSync(segno, { force: true });
      return no(`git merge --squash non riesce: ${rigaDiErrore(m.out)}`);
    }
  }
  if (g(['diff', '--cached', '--quiet']).ok) {
    // Senza il reset resta il messaggio dello squash, e il commit dopo lo prenderebbe per suo.
    g(['reset', '-q']);
    rmSync(segno, { force: true });
    return si(`Niente da portare: il ramo del clone ha già il lavoro di ${ramo}, o hai tenuto tutta la versione di qui.`);
  }
  const c = g(['commit', '-q', '-m', `${ramo} portato sul ramo nuovo`]);
  if (!c.ok) return no(`il commit non parte: ${rigaDiErrore(c.out)}`);
  rmSync(segno, { force: true });
  return si(`${ramo} portato sul ramo "${currentBranch(dir)}" del clone, commit ${g(['rev-parse', '--short=12', 'HEAD']).out}. Restano spinta e ramo-server.`);
}

/** `punta-nuova <clone>`: un commit vuoto sul ramo del clone, perché la suite di GitHub giri di nuovo. → { ok, righe } */
export function puntaNuovaServer({ clone, root = '', aMeta = '' } = {}) {
  if (!String(clone || '').trim()) return no('punta-nuova vuole la cartella del clone del server.');
  const dir = resolve(String(clone));
  const g = gitCheCommitta(dir);
  const inutile = cloneInservibile(g, dir, root, String((readExpectation(root) || {}).branch || ''));
  if (inutile) return no(inutile);
  if (aMeta) return no(`${aMeta} è a metà nel clone: chiudi o annulla quello, poi rilancia.`);
  if (!g(['diff', '--cached', '--quiet']).ok) return no('il clone ha modifiche pronte e non committate: finirebbero nel commit vuoto. Committale, poi rilancia.');
  const c = g(['commit', '-q', '--allow-empty', '-m', 'rilancio della suite']);
  if (!c.ok) return no(`il commit non parte: ${rigaDiErrore(c.out)}`);
  return si(`Punta nuova sul ramo "${currentBranch(dir)}" del clone: ${g(['rev-parse', '--short=12', 'HEAD']).out}. Restano spinta e ramo-server.`);
}
