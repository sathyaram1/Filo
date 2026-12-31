// Il ramo del lavoro su origin prima che il server registri qualcosa: rilascio, riallineamento, fermata, spinta del server.
// Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { execFileSync } from './lanci-nascosti.cjs';
import { isProtectedBranch, headSha, checkDelivery, readExpectation } from './branch-integrity.mjs';
import { statoDirectory } from './dirty-tree.mjs';
import { bigliettoFinito, leggiMarcatoreBiglietto } from './routine-ticket.mjs';
import { copieInScena, spedibileSenzaCopie, escludiInLocale, installaControlloSpedizione } from './copie-di-dati.mjs';
import { RIMEDIO_SEGRETO, elencoSegreti, segretiInScena } from './segreti-nel-lavoro.mjs';
import { isRoutineInstance } from './routine-role.mjs';
import { leaseAtteso } from './lease-atteso.mjs';

/**
 * Spedisce il ramo corrente su origin, prima del rilascio. L'hook di
 * salvataggio parte solo su Edit/Write: un `git commit` fatto a mano dal
 * worker restava a terra, e il contenitore moriva con lui (giro del 14/09).
 *
 * Salta (ok, skipped) con una HEAD staccata o su un ramo protetto — la stessa
 * regola dell'hook e di finish-local (lib/branch-integrity.isProtectedBranch:
 * main, master, il default dichiarato da origin). Prima un push normale; se
 * git lo rifiuta per storia divergente (un rebase), --force-with-lease col
 * valore atteso di leaseAtteso: se qualcun altro ha spinto nel frattempo il
 * rinvio non parte, ed è giusto così. Un fallimento torna con la causa: chi
 * chiama NON rilascia.
 */
export function pushRamoCorrente(root, { exec = execFileSync, env = process.env } = {}) {
  const run = (args) => {
    try {
      return { ok: true, out: String(exec('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '').trim() };
    } catch (e) {
      const testo = String((e && (e.stderr || e.stdout)) || (e && e.message) || '').trim();
      return { ok: false, out: testo };
    }
  };
  const head = run(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!head.ok) return { ok: false, skipped: false, branch: '', reason: `stato di git illeggibile: ${head.out}` };
  const ramo = head.out;
  if (ramo === 'HEAD') return { ok: true, skipped: true, branch: '', reason: 'HEAD staccata: nessun ramo da spedire' };
  const def = run(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  const principale = def.ok ? def.out.replace(/^origin\//, '') : '';
  if (isProtectedBranch(ramo, principale)) return { ok: true, skipped: true, branch: ramo, reason: `'${ramo}' è un ramo protetto: non si spedisce da qui` };
  // La destinazione si dichiara sulla riga stessa (sorgente:destinazione),
  // come nell'hook: una sentinella negli unit test la cerca lì.
  // Come l'hook: una copia dei dati del server nei commit da spedire si toglie dalla loro storia, o il ramo non parte (#1108).
  let copie = { stato: 'pulito', avviso: '' };
  try {
    copie = spedibileSenzaCopie(root, autoreDeiCommit(root, env));
  } catch (_) { /* senza elenco si spedisce come prima: la sentinella resta la seconda rete */ }
  if (copie.stato === 'fermo') return { ok: false, skipped: false, branch: ramo, reason: copie.avviso };
  try { installaControlloSpedizione(root); } catch (_) { /* il controllo qui sopra c'è già stato */ }
  const avviso = copie.avviso ? { avviso: copie.avviso } : {};
  // La punta spinta va al rilascio: senza, il registro della fiducia vede un commit fuori registro (#2021).
  const spinta = () => {
    const h = run(['rev-parse', 'HEAD']);
    return h.ok && /^[0-9a-f]{40}$/.test(h.out) ? { punta: h.out } : {};
  };
  const push = run(['push', 'origin', `HEAD:refs/heads/${ramo}`]);
  if (push.ok) return { ok: true, skipped: false, branch: ramo, ...spinta(), ...avviso };
  // «! [remote rejected]» è il SERVER che dice di no (un pre-receive, una
  // regola del repo, il push protection): non è storia divergente, un rebase
  // non lo cura e il lease non si tenta (verifica del giro 4, stessa regola
  // dell'hook di salvataggio).
  if (/\[remote rejected\]/i.test(push.out)) {
    return { ok: false, skipped: false, branch: ramo, reason: `il server remoto ha rifiutato il push (una regola del repo, un pre-receive, il push protection?): ${pulisciGit(push.out)}` };
  }
  if (/rejected|non-fast-forward|fetch first|stale info/i.test(push.out)) {
    const atteso = leaseAtteso(root, ramo, { exec });
    if (!atteso) {
      return { ok: false, skipped: false, branch: ramo, reason: `storia divergente, e il rinvio con --force-with-lease non parte: su origin '${ramo}' è a un commit che questo ramo non ha mai avuto (qualcun altro ha spinto su '${ramo}'?)` };
    }
    const lease = run(['push', 'origin', `HEAD:refs/heads/${ramo}`, `--force-with-lease=refs/heads/${ramo}:${atteso}`]);
    if (lease.ok) return { ok: true, skipped: false, branch: ramo, forced: true, ...spinta(), ...avviso };
    return { ok: false, skipped: false, branch: ramo, reason: `storia divergente, e anche --force-with-lease è stato rifiutato (qualcun altro ha spinto su '${ramo}'?): ${pulisciGit(lease.out)}` };
  }
  return { ok: false, skipped: false, branch: ramo, reason: pulisciGit(push.out) };
}

/** Chi firma i commit che fanno gli strumenti: la routine col suo nome; fuori, `fuori` ({} = l'identità di git). */
export function autoreDeiCommit(root, env = process.env, fuori = {}) {
  return isRoutineInstance(root, { env }) ? { nome: 'claude-routine', email: 'claude@routine' } : fuori;
}

/**
 * Le righe di novità che il ramo ha sotto versioni già uscite, riportate in cima e committate (#2057): lo fa chi
 * riallinea dopo il rebase, e lo rifà la consegna del riallineamento prima di spedire. Non ferma mai la consegna.
 */
export async function riportaNelClone(root, { commit = false, env = process.env } = {}) {
  const { riportaInCima } = await import('./novita-in-cima.mjs');
  const autore = autoreDeiCommit(root, env);
  return riportaInCima(root, { commit, aMeta: (r) => operazioneGitInCorso(r), identita: autore.nome ? autore : null });
}

/** Il riporto delle novità davanti alla spedizione di un riallineamento: dice solo quando ha fatto qualcosa o non ci è riuscito. */
export async function novitaPrimaDiSpedire(root, log) {
  const { testoRiportaInCima } = await import('./novita-in-cima.mjs');
  const r = await riportaNelClone(root, { commit: true });
  if (!r.ok || r.spostate.length) for (const riga of testoRiportaInCima(r)) log(riga);
  return r;
}

/** La consegna porta una domanda che ferma il lavoro (o il vecchio --stop)? Senza `blocca` blocca. PURA. */
export function domandaCheFerma({ ferma = false, domanda = null } = {}) {
  return ferma === true || !!(domanda && typeof domanda === 'object' && domanda.blocca !== false);
}

/**
 * La consegna di un riallineamento: il marcatore del correttore porta in `dal` il commit verificato. Una che si ferma
 * con una domanda che blocca non riallinea niente. Regola unica per dispatch --record-fixed e deliver fixed. PURA.
 */
export function consegnaDiRiallineamento(marcatore, { ferma = false, domanda = null } = {}) {
  return !!(marcatore && marcatore.role === 'fixer' && marcatore.dal) && !domandaCheFerma({ ferma, domanda });
}

/**
 * Un riallineamento si registra solo se su origin c'è (#1964): registrato col ramo remoto fermo al commit verificato,
 * chi verificava dopo trovava un diff vuoto. La punta contiene la linea principale, parte, e origin la rilegge uguale.
 * → { ok, branch, punta, main, forced } | { ok:false, tipo: 'base'|'ramo'|'spedizione', reason }
 */
// `presa`: origin/main alla presa in carico. Se main va avanti dopo il rebase (il fetch di finish:check) la punta basta
// che contenga quello: il cancello la riallinea comunque, e rifare rebase e unit costava un giro a biglietto (#2236).
export function spedisciRiallineamento(root, { exec = execFileSync, env = process.env, base = 'refs/remotes/origin/main', presa = '' } = {}) {
  const run = (args) => {
    try {
      return { ok: true, out: String(exec('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '').trim() };
    } catch (e) {
      return { ok: false, out: String((e && (e.stderr || e.stdout)) || (e && e.message) || '').trim() };
    }
  };
  const punta = run(['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!punta.ok || !punta.out) return { ok: false, tipo: 'ramo', reason: `stato di git illeggibile: ${pulisciGit(punta.out)}` };
  const nomeMain = base.replace(/^refs\/remotes\//, '');
  const main = run(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  if (!main.ok || !main.out) return { ok: false, tipo: 'base', reason: `qui non c'è ${nomeMain}, la linea principale su cui si rifà la base` };
  const contiene = (sha) => run(['merge-base', '--is-ancestor', sha, punta.out]).ok;
  const minimo = String(presa || '').trim().toLowerCase();
  const indietro = !contiene(main.out);
  if (indietro && !(/^[0-9a-f]{40}$/.test(minimo) && contiene(minimo))) {
    const daQuale = /^[0-9a-f]{40}$/.test(minimo) ? `né ${nomeMain} della presa in carico (${minimo.slice(0, 9)})` : '';
    return { ok: false, tipo: 'base', reason: `la punta ${punta.out.slice(0, 9)} non contiene ${nomeMain} (${main.out.slice(0, 9)})${daQuale ? `, ${daQuale}` : ''}: il rebase non c'è, o è partito da una linea principale più vecchia di quella scaricata` };
  }
  const avanti = indietro
    ? `${nomeMain} è andata avanti dopo il tuo rebase (ora ${main.out.slice(0, 9)}): la punta contiene quella della presa in carico (${minimo.slice(0, 9)}), e il resto lo riallinea il cancello prima di fondere. Non serve un altro rebase.`
    : '';
  const p = pushRamoCorrente(root, { exec, env });
  if (!p.ok) return { ok: false, tipo: 'spedizione', branch: p.branch, reason: `il ramo${p.branch ? ` '${p.branch}'` : ''} non arriva su origin: ${p.reason}` };
  if (p.skipped) return { ok: false, tipo: 'ramo', branch: p.branch, reason: `il ramo non parte: ${p.reason}` };
  // La spedizione può rifare i commit per togliere una copia dei dati: si confronta la punta di adesso.
  const dopo = run(['rev-parse', '--verify', 'HEAD^{commit}']);
  const ref = `refs/heads/${p.branch}`;
  const remoto = run(['ls-remote', 'origin', ref]);
  if (!remoto.ok) return { ok: false, tipo: 'spedizione', branch: p.branch, reason: `spedito, ma non riesco a rileggere '${p.branch}' su origin: ${pulisciGit(remoto.out)}` };
  const riga = remoto.out.split('\n').map((l) => l.trim().split(/\s+/)).find((c) => c[1] === ref);
  const su = riga ? riga[0].toLowerCase() : '';
  if (!dopo.ok || su !== dopo.out.toLowerCase()) {
    return { ok: false, tipo: 'spedizione', branch: p.branch, reason: `su origin '${p.branch}' ${su ? `è a ${su.slice(0, 9)}` : 'non c\'è'}, non alla punta della cartella ${dopo.out.slice(0, 9)}` };
  }
  const avviso = [p.avviso, avanti].filter(Boolean).join('\n');
  return { ok: true, branch: p.branch, punta: dopo.out, main: indietro ? minimo : main.out, forced: !!p.forced, ...(avviso ? { avviso } : {}) };
}

/** Il rifiuto di un riallineamento non spedito, uguale dalle due strade di consegna. PURA. */
export function testoRiallineamentoNonSpedito(sped) {
  return [
    `Riallineamento NON consegnato: ${sped.reason}.`,
    'Il server non ha registrato niente: chi verifica dopo di te legge il ramo da origin, e senza il rebase lì troverebbe il commit già verificato.',
    sped.tipo === 'spedizione'
      ? 'Non spingere a mano: in cloud il controllo dei permessi ferma il push. Se la causa sta nel ramo (una copia dei dati o un segreto, detti qui sopra) sistemala e rilancia lo stesso comando; altrimenti è un guasto: fai la domanda di fine sessione e rilascia con --guasto "guasto: github: <il messaggio qui sopra>" --senza-push. Il lavoro resta sul suo ramo e riparte quando il manutentore lo sblocca.'
      : sped.tipo === 'base'
        ? 'Rifai la base sulla linea principale (`git fetch origin main`, poi `git rebase origin/main`), poi rilancia lo stesso comando. Gli unit non li rifai per intero: solo le prove dei file che questo rebase mette in conflitto, se ce ne sono; quelli sulla fusione li rifà il cancello.'
        : 'Riporta la cartella sul ramo del lavoro, a rebase finito, poi rilancia lo stesso comando.',
  ].join('\n');
}

export { leaseAtteso };

/**
 * Committa quello che è rimasto fuori dai commit, prima di spedire. L'hook di
 * salvataggio parte solo su Edit/Write: un file nato da una shell (rm, mv, un
 * generatore) al rilascio non era in nessun commit, il rilascio spediva HEAD,
 * diceva «spedito» e quel lavoro moriva col contenitore (giro del 14/09,
 * verifica). Stesse regole dell'hook: niente commit su un ramo protetto o a
 * HEAD staccata; l'autore dice la provenienza (routine o locale). Torna
 * { ok, skipped, committed: [file…], reason }: un `ok` falso ferma il rilascio.
 * `perche` va nel messaggio del commit: il rilascio, o la spinta del server.
 */
export function commitRestante(root, { exec = execFileSync, env = process.env, perche = 'rilascio' } = {}) {
  const run = (args) => {
    try {
      return { ok: true, out: String(exec('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '').trim() };
    } catch (e) {
      return { ok: false, out: String((e && (e.stderr || e.stdout)) || (e && e.message) || '').trim() };
    }
  };
  const head = run(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!head.ok) return { ok: false, skipped: false, committed: [], reason: `stato di git illeggibile: ${head.out}` };
  // Prima della HEAD staccata: durante un rebase la HEAD È staccata, e un
  // rilascio che «salta» in silenzio lascerebbe il ramo a metà e mai su
  // origin. Qui si dice cosa finire, e il rilascio si ferma.
  const aMeta = operazioneGitInCorso(root, { exec });
  if (aMeta) return { ok: false, skipped: false, committed: [], reason: `${aMeta} è a metà: finiscila prima (risolvi i file, git add, poi git rebase --continue o git commit), o metterei in commit i segni di conflitto` };
  if (head.out === 'HEAD') return { ok: true, skipped: true, committed: [], reason: 'HEAD staccata: non committo' };
  const def = run(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  const principale = def.ok ? def.out.replace(/^origin\//, '') : '';
  if (isProtectedBranch(head.out, principale)) return { ok: true, skipped: true, committed: [], reason: `'${head.out}' è un ramo protetto: non committo` };
  const st = statoDirectory(root);
  if (!st.ok) return { ok: false, skipped: false, committed: [], reason: `non so cosa c'è fuori dai commit: ${st.motivo}` };
  if (!st.lines.length) return { ok: true, skipped: false, committed: [], reason: '' };
  const add = run(['add', '-A']);
  if (!add.ok) return { ok: false, skipped: false, committed: [], reason: pulisciGit(add.out) };
  // Un file nato da shell è il modo più comune di scaricare una copia dei dati del server: come l'hook, resta fuori (#1108).
  let fuori = [];
  try { fuori = copieInScena(root).map((c) => c.file); } catch (_) { /* la spedizione ricontrolla i commit */ }
  for (const f of fuori) if (!run(['reset', '-q', '--', f]).ok) run(['rm', '-q', '--cached', '--', f]);
  // Un segreto ferma e non resta fuori in silenzio: quel file è lavoro, e il contenitore sta per morire (#3154).
  let segreti = [];
  try { segreti = segretiInScena(root); } catch (_) { /* la spedizione ricontrolla i commit */ }
  if (segreti.length) {
    for (const f of new Set(segreti.map((s) => s.file))) if (!run(['reset', '-q', '--', f]).ok) run(['rm', '-q', '--cached', '--', f]);
    return { ok: false, skipped: false, committed: [], fuori, reason: `${elencoSegreti(segreti)}, e il repo è pubblico. ${RIMEDIO_SEGRETO}` };
  }
  let restano = st.lines;
  if (fuori.length) {
    try { escludiInLocale(root, fuori); } catch (_) { /* l'avviso parte lo stesso */ }
    restano = run(['diff', '--cached', '--name-only']).out.split('\n').filter(Boolean);
    if (!restano.length) return { ok: true, skipped: false, committed: [], fuori, reason: '' };
  }
  const { nome, email } = autoreDeiCommit(root, env, { nome: 'claude-local', email: 'claude@local' });
  const elenco = `${restano.slice(0, 3).join(', ')}${restano.length > 3 ? ` (+${restano.length - 3} file)` : ''}`;
  const commit = run(['-c', `user.name=${nome}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', `auto: ${perche} — ${elenco}`]);
  if (!commit.ok) return { ok: false, skipped: false, committed: [], reason: pulisciGit(commit.out) };
  return { ok: true, skipped: false, committed: restano, fuori, reason: '' };
}

/** Cosa dire di un commitRestante riuscito: le stesse righe per il rilascio e per la spinta del server. PURA. */
export function righeCommitRestante(c) {
  const righe = [];
  const fatti = (c && c.committed) || [];
  if (fatti.length) righe.push(`committate ${fatti.length} modifiche rimaste fuori dai commit: ${fatti.slice(0, 3).join(', ')}${fatti.length > 3 ? ` (+${fatti.length - 3} file)` : ''}`);
  if (c && c.fuori && c.fuori.length) righe.push(`NON committo e NON spedisco ${c.fuori.join(', ')}: ha la forma di una copia dei dati del server e il repo è pubblico. Resta nella cartella, invisibile a git: spostalo nella cartella temporanea del sistema (os.tmpdir()).`);
  return righe;
}

/**
 * Il ramo dell'app su origin prima di quello del server (#1914): il cancello fonde le due parti insieme, e un salvataggio
 * mancato (gancio non partito, file nato da shell) lascerebbe indietro quella dell'app.
 * Stessi passi del rilascio; la cartella di un altro biglietto, o di uno finito, non si tocca.
 * → { ok, skipped, branch, forced, reason, righe: [testo…] }: un `ok` falso ferma la spinta del server.
 */
export function spedisciAppPrimaDelServer(root, biglietto, { exec = execFileSync, env = process.env } = {}) {
  const marcatore = leggiMarcatoreBiglietto(root);
  if (marcatore && marcatore.ticket && String(marcatore.ticket) !== String(biglietto || '')) {
    return { ok: true, skipped: true, branch: '', reason: `la cartella è del biglietto ${String(marcatore.ticket).slice(0, 8)}…, non di questo`, righe: [] };
  }
  if (marcatore && bigliettoFinito(marcatore)) return { ok: true, skipped: true, branch: '', reason: 'il biglietto della cartella è già finito', righe: [] };
  const c = commitRestante(root, { exec, env, perche: 'spinta del server' });
  if (!c.ok) return { ok: false, skipped: false, branch: '', reason: `modifiche fuori dai commit che non riesco a committare: ${c.reason}`, righe: [] };
  const righe = righeCommitRestante(c);
  const p = pushRamoCorrente(root, { exec, env });
  if (p.avviso) righe.push(p.avviso);
  return { ...p, righe };
}

/**
 * Una fermata (`status design`, o una domanda che blocca) lascia il ramo a chi riparte: prima che il server la registri il ramo va su origin, alla
 * punta della cartella, o il piano dà per fatto quello che nessuno ritroverà (#2516). Solo nella cartella del biglietto.
 * Fuori dal ramo del lavoro non c'è niente da spedire e i commit resterebbero qui: lì la fermata si rifiuta.
 * → { ok, skipped, branch, punta, reason, righe }: un `ok` falso ferma la consegna.
 */
export function spedisciPrimaDellaFermata(root, biglietto, { exec = execFileSync, env = process.env } = {}) {
  const marcatore = leggiMarcatoreBiglietto(root);
  if (!marcatore || !marcatore.ticket || String(marcatore.ticket) !== String(biglietto || '') || bigliettoFinito(marcatore)) {
    return { ok: true, skipped: true, branch: '', reason: 'non è la cartella di un biglietto vivo', righe: [] };
  }
  const assegnato = String((readExpectation(root) || {}).branch || '');
  const fuoriRamo = (reason) => {
    const punta = headSha(root);
    const rimedio = punta && !operazioneGitInCorso(root, { exec })
      ? ` I commit fatti qui arrivano a ${punta.slice(0, 12)}: torna sul ramo del lavoro (git checkout ${assegnato || '<ramo>'}) e, se gli mancano, portaceli (git merge ${punta.slice(0, 12)}).`
      : ' Finisci l\'operazione di git a metà, o annullala (--abort), e controlla che la cartella sia tornata sul ramo del lavoro.';
    return { ok: false, skipped: false, branch: '', reason: `${reason}.${rimedio}`, righe: [] };
  };
  const dove = checkDelivery(root, assegnato);
  // Il lavoro in un'altra cartella ha già il suo rimedio nel motivo.
  if (!dove.ok) return dove.cartella || dove.altrove ? { ok: false, skipped: false, branch: '', reason: dove.reason, righe: [] } : fuoriRamo(dove.reason);
  const p = spedisciAppPrimaDelServer(root, biglietto, { exec, env });
  if (p.ok && p.skipped) return { ...fuoriRamo(p.reason), righe: p.righe };
  if (!p.ok) return p;
  let remoto = '';
  try {
    remoto = String(exec('git', ['ls-remote', 'origin', `refs/heads/${p.branch}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '');
  } catch (e) {
    return { ...p, ok: false, reason: `spedito, ma non riesco a rileggere '${p.branch}' su origin: ${pulisciGit(String((e && (e.stderr || e.message)) || ''))}` };
  }
  const su = (remoto.split('\n').map((l) => l.trim().split(/\s+/)).find((c) => c[1] === `refs/heads/${p.branch}`) || [])[0] || '';
  if (!p.punta || su.toLowerCase() !== p.punta.toLowerCase()) {
    return { ...p, ok: false, reason: `su origin '${p.branch}' ${su ? `è a ${su.slice(0, 9)}` : 'non c\'è'}, non alla punta della cartella ${String(p.punta || '?').slice(0, 9)}` };
  }
  return p;
}

/**
 * Un'operazione di git ferma a metà in `root` — «un rebase», «una fusione»,
 * «un cherry-pick», «un revert», o «la risoluzione di un conflitto» (file
 * non ancora fusi nell'indice) — oppure '' se non ce n'è nessuna. Stessa
 * regola dell'hook di salvataggio: in quel momento `git add -A` metterebbe in
 * commit i segni di conflitto (giro del 14/09, terza verifica).
 */
export function operazioneGitInCorso(root, { exec = execFileSync } = {}) {
  const run = (args) => {
    try {
      return { ok: true, out: String(exec('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '').trim() };
    } catch (_) {
      return { ok: false, out: '' };
    }
  };
  const gitDir = run(['rev-parse', '--absolute-git-dir']);
  if (gitDir.ok && gitDir.out) {
    for (const [nome, cosa] of [['rebase-merge', 'un rebase'], ['rebase-apply', 'un rebase'], ['MERGE_HEAD', 'una fusione'], ['CHERRY_PICK_HEAD', 'un cherry-pick'], ['REVERT_HEAD', 'un revert']]) {
      if (existsSync(join(gitDir.out, nome))) return cosa;
    }
  }
  const nonFusi = run(['ls-files', '-u']);
  if (nonFusi.ok && nonFusi.out) return 'la risoluzione di un conflitto';
  return '';
}

/** Le righe di git che dicono qualcosa (via i `hint:` e le vuote), in una riga. */
function pulisciGit(testo) {
  return String(testo || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^hint:|^To /.test(l)).slice(0, 3).join(' ');
}
