// finish-local.mjs — chiude un lavoro LOCALE e lo pubblica, una volta sola.
//
// PERCHÉ ESISTE (spec: ROUTINE-BRANCH-INTEGRITY.md §Sessioni locali)
//   Fino al 2026-08-07 una sessione locale pubblicava sul ramo principale a
//   OGNI modifica di file. Tre conseguenze, tutte reali:
//
//   1. Una versione viene costruita e distribuita agli utenti ogni 6 ore,
//      prendendo il ramo principale così com'è. Se la fotografia cadeva a metà
//      sessione, agli utenti arrivava un lavoro incompleto — un file rinominato
//      e chi lo usa ancora no.
//   2. Ogni pubblicazione sposta il ramo principale sotto i piedi delle routine
//      in corso: le loro spedizioni venivano rifiutate, e soprattutto il
//      cancello di sicurezza giudicava una fotografia diversa da quella che poi
//      veniva fusa.
//   3. Il ramo principale conteneva stati intermedi che non erano mai stati
//      pensati come "finiti".
//
//   La durabilità (salvare e spedire il proprio ramo a ogni modifica) resta:
//   è ciò che ha salvato il lavoro di questa stessa sessione dopo due
//   interruzioni. A cambiare è solo QUANDO si arriva al ramo principale: una
//   volta, quando il lavoro è finito, e dopo i controlli.
//
// USO:
//   node scripts/finish-local.mjs                 # controlli + richiesta di fusione
//   node scripts/finish-local.mjs --check         # solo i controlli
//
//   La scorciatoia --no-verify NON esiste più (SPEC-RIDISEGNO-MAX.md §8): la
//   verifica indipendente non si salta — un controllo che si può saltare
//   finisce saltato proprio nei casi in cui serviva.
//
// LA FUSIONE NON LA FA PIÙ QUESTA MACCHINA (SPEC-RIDISEGNO-MAX.md §10)
//   Fino al 2026-08-20 questo script fondeva e pubblicava da qui, con le
//   credenziali dell'owner. Ma su questa macchina gira un LLM che legge testo
//   scritto da sconosciuti: finché una credenziale capace di scrivere sul ramo
//   principale vive qui, il cancello di sicurezza è aggirabile senza convincere
//   nessuno — basta spingere il ramo principale.
//
//   Adesso il ramo si SPEDISCE e la fusione si CHIEDE al server, che scarica
//   lui il diff, fa girare i controlli deterministici e fonde con un'identità
//   propria (una GitHub App).
//
//   DOV'È IL MURO: su GitHub, non su questa macchina. Le credenziali per fare
//   un push da qui esistono ancora; è la regola di protezione del repo a
//   respingere chiunque non sia l'identità del server (provato: un push diretto
//   su main da questa macchina viene rifiutato). Le guardie qui sotto non sono
//   quindi il muro — sono la seconda difesa: un automatismo che tenta e viene
//   respinto in silenzio è un guasto invisibile, e una protezione appesa a un
//   muro solo cade con quel muro.
//
//   I controlli locali e la verifica indipendente restano identici, e restano
//   obbligatori: sono quelli che dicono se il lavoro è finito. Il server non
//   li rifà e non ci crede — controlla altro.
//
// SE IL SERVER BLOCCA (SPEC-RIDISEGNO-MAX.md §10, #908)
//   I controlli deterministici del server fermano chi tocca le aree protette, e
//   il lavoro locale ci cade quasi sempre. Con la pratica (`--feedback`, o il
//   feedbackId che `verify-local.mjs start --feedback` scrive nel ramo) il server
//   rilegge il feedback: un lavoro locale col mittente provato si fonde senza
//   chiedere, i blocchi restano registrati e la pratica si chiude. Senza pratica
//   qui non si parte (senzaPraticaStop); con una non ammessa il server apre una
//   richiesta che aspetta il sì dell'owner in Gestione. Qui si dice bene (messageForOwnerMerge) e si suona il
//   campanello per la pagina già aperta (src/main/services/mergeApprovalSignal.js).

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verdictForCurrentBranch, readState, registraNelRegistro } from './verify-local.mjs';
import { askServerMerge, messageForOwnerMerge, exitCodeForOwnerMerge, richiestaForseInAttesa } from './lib/owner-merge.mjs';
import { preparaLancioElectron } from './lib/schermo-virtuale.mjs';
import { lottiPerRigaDiComando } from './lib/riga-di-comando.mjs';
import { leggiSpecVerdi, segnaSpecVerdi } from './lib/spec-verdi.mjs';
import { dentroProveGiro } from './lib/solo-tolte.mjs';
import { readMarker } from './lib/routine-role.mjs';
import { fileRiscritti } from './lib/su-main.mjs';
import { cambiatiSoloNeiCommenti } from './lib/solo-commenti.mjs';
import { specCheUsano, leggiSorgenti, SOGLIA_SPEC_DI_UN_MODULO } from './lib/spec-che-usano.mjs';
import { NOME_PARTE, dopoLaFusione, partiServerInSospeso, riaperturaConAltraInArrivo } from './lib/parti-lavoro.mjs';
import { apriProvaSulCommit, chiediConProva, pulisciResti, gitIn, provaUnitSullaFusione, provaDaRiusare, testoProva, refspecMain, unitProseguono } from './lib/unit-sulla-fusione.mjs';
import { unitLontane, VAR_LONTANE, specSulPc, cambiatiDelRamo } from './lib/unit-sul-pc.mjs';
import { avviaProvaRemota, attendiProvaRemota, provaRemota } from './lib/prova-remota.mjs';
import { cartellaDelServer } from './server-fondi-pratica.mjs';
import { copieDaSpedire, avvisoSpedizione, installaControlloSpedizione } from './lib/copie-di-dati.mjs';
import { apriCorsa, corsaInterrotta, guastoDellaCorsa, PREFISSO_CORSA } from './lib/corsa-controlli.mjs';
import { SECONDI_PER_SPEC, MINUTI_UNIT, TETTO_LANCIO_MIN, USCITA_A_META, VAR_TETTO, aLotti, apriTetto, lanciPrevisti, minutiDelTetto, uscitaAlTetto } from './lib/tetto-controlli.mjs';
import { letturaMemoria, testoMemoria } from './lib/memoria-contenitore.mjs';
import { accanto, FILE_IN_CORSO } from './lib/campione-memoria.mjs';
import mergeApprovalSignal from '../src/main/services/mergeApprovalSignal.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// IL NOME DEL RAMO PRINCIPALE NON SI PRENDE DALL'AMBIENTE.
//   Qui è una GUARDIA, e una guardia che si sposta con una variabile non è una
//   guardia: bastava esportarne una perché "sei sul ramo principale" diventasse
//   falso, e il passo che spedisce il ramo spedisse il ramo principale con le
//   credenziali di questa macchina — prima ancora di parlare col server, cioè
//   scavalcando l'intero cancello. Il valore è inchiodato qui.
const MAIN = 'main';
// I nomi che questa macchina non spedisce MAI, qualunque cosa dica chiunque.
// `master` c'è perché il repo potrebbe cambiare convenzione senza che questo
// file lo sappia: la guardia sbaglia in direzione sicura.
const RAMI_PROTETTI = Object.freeze(['main', 'master']);

/**
 * Questo ramo è il ramo principale (di qualunque nome)? PURA.
 *
 * `defaultBranch` è quello che il repo dice essere il default di origin: si
 * aggiunge ai nomi inchiodati, non li sostituisce — se qualcuno riuscisse a
 * raccontare un default diverso, la guardia proteggerebbe comunque main e
 * master. Un nome vuoto o illeggibile conta come protetto: nel dubbio non si
 * spedisce.
 */
export function isProtectedBranch(name, defaultBranch = '') {
  const norm = (s) => String(s || '').trim()
    .replace(/^refs\/heads\//, '').replace(/^origin\//, '').toLowerCase();
  const b = norm(name);
  if (!b || b === 'head') return true;
  const d = norm(defaultBranch);
  return RAMI_PROTETTI.includes(b) || (!!d && b === d);
}

/**
 * GLI ARGOMENTI PER SPEDIRE UN RAMO SU ORIGIN. PURA.
 *
 * `git push origin <ramo>` dice a git COSA spedire ma non DOVE: la
 * destinazione la sceglie la configurazione locale. Con
 * `push.default=upstream` (o `tracking`) e `branch.<ramo>.merge=refs/heads/main`
 * — che git imposta DA SÉ quando un ramo nasce da origin/main, quindi è già
 * così su ogni ramo di lavoro di questo repo — quella riga scrive su
 * refs/heads/main mentre il nome del ramo resta innocuo e OGNI guardia qui
 * sopra passa: le guardie validano il nome della partenza, non l'arrivo.
 * Riprodotto: `d5fb818..160af59  claude/innocuo -> main`. Stessa cosa con un
 * `remote.origin.push` avvelenato. Sono `git config`: un file non versionato,
 * nessuna credenziale, invisibile a chi guarda il diff.
 *
 * Il refspec sorgente:destinazione PIENAMENTE QUALIFICATO toglie la scelta alla
 * configurazione — è la forma già usata da scripts/lib/branch-integrity.mjs.
 * La guardia sul nome resta (è giusta, era solo insufficiente) e vale anche
 * qui: da questa macchina il ramo principale non si spedisce mai, comunque lo
 * si chiami e da qualunque punto si chiami questa funzione.
 */
export function pushArgs(branch) {
  if (!branch || isProtectedBranch(branch)) {
    throw new Error(`spedizione rifiutata: '${branch}' non è un ramo di lavoro`);
  }
  return ['push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`];
}

/** Il rifiuto per una cartella non a un commit, coi file che i controlli salterebbero. PURA. */
export function testoFuoriDaiCommit(file, mostrati = 10) {
  const altri = file.length > mostrati ? ` (e altri ${file.length - mostrati})` : '';
  return `Ci sono modifiche fuori dai commit, che i controlli non proverebbero: ${file.slice(0, mostrati).join(', ')}${altri}.\n`
    + 'Falle salvare (un Edit qualsiasi le committa) o toglile, poi rilancia.';
}

function git(args, opts = {}) {
  try {
    // stderr CATTURATO, non a schermo: quando una lettura fallisce l'esito lo
    // gestiamo qui sotto, e il `fatal:` di git a video sembrava un guasto senza
    // esserlo (il caso tipico: origin/HEAD non impostato).
    return { ok: true, out: execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim() };
  } catch (e) {
    return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`.trim() || e.message };
  }
}

/**
 * Spedisce il ramo su origin e controlla che lì ci sia `cur`. '' = fatto, se no il perché. È l'unico punto in cui
 * questa macchina scrive su origin: qualunque cosa sia successa prima, il ramo principale non parte.
 */
function spedisciIlRamo({ branch, cur, principale }) {
  // Una copia dei dati del server nei commit da spedire ferma: qui la storia non si riscrive, è quella controllata (#1108).
  let copie = [];
  try { installaControlloSpedizione(ROOT); } catch (_) { /* per i push a mano dopo: questo lo controlla la riga sotto */ }
  try { copie = copieDaSpedire(ROOT); } catch (_) { /* senza elenco si spedisce: la sentinella resta la seconda rete */ }
  if (copie.length) return avvisoSpedizione(copie);
  if (isProtectedBranch(branch, principale)) return `'${branch}' è il ramo principale: da qui non si spedisce.`;
  // La DESTINAZIONE è dichiarata dentro pushArgs: non la sceglie la configurazione locale di git.
  const pushed = git(pushArgs(branch));
  if (!pushed.ok) return `Non riesco a spedire '${branch}':\n${pushed.out.slice(0, 300)}`;
  // Se `origin/<ramo>` non si risolve, `out` è il testo dell'errore di git, non uno sha.
  const rem = git(['rev-parse', `origin/${branch}`]);
  if (!rem.ok) return `Ho spedito '${branch}' ma su origin non lo trovo:\n${rem.out.slice(0, 300)}`;
  if (rem.out !== cur) return `Su origin '${branch}' è a ${rem.out.slice(0, 8)}, qui siamo a ${cur.slice(0, 8)}.`;
  return '';
}

/** Il ramo di default di origin secondo il repo ('' se non lo sa). */
function defaultBranch() {
  const r = git(['rev-parse', '--abbrev-ref', 'origin/HEAD']);
  return r.ok ? r.out : '';
}

// `cwd`: la cartella staccata della prova (apriProvaSulCommit). Senza shell: lì si lancia node per percorso intero.
function run(cmd, args, label, env = undefined, cwd = ROOT) {
  process.stdout.write(`\n▸ ${label}\n`);
  const shell = process.platform === 'win32' && (cmd === 'npm' || cmd === 'npx');
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell, ...(env ? { env } : {}) });
  return r.status === 0;
}

/**
 * Il commit da cui prendere ANCHE i file cambiati, in un giro di riallineamento: quello che
 * aveva passato la verifica, scritto da dispatch nel marcatore del ruolo. '' altrimenti. PURA.
 * Il ramo contro main non vede un file in conflitto risolto col lato di main.
 */
export function shaDelRiallineamento(marker) {
  const m = marker && typeof marker === 'object' ? marker : {};
  const sha = String(m.dal || '').trim();
  return m.role === 'verifier' && /^[0-9a-f]{7,40}$/i.test(sha) ? sha : '';
}

/**
 * I file da cui scegliere gli spec: il ramo contro `base`; in un giro di riallineamento SOLO quelli che il
 * riallineamento ha dovuto risolvere, con la stessa definizione della consegna (fileRiscritti). Il lavoro l'ha già
 * provato la verifica e il lato di main la sua suite: senza file risolti restano gli unit (#1907, #2237).
 */
export function cambiatiPerLaScelta({ base, marker, root = ROOT }) {
  const g = (args) => git(args, { cwd: root });
  const righe = (r) => r.out.split('\n').filter(Boolean);
  const changed = righe(g(['diff', '--name-only', `${base}...HEAD`]));
  const dal = shaDelRiallineamento(marker);
  if (!dal) return { changed, nota: '' };
  const c = g(['cat-file', '-e', `${dal}^{commit}`]).ok || g(['fetch', 'origin', dal]).ok;
  const arrivati = c ? g(['diff', '--name-only', dal, 'HEAD']) : { ok: false };
  const risolti = arrivati.ok ? fileRiscritti(root, { prima: dal, base }) : { ok: false };
  if (!arrivati.ok || !risolti.ok) {
    const perche = arrivati.ok ? `non riesco a confrontarlo con questa punta (${risolti.errore})` : 'qui non c\'è';
    return { changed, nota: `Giro di riallineamento, ma il commit verificato ${dal.slice(0, 8)} ${perche}: scelgo gli spec solo dal ramo contro main, e i file del lavoro risolti col lato di main restano scoperti.` };
  }
  const daRiprovare = [...new Set([...risolti.file, ...risolti.conflitti])].sort();
  const resto = righe(arrivati).filter((f) => !daRiprovare.includes(f)).length;
  const lavoro = changed.filter((f) => !daRiprovare.includes(f)).length;
  return {
    changed: daRiprovare,
    nota: `Giro di riallineamento: scelgo gli spec dai soli file che il riallineamento ha dovuto risolvere rispetto al lavoro verificato (${dal.slice(0, 8)}): ${daRiprovare.length}${daRiprovare.length ? '' : ', quindi corro solo gli unit'}. Il resto del lavoro (${lavoro} file) l'ha già provato la verifica, il resto del lato arrivato da main (${resto} file) la suite di main.`,
  };
}

/** Scarica main su origin/main: i controlli fondevano e sceglievano gli spec su un main vecchio senza dirlo (#2237.3). */
export function aggiornaMain(root = ROOT) {
  const fetchOk = git(['fetch', '--quiet', 'origin', refspecMain(MAIN)], { cwd: root }).ok;
  const remoteRefOk = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${MAIN}`], { cwd: root }).ok;
  return { fetchOk, remoteRefOk };
}

/** La riga che dice su quale commit di main si confronta e si prova la fusione. PURA. */
export function testoBaseMain({ base, sha, fetchOk }) {
  const corto = String(sha || '').slice(0, 8) || '(commit illeggibile)';
  return `▸ Linea principale: ${base} a ${corto}${fetchOk ? ', appena scaricata' : ', NON aggiornata (lo scaricamento non è riuscito)'}.`;
}

/**
 * La BASE del confronto per scegliere gli spec mirati. PURA.
 *
 * Il confronto DEVE partire dallo stato REMOTO della linea principale: su una
 * macchina col ref locale rimasto indietro (feedback #508: 455 commit), il
 * diff col ref locale contiene il lavoro degli ALTRI già pubblicato, e la
 * selezione lancia decine di spec estranei — coi loro rossi (158 spec invece
 * di 1). Stessa logica, stesso motivo, del diff per il secaudit in
 * scripts/dispatch.mjs.
 *
 * Se il fetch fallisce (rete assente) si ripiega su quel che c'è, ma la
 * `note` va stampata: un ripiego silenzioso è indistinguibile dal difetto.
 */
export function resolveDiffBase({ fetchOk, remoteRefOk }) {
  if (remoteRefOk) {
    return {
      base: `origin/${MAIN}`,
      note: fetchOk ? '' : 'Non raggiungo origin: confronto il lavoro con l\'ultima copia scaricata della linea principale, che potrebbe essere indietro.',
    };
  }
  return {
    base: MAIN,
    note: 'Non ho una copia remota della linea principale: confronto con quella locale, che su questa macchina può essere molto indietro. Se partono più spec del previsto, è per questo.',
  };
}

/**
 * Il messaggio che ferma la chiusura quando il ramo è indietro rispetto alla
 * linea principale E la fusione andrebbe in conflitto. '' = via libera. PURA.
 *
 * Un conflitto scoperto dopo 15 minuti di spec o dopo l'approvazione costa un
 * giro (caso #500); ma fermarsi per un ramo solo indietro non chiudeva mai: con
 * le routine accese main riceve decine di commit l'ora, e il server fonde lo
 * stesso se non c'è conflitto. `prova` è l'esito di provaFusione: senza (git
 * vecchio, prova fallita) ci si ferma come prima, e lo si dice. Un conteggio
 * illeggibile non blocca: la guardia non inventa conflitti. Con `--check` non
 * segue nessuna fusione, quindi non si ferma mai (nota: `behindMainNota`).
 */
export function behindMainStop(behind, { checkOnly = false, prova = null } = {}) {
  const n = Number(behind);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (checkOnly) return '';
  const conflitti = prova && Array.isArray(prova.conflitti) ? prova.conflitti : null;
  if (conflitti && !conflitti.length) return '';
  return [
    conflitti
      ? `Il ramo è indietro di ${n} commit rispetto alla linea principale, e la fusione andrebbe in conflitto su:`
      : `Il ramo è indietro di ${n} commit rispetto alla linea principale: chiedere la fusione così`,
    ...(conflitti ? conflitti.map((f) => `  · ${f}`) : ['può finire in conflitto alla fine, a controlli già pagati.']),
    ...(!conflitti && prova && prova.motivo ? [`(Non ho potuto provare la fusione senza toccare l'albero: ${prova.motivo}. Mi fermo come se ci fosse un conflitto.)`] : []),
    'Riallinealo rifacendo la verifica, che se ne occupa da sola in partenza:',
    '  node scripts/verify-local.mjs start "<cosa aveva chiesto l\'owner>"',
  ].join('\n');
}

/** Il ramo indietro quando non ferma: coi soli controlli, o senza conflitti. '' = ramo pari. PURA. */
export function behindMainNota(behind, { checkOnly = true } = {}) {
  const n = Number(behind);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (!checkOnly) {
    return `▸ Il ramo è indietro di ${n} commit rispetto alla linea principale, ma la fusione non va in conflitto: proseguo.`;
  }
  return [
    `▸ Il ramo è indietro di ${n} commit rispetto alla linea principale. Coi soli controlli non importa`,
    '  (nessuna fusione segue); `npm run finish` si fermerebbe qui solo se la fusione andasse in conflitto.',
  ].join('\n');
}

/** Da `git version` a sì/no su `merge-tree --write-tree` (git 2.38). PURA. */
export function gitSaProvareFusione(versione) {
  const m = /(\d+)\.(\d+)/.exec(String(versione || ''));
  if (!m) return false;
  const [maj, min] = [Number(m[1]), Number(m[2])];
  return maj > 2 || (maj === 2 && min >= 38);
}

/**
 * L'uscita di `git merge-tree --write-tree --name-only --no-messages`: exit 0 = pulita, 1 = conflitti,
 * elencati dopo la riga dell'albero. Altro = la prova non è riuscita. PURA.
 */
export function leggiMergeTree(status, stdout) {
  if (status === 0) return { conflitti: [] };
  if (status !== 1) return { motivo: `git merge-tree è uscito con ${status}` };
  const righe = String(stdout || '').split(/\r?\n/);
  const file = [];
  for (const r of righe.slice(1)) {
    if (!r.trim()) break;
    if (!file.includes(r.trim())) file.push(r.trim());
  }
  return file.length ? { conflitti: file } : { motivo: 'git merge-tree segnala un conflitto ma non dice su quali file' };
}

/** Prova la fusione di HEAD con `base` senza toccare albero né indice. */
export function provaFusione(base, root = ROOT) {
  const v = spawnSync('git', ['version'], { cwd: root, encoding: 'utf8' });
  if (!gitSaProvareFusione(v.stdout)) {
    return { motivo: `${String(v.stdout || 'git').trim() || 'git'} non sa provarla (serve git 2.38 o più)` };
  }
  const r = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', base, 'HEAD'], { cwd: root, encoding: 'utf8' });
  if (r.error) return { motivo: r.error.message };
  return leggiMergeTree(r.status, r.stdout);
}

// Le prove nell'app di una decisione presa in un file col nome di un altro: per nome restavano fuori, e una modifica a
// cosa chiede un livello arrivava rossa su main (#600.1 il registro, #600.2 il punto del main, #600.3 comandi e link).
// Un file che prende più decisioni porta l'unione dei loro gruppi (#600.4).
const PROVE_AUTONOMIA = ['autonomia', 'filo-action-levels'];
const PROVE_COMANDI = ['filo-terminal-command', 'terminale-a-mano', 'terminale-sovrascrive'];
const PROVE_ESFILTRAZIONE = ['filo-naviga-exfil', 'uscite-segreti', 'uscite-verdetti'];
const unione = (...gruppi) => [...new Set(gruppi.flat())];
export const PROVE_DI_CHI_DECIDE = new Map([
  ['src/shared/actionLevels.js', unione(PROVE_AUTONOMIA, PROVE_COMANDI)],
  ['src/shared/autonomia.js', PROVE_AUTONOMIA],
  ['src/main/services/handlers.js', unione(PROVE_AUTONOMIA, PROVE_ESFILTRAZIONE)],
  ['src/main/services/autonomiaFonti.js', unione(PROVE_AUTONOMIA, PROVE_COMANDI)],
  ['src/shared/cmdClassify.js', PROVE_COMANDI],
  ['src/shared/cmdBase.js', PROVE_COMANDI],
  ['src/shared/cmdGruppi.js', PROVE_COMANDI],
  ['src/shared/cmdGit.js', PROVE_COMANDI],
  ['src/shared/cmdPerimetro.js', PROVE_COMANDI],
  ['src/shared/cmdSovrascritture.js', PROVE_COMANDI],
  ['src/shared/cmdUscita.js', PROVE_COMANDI],
  ['src/shared/urlExfil.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/porteUscita.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/verdettiUscite.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/homeDashboard.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/handlers/ai.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/handlers/filo.js', PROVE_ESFILTRAZIONE],
  ['src/main/services/handlers/misc.js', PROVE_ESFILTRAZIONE],
]);

/**
 * Gli spec Playwright che toccano le aree modificate dal branch. Puro.
 *
 * Gli spec della suite portano il nome di una FUNZIONALITÀ, non di un modulo:
 * `tab-archive`, `options-stima-costo-modelli`, `feedback-attach-files`. Uno spec
 * col nome intero dell'area (`tests/tabs`) quasi mai esiste:
 * col solo nome intero, 12 file sorgente su 254 trovavano uno spec (giro 3 di
 * suite-locale), e toccare la pagina delle opzioni non lanciava nessuno dei
 * nove `options-*`. Quindi, se si passa l'elenco degli spec tracciati, si
 * prendono anche quelli il cui nome comincia con l'area seguita da un
 * trattino (e col singolare: `tabs` → `tab-*`). L'area la dà sia la cartella
 * (una pagina, un handler, un servizio con la cartella sua) sia il NOME del
 * file, in qualunque cartella di src stia: senza il nome, i servizi che stanno
 * direttamente in src/main/services, gli stili, i preload e lo shim non
 * lanciavano niente (giro 4 di suite-locale: 36 file con spec e zero scelti).
 * Restano pochi: la mediana è quattro spec per area, il massimo una trentina —
 * minuti, non le quasi sette ore della suite intera sulla macchina di chi
 * sviluppa Filo.
 */
export function specsForChangedFiles(changed, tracked) {
  const files = Array.isArray(changed) ? changed : [];
  const specs = new Set();
  // Le aree toccate, nella forma in cui uno spec le nomina: minuscolo
  // (`translatepage`), a trattini (`translate-page`) e la prima parola di un
  // nome composto (`editorNotes` → `editor`: le note dell'Editor le provano
  // gli spec `editor-*`). L'esatto per nome (`tests/<area>`) vale sempre;
  // i prefissi solo con l'elenco degli spec tracciati.
  const esatte = new Set();
  const aree = new Set();
  // Un nome composto è specifico: si cerca anche DENTRO il nome dello spec, parola per parola e in tutti e due i numeri,
  // perché lo spec nomina la funzione e non il modulo (#3012: `riquadriRotti.js` → `cookies-riquadro-rotto`;
  // #3012.1: `chiamateModello.js` → `chat-chiamate-modelli`).
  const composte = new Map();
  const aggiungi = (nome) => {
    const grezzo = String(nome || '');
    if (!grezzo) return;
    esatte.add(grezzo.toLowerCase());
    aree.add(grezzo.toLowerCase());
    const kebab = grezzo.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    aree.add(kebab);
    const parole = kebab.split('-');
    const prima = parole[0];
    if (prima !== kebab && prima.length >= 4) aree.add(prima);
    // Le prime due parole bastano: uno spec che ne nomina di più contiene già quelle. Con una parola corta (`di`, `to`)
    // il nome non è più specifico, e sceglierebbe spec di altre funzioni.
    const testa = parole.slice(0, 2);
    if (testa.length === 2 && testa.every((p) => p.length >= 3)) {
      composte.set(testa.join('-'), testa.map((p) => new Set(singolari(p))));
    }
  };
  for (const f of files) {
    const m = f.match(/^src\/pages\/([^/]+)\//);
    if (m) aggiungi(m[1]);
    const p = f.match(/^src\/(?:shared|content|renderer|main)\/([^/.]+)/);
    if (p) aggiungi(p[1]);
    // Un handler, un provider o un servizio in una cartella sua ha un nome
    // suo (chat, downloads, safebrowse…): vale come area.
    const h = f.match(/^src\/main\/services\/(?:handlers|providers)\/([^/.]+)/);
    if (h) aggiungi(h[1]);
    const d = f.match(/^src\/main\/services\/([^/.]+)\//);
    if (d && !['handlers', 'providers'].includes(d[1])) aggiungi(d[1]);
    // Il NOME del file, in qualunque cartella di src stia: i servizi che
    // stanno direttamente in src/main/services (adblock, cookies, downloads,
    // terminal, geoBlock…), i fogli di stile, i preload, lo shim di chrome, la
    // config. Le regole per cartella qui sopra li saltavano tutti, e 19 dei 39
    // servizi non lanciavano niente pur avendo uno spec col loro stesso nome
    // (giro 4 di suite-locale). Il nome di un file è l'area che prova.
    const n = f.match(/^src\/(?:[^/]+\/)*([^/.]+)\.[^/]+$/);
    if (n) aggiungi(n[1]);
    // Per nome esatto: come area, `filo-action-levels` si porterebbe dietro tutti gli spec `filo-*`.
    for (const prova of PROVE_DI_CHI_DECIDE.get(f) || []) esatte.add(prova);
    // Uno spec toccato si lancia; una prova di un giro no, si lancia per numero
    // (un ramo che ne sposta o ne ritocca qualcuna ne trascinerebbe centinaia).
    if (f.startsWith('tests/') && !f.startsWith('tests/verifica/') && f.endsWith('.spec.mjs')) {
      specs.add(f.replace(/\.spec\.mjs$/, ''));
    }
  }
  const elenco = Array.isArray(tracked) ? tracked : [];
  const tracciati = new Set(elenco.map((t) => String(t).replace(/\\/g, '/').replace(/\.spec\.mjs$/, '')));
  // Senza elenco si risponde per nome (chi chiama filtra); con l'elenco si
  // rispondono solo spec che esistono davvero.
  for (const area of esatte) if (!elenco.length || tracciati.has(`tests/${area}`)) specs.add(`tests/${area}`);
  if (elenco.length && aree.size) {
    const prefissi = new Set();
    for (const area of aree) {
      if (tracciati.has(`tests/${area}`)) specs.add(`tests/${area}`);
      prefissi.add(`${area}-`);
      prefissi.add(`${area}s-`);
      const singolare = area.replace(/s$/, '');
      if (singolare.length >= 3 && singolare !== area) prefissi.add(`${singolare}-`);
    }
    for (const t of elenco) {
      const b = String(t).replace(/\\/g, '/').replace(/\.spec\.mjs$/, '');
      const nome = b.replace(/^tests\//, '');
      if (nome.includes('/')) continue; // le prove dei giri (tests/verifica/…) si lanciano per numero
      if ([...prefissi].some((p) => nome.startsWith(p))) specs.add(b);
      const parole = nome.split('-').map(singolari);
      if ([...composte.values()].some((c) => contieneParole(parole, c))) specs.add(b);
    }
  }
  return [...specs];
}

/** Le parole al singolare possibile, italiano o inglese (`riquadri` → riquadro, riquadre; `cookies` → cookie). PURA. */
function singolari(parola) {
  const forme = new Set([parola]);
  if (parola.length < 4) return [...forme];
  if (/[cg]hi$/.test(parola)) forme.add(`${parola.slice(0, -2)}o`);
  else if (/[cg]he$/.test(parola)) forme.add(`${parola.slice(0, -2)}a`);
  else if (parola.endsWith('i')) { forme.add(`${parola.slice(0, -1)}o`); forme.add(`${parola.slice(0, -1)}e`); }
  else if (parola.endsWith('e')) forme.add(`${parola.slice(0, -1)}a`);
  else if (parola.endsWith('s')) forme.add(parola.slice(0, -1));
  return [...forme];
}

/** Se le parole dello spec (già in forme singolari) contengono di seguito quelle del nome composto. PURA. */
function contieneParole(parole, composta) {
  for (let i = 0; i + composta.length <= parole.length; i++) {
    if (composta.every((forme, j) => parole[i + j].some((f) => forme.has(f)))) return true;
  }
  return false;
}

function elencoCorto(file, mostrati = 8) {
  return file.slice(0, mostrati).join(', ') + (file.length > mostrati ? ` e altri ${file.length - mostrati}` : '');
}

/**
 * Perché la scelta degli spec è quella, quando non è ovvio: nessuno spec, o file tolti perché cambiano solo nei
 * commenti. Un lavoro sul server fa girare qui solo gli unit, e chi legge deve sapere perché (#2425). PURA.
 */
export function motivoDellaScelta({ changed = [], soloCommenti = [], troppoLarghi = [], specs = 0 }) {
  const tolti = soloCommenti.filter((f) => changed.includes(f));
  const larghi = troppoLarghi.filter((l) => changed.includes(l.file));
  // Un modulo che quasi ogni spec usa non è «non provato da nessuno spec»: lo prova la suite intera, che qui non parte.
  const rigaLarghi = larghi.length
    ? `▸ Non lancio gli spec che usano ${larghi.map((l) => `${l.file} (${l.spec})`).join(', ')}: oltre ${SOGLIA_SPEC_DI_UN_MODULO} sono quasi la suite intera, che gira su main a ogni fusione.`
    : '';
  const conLarghi = (riga) => [riga, rigaLarghi].filter(Boolean).join('\n');
  if (specs > 0) return conLarghi(tolti.length ? `▸ Cambiano solo nei commenti, e non scelgono spec: ${elencoCorto(tolti)}.` : '');
  if (!changed.length) return '▸ Nessuno spec da lanciare: il ramo non cambia file rispetto alla linea principale. Corro solo gli unit.';
  const altri = changed.filter((f) => !tolti.includes(f) && !larghi.some((l) => l.file === f));
  const parti = [
    ...(tolti.length ? [`${tolti.length} cambiano solo nei commenti (${elencoCorto(tolti)})`] : []),
    ...(altri.length ? [`${tolti.length || larghi.length ? 'gli altri' : `tutti (${changed.length})`} non li prova nessuno spec (${elencoCorto(altri)})`] : []),
  ];
  return conLarghi(parti.length ? `▸ Nessuno spec da lanciare, corro solo gli unit: dei file cambiati, ${parti.join('; ')}.` : '▸ Nessuno spec da lanciare, corro solo gli unit.');
}

/**
 * Gli spec da lanciare per `changed`, fra quelli tracciati in `root`: per area e nome, più quelli che importano o
 * lanciano un modulo cambiato (#2551). Con loro i file che non scelgono perché cambiano solo nei commenti, e i moduli
 * usati da troppi spec per lanciarli tutti.
 */
export function specDellaScelta({ changed, base, root = ROOT }) {
  // `ls-files` e filtro in memoria: `--error-unmatch` stampava un errore per ogni spec inesistente, e sembrava un guasto.
  const tracked = new Set(git(['ls-files', 'tests/*.spec.mjs'], { cwd: root }).out.split('\n').filter(Boolean));
  const soloCommenti = cambiatiSoloNeiCommenti(changed, { base, root });
  const veri = changed.filter((f) => !soloCommenti.includes(f));
  const perUso = specCheUsano(veri, leggiSorgenti(root));
  const specs = [...new Set([...specsForChangedFiles(veri, [...tracked]), ...perUso.specs])].filter((s) => tracked.has(`${s}.spec.mjs`));
  return { specs, soloCommenti, troppoLarghi: perUso.troppoLarghi };
}

/**
 * Divide gli spec da lanciare fra quelli che DEVONO essere verdi e quelli
 * rossi anche su main su questa macchina (tests/rossi-noti.json, feedback
 * #563): questi ultimi si lanciano e si mostrano, ma non fermano la
 * pubblicazione. Un rosso d'ambiente spacciato per regressione costa un giro
 * intero; l'elenco è tracciato nel repo, così ogni eccezione ha un nome e una
 * ragione, e svuotarlo è un lavoro con un numero. PURA.
 */
export function splitKnownRed(specs, known) {
  const set = new Set((Array.isArray(known) ? known : []).map((s) => String(s).replace(/\.spec\.mjs$/, '')));
  const blocking = [];
  const informative = [];
  for (const s of specs || []) (set.has(s) ? informative : blocking).push(s);
  return { blocking, informative };
}

/**
 * Cosa fa `--check` della verifica indipendente. PURA.
 *
 * `--check` promette «i controlli e basta»: unit test e spec mirati. Chi lo
 * lancia è spesso proprio l'istanza che sta verificando (la ricetta del
 * verificatore glielo indica al posto della suite intera), e per lei la
 * verifica non può che risultare «avviata senza esito»: è la sua. Farla finire
 * in rosso con «Non pubblico» — dopo controlli tutti verdi — diceva il falso a
 * chi leggeva. Con `--check` l'esito della verifica si STAMPA come nota e non
 * ferma; senza `--check` resta il cancello di sempre: senza verifica superata
 * non si chiede la fusione.
 */
export function esitoVerificaPerCheck({ checkOnly, ok, reason }) {
  if (ok) return { ferma: false, nota: '' };
  if (!checkOnly) return { ferma: true, nota: '' };
  return {
    ferma: false,
    nota: `▸ Verifica indipendente: ${reason || 'non ancora superata'}\n  (--check controlla solo unit test e spec: la verifica serve a \`npm run finish\`, non qui)`,
  };
}

/**
 * Unit rossi sul ramo da solo: li giudica la prova sulla fusione con main, perché su main arriva la fusione (#1009).
 * Già corretti su main, o rossi uguali su main da solo: non sono del ramo e non fermano. Con `--check` un rosso del
 * ramo non salta gli spec delle aree e l'esito finale resta rosso (#874.1). PURA.
 */
export function esitoUnitDelRamo({ checkOnly, prova }) {
  const p = prova || {};
  const m = String(p.mainSha || '').slice(0, 8);
  const ins = Array.isArray(p.instabili) && p.instabili.length;
  if (unitProseguono(p)) {
    let perche;
    if (p.esito === 'rosso_anche_su_main') perche = 'sono rossi uguali anche su main da solo, senza test rotti in più';
    else if (p.contenuto) perche = `rifatti sul ramo (che contiene già main ${m}) in una cartella pulita sono verdi`;
    else perche = `sul risultato della fusione con main ${m}, che è ciò che arriva su main, sono verdi`;
    const b = p.esito === 'verde' && !p.contenuto ? String(p.baseRamo || '').slice(0, 8) : '';
    const base = b
      ?` Il ramo parte da main ${b}, più vecchio: i commit arrivati dopo su main li rendono verdi. Per riprovarli su main da solo si usa ${m}, non la base del ramo.`
      : '';
    const righe = [...(ins ? [testoProva(p)] : []), `▸ Controlli di logica rossi sul ramo da solo, ma ${perche}: non sono del ramo, proseguo.${base}`];
    return { ferma: false, rosso: false, messaggio: righe.join('\n') };
  }
  let motivo;
  if (p.errore) motivo = `non ho potuto provarli sulla fusione con main (${p.errore})`;
  else if (p.saltata) motivo = `non ho potuto provarli sulla fusione con main (${p.motivo})`;
  else if (p.esito === 'conflitto') motivo = 'non ho potuto provarli sulla fusione con main, che va in conflitto';
  else if (p.esito === 'rosso_sulla_fusione') motivo = p.contenuto ? 'rossi sul ramo, che contiene già main, e su main da solo passano' : 'rossi anche sulla fusione con main, e su main da solo passano';
  else motivo = p.esito ? `la prova sulla fusione con main ha risposto «${p.esito}»` : 'la prova sulla fusione con main non ha dato un esito';
  const dettaglio = p.esito === 'rosso_sulla_fusione' ? [testoProva(p)] : [];
  const coda = checkOnly ? 'corro lo stesso gli spec delle aree toccate, l\'esito finale resta rosso.' : 'non pubblico. Sistema e rilancia.';
  return { ferma: !checkOnly, rosso: true, messaggio: [...dettaglio, `✗ Controlli di logica rossi: ${motivo}; ${coda}`].join('\n') };
}

/**
 * Sul PC dell'owner gli unit li giudica la corsa su GitHub (D-185): senza il suo esito, o con un esito che non fonde,
 * ci si ferma anche con `--check`, e mai rifacendoli qui. `rossiQui`: rossi quelli del ramo, gli unici girati qui. PURA.
 */
export function giudizioRemoto({ prova, rossiQui = false }) {
  const p = prova || {};
  const link = p.remota && p.remota.url ? `\n  La corsa: ${p.remota.url}` : '';
  const m = String(p.mainSha || '').slice(0, 8);
  const spec = Number(p.specChiesti) > 0 ? ` (con ${p.specProvati} spec delle aree toccate)` : '';
  if (p.errore) {
    return { ferma: true, messaggio: `✗ Gli unit arrivati da main non sono provati: GitHub non ha dato l'esito (${p.errore}).\n`
      + `  Sul tuo PC non li eseguo al posto suo. Rilancia quando GitHub risponde.${link}` };
  }
  if (unitProseguono(p)) {
    const come = p.esito === 'verde' ? 'verdi' : 'rossi uguali anche su main da solo, senza test rotti in più';
    const qui = rossiQui ? ' Quelli rossi qui sul tuo PC lassù passano: proseguo.' : ' Proseguo.';
    return { ferma: false, messaggio: `▸ Unit su GitHub${spec}, sulla fusione con main ${m}: ${come}.${qui}${link}` };
  }
  if (p.esito === 'rosso_sulla_fusione') return { ferma: true, messaggio: `${testoProva(p)}\n✗ Unit rossi su GitHub${spec}: non pubblico. Sistema e rilancia.${link}` };
  if (p.esito === 'conflitto') return { ferma: true, messaggio: `${testoProva(p)}\n✗ Riallinea il ramo su origin/main e rilancia.${link}` };
  return { ferma: true, messaggio: `✗ La corsa su GitHub ha risposto «${p.esito || 'niente'}», che non dice se gli unit passano: non pubblico.${link}` };
}

/**
 * Gli spec delle aree toccate si rilanciano, o li ha già corsi chi ha
 * verificato sullo stesso contenuto? PURA.
 *
 * Sono la parte lunga della chiusura (vedi stimaDurataControlli), e
 * chi verifica li lancia in partenza per obbligo del suo ruolo: rifarli qui,
 * sullo stesso commit, è la stessa ora pagata due volte. Si saltano solo con un
 * verdetto valido in mano, che è già legato a quel contenuto — senza verifica
 * superata non cambia niente. `--check` non salta mai: promette «i controlli e
 * basta», e chi lo lancia è spesso proprio chi sta verificando.
 *
 * La logica pura NON si salta: le prove del giro che chi verifica committa
 * dopo aver lanciato i controlli passano solo di qui (le sentinelle su quella
 * cartella stanno negli unit test), e costa millisecondi.
 */
export function specDaRilanciare({ checkOnly, ok, sha, tollerato }) {
  if (checkOnly || !ok) return { rilancia: true, nota: '' };
  const dove = String(sha || '').slice(0, 8) || '—';
  return {
    rilancia: false,
    nota: `▸ Spec delle aree toccate: li ha già corsi la verifica indipendente su ${dove}${tollerato ? ' (da lì il ramo si è mosso solo dentro le prove del giro)' : ''}, non li rifaccio.\n  La logica pura gira lo stesso: le prove del giro committate dopo quel controllo passano solo di qui.`,
  };
}

// Un worker solo: le parti della suite su GitHub vanno a 20-28 s per spec, e un ramo largo ne sceglie quasi duecento
// (#2178): una durata fissa promessa nei ruoli faceva uccidere i controlli a metà da chi li aspettava.
export { SECONDI_PER_SPEC, MINUTI_UNIT };

/**
 * La durata prevista dei controlli, da quanti spec lanceranno (un numero, o uno per gruppo come li lancia
 * runSpecsALotti): la si stampa prima di partire. Oltre `tettoMin` dice anche quanti lanci serviranno (#2777). PURA.
 */
export function stimaDurataControlli(nSpec, tettoMin = 0) {
  const gruppi = (Array.isArray(nSpec) ? nSpec : [nSpec]).map((g) => Math.max(0, Math.floor(Number(g) || 0)));
  const n = gruppi.reduce((s, g) => s + g, 0);
  const da = MINUTI_UNIT[0] + Math.floor((n * SECONDI_PER_SPEC[0]) / 60);
  const a = MINUTI_UNIT[1] + Math.ceil((n * SECONDI_PER_SPEC[1]) / 60);
  const cosa = n ? `unit più ${n} spec, circa mezzo minuto l'uno con un worker` : 'solo unit, nessuno spec scelto';
  const lanci = tettoMin > 0 ? lanciPrevisti(gruppi, tettoMin) : 1;
  const oltre = lanci > 1
    ? `\n  Più del tetto di un lancio (${tettoMin} minuti): mi fermo fra un lotto e l'altro, e il rilancio sullo stesso commit riprende dai verdi. Servono fino a ${lanci} lanci.`
    : '';
  return { da, a, lanci, testo: `▸ Durata prevista: da ${da} a ${a} minuti (${cosa}).${oltre}` };
}

// Con tutto `src` toccato gli spec mirati sono stati 245: in una riga sola `npx` (cmd.exe) moriva prima di partire.
export { lottiPerRigaDiComando };

const REPORTER_VERDI = join(ROOT, 'scripts', 'lib', 'reporter-spec-verdi.mjs');

/**
 * Lancia gli spec a lotti (vedi lottiPerRigaDiComando); tutti i lotti girano, l'esito è l'AND. Nella cartella della
 * prova Playwright si chiama dal node_modules collegato: `npx` lì non lo trova e lo scaricherebbe. Con la memoria, ogni
 * spec si segna verde appena passa (reporter-spec-verdi): un lotto rosso o ucciso a metà tiene i suoi verdi.
 * Col `tetto` (lib/tetto-controlli) i lotti sono corti, e quelli che non finirebbero in tempo restano in `tetto.rimasti`.
 */
export function runSpecsALotti(specs, label, albero, memoria = null, fase = () => {}, tetto = null) {
  if (!albero.moduli) { console.error(`\n✗ ${label}: node_modules manca, lancia npm install.`); return false; }
  const { restano, saltati } = memoria ? specDaRiprendere(specs, memoria.verdi) : { restano: specs, saltati: [] };
  if (saltati.length) {
    console.log(`\n▸ ${label}: ${saltati.length} già verdi su questo contenuto in un lancio precedente, non li rifaccio; ne restano ${restano.length}.`);
  }
  const passi = tetto ? aLotti(restano, tetto.specPerLotto) : [restano];
  const lotti = passi.flatMap((p) => lottiPerRigaDiComando(p.map((s) => `${s}.spec.mjs`)));
  // Percorso relativo: Playwright lo risolve dalla cartella della prova, senza i guai di un assoluto Windows in import.
  const daAlbero = relative(albero.dir, REPORTER_VERDI).split(sep).join('/');
  const reporter = memoria ? [`--reporter=list,${daAlbero.startsWith('.') || isAbsolute(daAlbero) ? daAlbero : `./${daAlbero}`}`] : [];
  // Gli spec in corso vanno accanto al segno della corsa, dove li legge il campione della memoria (#3048).
  const env = (base) => (memoria ? {
    ...(base || process.env), FILO_SPEC_VERDI_FILE: memoria.file, FILO_SPEC_VERDI_CHIAVE: memoria.chiave, FILO_SPEC_VERDI_RADICE: albero.dir,
    FILO_SPEC_IN_CORSO_FILE: accanto(memoria.file, FILE_IN_CORSO),
  } : base);
  let ok = true;
  lotti.forEach((lotto, i) => {
    if (tetto && !tetto.corre(lotto.map((f) => f.replace(/\.spec\.mjs$/, '')))) return;
    const suffisso = lotti.length > 1 ? ` — lotto ${i + 1}/${lotti.length}, ${lotto.length} spec` : '';
    fase(`${label}${suffisso}`);
    console.log(`\n▸ ${testoMemoria(letturaMemoria())}`);
    const l = preparaLancioElectron(process.execPath, [join(albero.moduli, '@playwright', 'test', 'cli.js'), 'test', ...reporter, ...lotto]);
    if (!l.ok || !run(l.cmd, l.args, label + suffisso, env(l.env), albero.dir)) ok = false;
  });
  return ok;
}

export { leggiSpecVerdi, segnaSpecVerdi };

/**
 * Il contenuto di `sha` al netto delle prove del giro: chi verifica le committa mentre il controllo gira, e un
 * rilancio dopo il tetto deve ripartire dai verdi lo stesso (#2113). Senza git vale il commit.
 */
export function chiaveDelContenuto(root, sha) {
  const r = git(['ls-tree', '-r', '--full-tree', sha], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  if (!r.ok) return sha;
  const righe = r.out.split('\n').filter((l) => !dentroProveGiro(l.split('\t')[1]));
  return createHash('sha1').update(righe.join('\n')).digest('hex');
}

/** PURA. */
export function specDaRiprendere(specs, verdi) {
  const gia = verdi instanceof Set ? verdi : new Set(verdi || []);
  const restano = [];
  const saltati = [];
  for (const s of specs || []) (gia.has(s) ? saltati : restano).push(s);
  return { restano, saltati };
}

/** La memoria dei verdi sul contenuto di `sha`, nella cartella git di `root`: fuori dall'albero, mai committata. */
export function memoriaSpecVerdi(root, sha) {
  const r = git(['rev-parse', '--git-path', 'filo-spec-verdi.json'], { cwd: root });
  if (!r.ok || !r.out) return null;
  const file = resolve(root, r.out);
  const chiave = chiaveDelContenuto(root, sha);
  return { file, chiave, verdi: leggiSpecVerdi(file, chiave), segna(specs) { this.verdi = segnaSpecVerdi(file, chiave, specs); } };
}

function readKnownRed(root) {
  try {
    const j = JSON.parse(readFileSync(resolve(root, 'tests', 'rossi-noti.json'), 'utf8'));
    return Array.isArray(j.specs) ? j.specs : [];
  } catch (_) { return []; }
}

/**
 * La pratica del lavoro: dall'opzione, o dal ramo in .claude/verify-local.json.
 * Un riferimento che non si risolve ferma tutto: fondere legati alla pratica sbagliata è peggio.
 */
/**
 * Ogni lavoro locale arriva su main con la sua pratica (#908): è il registro dell'owner di cosa fa ogni sessione.
 * Tutte le strade verso main passano di qui, quindi la regola sta qui. PURA. '' = si prosegue.
 */
export function senzaPraticaStop({ checkOnly, pratica }) {
  if (checkOnly || (pratica && pratica.id)) return '';
  return [
    'Questo lavoro non ha la sua pratica, e ogni lavoro locale ne ha una: in Gestione è il registro di cosa fa ogni sessione.',
    'Aprila e legala, poi rilancia:',
    '  npm run feedback:apri -- "<titolo>" "<cosa fa il lavoro>" --locale',
    '  npm run finish -- --feedback <N>',
    'Non ho toccato niente.',
  ].join('\n');
}

/**
 * Gli spec scelti per area divisi fra PC e GitHub, col conto del lanciatore degli unit (cambiatiDelRamo): senza main
 * fresco sul PC non ne gira nessuno (#1737 giro 3). → { qui, lontani, nota }.
 */
export function specDelPc({ lontane, specs, dir }) {
  if (!lontane) return { qui: specs, lontani: [], nota: '' };
  const delRamo = specs.length ? cambiatiDelRamo(dir, 'tests') : null;
  const nota = delRamo && delRamo.errore ? `▸ Spec delle aree toccate: non so quali cambia il ramo (${delRamo.errore}), sul tuo PC non ne giro nessuno.` : '';
  return { ...specSulPc({ specs, cambiati: delRamo && !delRamo.errore ? delRamo.cambiati : null }), nota };
}

/** Perché il finish si ferma dopo la prova degli unit sulla fusione (#929). PURA. */
export function fermoDopoLaProva(prova) {
  const p = prova || {};
  if (p.errore) {
    return `✗ Non ho potuto provare gli unit sul risultato della fusione con main: ${p.errore}.\n`
      + '  Non ho chiesto la fusione. Il ramo è spedito e intatto: rilancia npm run finish.';
  }
  return '✗ Gli unit sono rossi sul risultato della fusione con main, e su main da solo no: non ho chiesto la fusione.\n'
    + '  Riallinea il ramo (git merge origin/main, o rebase), fai tornare verdi i test elencati sopra e rilancia npm run finish.';
}

/**
 * La parte dell'app (o un suo seguito) che arriva a pratica chiusa, mentre del server c'è ancora un ramo fuori da
 * main: lasciata chiusa, la pratica rifiuterebbe l'una o l'altro (regola: riaperturaConAltraInArrivo). Si riapre prima di chiedere la fusione, che così la lascia
 * aperta per lui (#938). `of`: owner-feedback.mjs. → la riga da stampare, '' se non c'era niente da fare.
 */
export async function riapriPerIlServer({ id, ramo, pendingParts = [] }, { of, ora = Date.now() } = {}) {
  if (!id || !pendingParts.length) return '';
  const letta = await of.partiDellaPratica(id).catch((e) => ({ ok: false, motivo: String((e && e.message) || e).slice(0, 200) }));
  if (!letta.ok) return `  ! la pratica non si legge (${letta.motivo}): se è chiusa, il ramo del server la troverà chiusa`;
  if (letta.status !== 'done') return '';
  const t = riaperturaConAltraInArrivo({ status: letta.status, parti: letta.parti, parte: 'app', ramo, locale: letta.locale, ora });
  if (!t.ok) return '';
  const rami = pendingParts.map((p) => p.branch).join(', ');
  const perche = `l'aveva chiusa la fusione della parte ${NOME_PARTE[t.chiusaDa]} (${new Date(t.at).toISOString()}), ma ${rami} del server non è su main. Le parti già su main ripartono da zero.`;
  const riaperta = await of.scrivi(id, 'todo', `Riaperta da finish su ${ramo}: ${perche}`);
  if (!riaperta.ok) return `  ! la pratica non si è riaperta (${riaperta.motivo}): ${rami} la troverà chiusa`;
  const presa = await of.annotaPratica(id, '');
  return `  pratica riaperta${presa.ok ? ' («In lavorazione»)' : ''}: ${perche}`;
}

/**
 * La fusione dell'app ha lasciato la pratica aperta per la parte del server, che può essere arrivata su main mentre
 * questa si fondeva (#939): si ricontano i rami del server fuori da main (`inSospeso`, riletti adesso) e, se non ne
 * resta nessuno, la pratica si chiude qui. `of`: owner-feedback.mjs. → la risposta da raccontare e la riga in più.
 */
export async function dopoLaFusioneDellApp({ reply, id, ramo }, { of, inSospeso }) {
  if (!id || !reply || reply.outcome !== 'merged' || reply.late || !(reply.pending && reply.pending.length)) return { reply, riga: '' };
  const letta = await of.partiDellaPratica(id).catch((e) => ({ ok: false, motivo: String((e && e.message) || e).slice(0, 200) }));
  if (!letta.ok) {
    return { reply, riga: `  ! la pratica non si rilegge dopo la fusione (${letta.motivo}): se intanto la parte ${NOME_PARTE.server} è arrivata su main, rilancia server:fondi e la chiude` };
  }
  const esito = dopoLaFusione({ status: letta.status, ultima: !inSospeso().length });
  if (esito === 'aperta') return { reply, riga: '' };
  const { pending: _fuori, noted: _nota, ...resto } = reply;
  if (esito === 'chiusa') {
    return { reply: { ...resto, closed: true }, riga: `  la parte ${NOME_PARTE.server} è arrivata su main mentre questa si fondeva, e la sua fusione ha chiuso la pratica` };
  }
  const nota = `Parte ${NOME_PARTE.app} (${ramo}) su main. La parte ${NOME_PARTE.server} è arrivata su main mentre questa si fondeva: era l'ultima.`;
  const chiusa = await of.scrivi(id, 'done', nota, { attore: 'routine' }).catch((e) => ({ ok: false, motivo: String((e && e.message) || e).slice(0, 200) }));
  if (!chiusa.ok) {
    return { reply: { ...resto, closed: false }, riga: `  la parte ${NOME_PARTE.server} è arrivata su main mentre questa si fondeva, ma la pratica non si è chiusa (${chiusa.motivo})` };
  }
  return { reply: { ...resto, closed: true }, riga: `  la parte ${NOME_PARTE.server} è arrivata su main mentre questa si fondeva: era l'ultima` };
}

/**
 * Il passo 5 del finish: riapre la pratica per il server se serve, registra la punta, chiede la fusione con la prova
 * degli unit e, fusa, ricontrolla i rami del server (#1336.2). Le parti del server fuori da main si contano a ogni
 * richiesta: quando main si muove e la prova si rifà, il server può essere arrivato intanto. `deps` è per le prove.
 * @returns {Promise<{ fermo?: true, prova, reply?, riga: string }>}
 */
export async function chiediLaFusione({ root = ROOT, branch, cur, pratica = null, provaDelRamo = null, specRemoti = [] }, deps = {}) {
  // Sul PC dell'owner anche la prova rifatta perché main si è mosso la fa GitHub, con gli stessi spec (#1737 giro 1).
  const prova = deps.prova || (unitLontane(root) ? (o) => provaRemota({ ...o, spec: specRemoti }) : null);
  const log = deps.log || ((s) => console.log(s));
  const of = deps.of || await import('./owner-feedback.mjs');
  const chiedi = deps.askServerMerge || askServerMerge;
  const id = pratica && pratica.id ? String(pratica.id) : '';
  // La parte del server dello stesso lavoro (ramo con lo stesso nome) non ancora su main tiene aperta la pratica (#915).
  const inSospeso = () => (id ? partiServerInSospeso(branch, { cartellaServer: cartellaDelServer(root) }) : []);
  const fuori = inSospeso();
  if (fuori.length) {
    const riga = await riapriPerIlServer({ id, ramo: branch, pendingParts: fuori }, { of });
    if (riga) log(riga);
  }
  // Il registro dei rami (#1148): la punta che si fonde l'ha scritta questa sessione, con la fiducia del suo biglietto.
  for (const riga of await (deps.registraNelRegistro || registraNelRegistro)({ ramo: branch, sha: cur, feedbackId: id, root })) log(`  ${riga}`);
  const primaProva = provaDaRiusare({ fatta: provaDelRamo, punta: cur });
  if (primaProva) log('\n▸ Unit sulla fusione: vale la prova fatta qui sopra sullo stesso ramo. Se main si è mosso, il server lo dice e la rifaccio.');
  let tentativo = 0;
  const giro = await chiediConProva({
    root, punta: cur, primaProva,
    ...(prova ? { prova } : {}),
    fermaSe: (p) => !!(p.errore || p.esito === 'rosso_sulla_fusione'),
    chiedi: (provaUnit) => {
      const pendingParts = tentativo++ === 0 ? fuori : inSospeso();
      log('\n▸ Chiedo al server di fondere');
      log(id ? `  pratica ${pratica.seq ? `#${pratica.seq}` : id}` : '  nessuna pratica collegata: se i controlli fermano, la fusione aspetta il tuo sì');
      for (const p of pendingParts) log(`  parte del server non ancora su main: ${p.branch} (la pratica resta aperta per lei)`);
      return chiedi({ branch, sha: cur, feedbackId: id, pendingParts, provaUnit });
    },
    mainMosso: (r) => !!(r && r.outcome === 'main_moved'),
    scrivi: (s) => log(`\n${s}`),
  });
  if (giro.fermo) return { fermo: true, prova: giro.prova, riga: '' };
  const dopo = id ? await dopoLaFusioneDellApp({ reply: giro.reply, id, ramo: branch }, { of, inSospeso }) : { reply: giro.reply, riga: '' };
  return { prova: giro.prova, reply: dopo.reply, riga: dopo.riga };
}

async function praticaDelLavoro(valore) {
  const branchCorrente = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const scritta = (readState()[branchCorrente] || {});
  if (valore === null || valore === undefined) {
    return scritta.feedbackId ? { id: String(scritta.feedbackId), seq: scritta.feedbackNum || null } : null;
  }
  const { risolviFeedback } = await import('./lib/pratica-locale.mjs');
  const { acquireBearer, FIRESTORE_BASE } = await import('./lib/firestore-auth.mjs');
  let r;
  let lavorabile = { ok: true };
  try {
    const bearer = await acquireBearer();
    r = await risolviFeedback(valore, { bearer, base: FIRESTORE_BASE });
    if (r.ok) {
      const { praticaPerLaSessione } = await import('./owner-feedback.mjs');
      lavorabile = await praticaPerLaSessione(r.id, { bearer, allaChiusura: true });
    }
  } catch (e) {
    r = { ok: false, motivo: String((e && e.message) || e).slice(0, 200) };
  }
  if (!r.ok) {
    console.error(`Pratica non trovata: ${r.motivo} — non ho toccato niente.`);
    process.exit(1);
  }
  if (!lavorabile.ok) {
    const { rifiutoPratica } = await import('./owner-feedback.mjs');
    console.error(`${rifiutoPratica(r.id, lavorabile)}\nNon ho legato il lavoro a questa pratica e non ho toccato niente.`);
    process.exit(1);
  }
  if (scritta.feedbackId && scritta.feedbackId !== r.id) {
    console.error(`  (il ramo era legato a un'altra pratica, ${scritta.feedbackNum ? '#' + scritta.feedbackNum : scritta.feedbackId}: vale quella indicata adesso)`);
  }
  return r;
}

async function main() {
  const argv = process.argv.slice(2);
  // Un aiuto vero: senza, QUALUNQUE argomento (`--help` compreso) faceva
  // partire l'intera chiusura, e chi voleva solo sapere cosa fa lo strumento
  // si ritrovava dentro la procedura (feedback #565).
  const AIUTO = [
    'Uso: npm run finish [-- --check] [-- --feedback <N>]',
    '',
    '  (nessun argomento)   chiude il lavoro: controlli, verifica, richiesta di fusione',
    '  --check              esegue i controlli e si ferma prima di chiedere la fusione',
    '                       (con npm: `npm run finish -- --check`, oppure `npm run finish:check`)',
    '  --feedback <N>       la pratica di questo lavoro (numero o id): senza, quella scritta da',
    '                       verify-local start --feedback. Senza nessuna delle due non si chiude.',
    '                       Un lavoro locale provato, o approvato da te, non aspetta il sì.',
    '                       Su un feedback di un utente la frase per lui la scrive la sessione:',
    '                       npm run feedback -- <N> --frase "…" (vale anche a pratica chiusa)',
    '  --help               questa schermata',
    '',
    `Dentro Claude Code un lancio si ferma da sé dopo ${TETTO_LANCIO_MIN} minuti, fra un lotto di spec e l'altro, ed esce`,
    `con ${USCITA_A_META}: rilanciato sullo stesso commit riprende dai verdi. ${VAR_TETTO}=<minuti> cambia il tetto, 0 lo toglie.`,
  ].join('\n');
  if (argv.includes('--help') || argv.includes('-h')) { console.log(AIUTO); return; }
  // Un argomento che non conosciamo NON fa partire la chiusura: prima faceva
  // girare tutto — controlli, verifica e, con la verifica già a posto, il
  // ramo spedito e la fusione chiesta — per un errore di battitura
  // (feedback #565).
  // `npm run finish --check` non arriva qui: npm si prende `--check` come roba
  // sua e lo strumento parte SENZA, cioè spedisce il ramo e chiede la fusione
  // a chi voleva solo i controlli. L'opzione resta scritta nell'ambiente: da
  // lì ce ne accorgiamo e ci fermiamo (feedback #565).
  const { argomentiDaNpm, opzioneStorpiata } = await import('./lib/argomenti.mjs');
  const storpiata = opzioneStorpiata(process.env, ['--check', '--feedback']);
  if (storpiata) {
    console.error(`${storpiata}
`);
    console.error(AIUTO);
    process.exit(1);
  }
  const daNpm = argomentiDaNpm(process.env, { opzioni: ['--check', '--feedback'], conValore: ['--feedback'] });
  if (daNpm.errore) { console.error(daNpm.errore); process.exit(1); }
  if (daNpm.nota) { console.error(daNpm.nota); argv.push(...daNpm.args); }
  // Prima dell'elenco degli sconosciuti: a chi prova la vecchia scorciatoia
  // serve il PERCHÉ, non «argomento sconosciuto» (feedback #565).
  if (argv.includes('--no-verify')) {
    console.error('La scorciatoia --no-verify non esiste più: i controlli e la verifica');
    console.error('indipendente girano sempre (SPEC-RIDISEGNO-MAX.md §8).');
    process.exit(1);
  }
  const { estraiOpzioneFeedback, parseRiferimento } = await import('./lib/pratica-locale.mjs');
  const opzFeedback = estraiOpzioneFeedback(argv);
  if (opzFeedback.errore) { console.error(`${opzFeedback.errore} — non ho toccato niente.`); process.exit(1); }
  if (opzFeedback.valore !== null) {
    const rif = parseRiferimento(opzFeedback.valore);
    if (!rif.ok) { console.error(`${rif.motivo} — non ho toccato niente.`); process.exit(1); }
  }
  const ignoti = opzFeedback.resto.filter((a) => !['--check', '--help', '-h'].includes(a));
  if (ignoti.length) {
    console.error(`Argomento sconosciuto: ${ignoti.join(' ')} — non ho toccato niente.\n`);
    console.error(AIUTO);
    process.exit(1);
  }
  const checkOnly = argv.includes('--check');
  const inizio = Date.now();
  const tettoLetto = minutiDelTetto(process.env);
  if (tettoLetto.errore) { console.error(tettoLetto.errore); process.exit(1); }
  const tetto = apriTetto(tettoLetto.minuti, { inizio });
  // Un numero sbagliato si scopre adesso, non dopo i controlli.
  const pratica = checkOnly ? null : await praticaDelLavoro(opzFeedback.valore);
  const senza = senzaPraticaStop({ checkOnly, pratica });
  if (senza) { console.error(senza); process.exit(1); }

  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
  if (!branch || branch === 'HEAD') { console.error('Stato del repo non chiaro: nessun ramo corrente.'); process.exit(1); }
  // Lavorare direttamente sul ramo principale non ha più senso: da questa
  // macchina su main non scrive più nessuno, quindi un lavoro fatto lì non ha
  // nessun modo di arrivare agli utenti. Meglio dirlo adesso che dopo mezz'ora
  // di controlli verdi seguiti da un rifiuto.
  const principale = defaultBranch();
  if (isProtectedBranch(branch, principale)) {
    console.error(`Sei su '${branch}', e da qui sul ramo principale non scrive più nessuno: la fusione`);
    console.error('la fa il server, e fonde un RAMO. Sposta il lavoro in una cartella dedicata:');
    console.error('  git worktree add .claude/worktrees/<nome> -b claude/<nome>');
    process.exit(1);
  }

  // I controlli provano un commit (#1480): anche un file nuovo nato da una shell ne resterebbe fuori in silenzio.
  const fuori = [...new Set([git(['diff', '--name-only', 'HEAD']), git(['ls-files', '--others', '--exclude-standard'])]
    .flatMap((r) => (r.ok ? r.out.split('\n') : ['(stato della cartella illeggibile)'])).filter(Boolean))];
  if (fuori.length) {
    console.error(testoFuoriDaiCommit(fuori));
    process.exit(1);
  }
  // Anche con --check, che la prova sulla fusione la fa solo per giudicare unit rossi: i resti di una prova interrotta non aspettano la prossima.
  pulisciResti({ git: gitIn(ROOT) });

  // Lo sha si fissa adesso e i controlli girano in una cartella staccata su di lui: se intanto questa cartella cambia
  // ramo (un altro worker, un checkout), l'esito resta di questo commit (#1480, D-91).
  const shaProvato = git(['rev-parse', 'HEAD']).out;
  // #2571: un lancio interrotto non lascia processi né righe; il suo segno dice a chi viene dopo cosa si è fermato e dove.
  const morta = corsaInterrotta(ROOT);
  if (morta) console.log(`\n▸ Il lancio precedente: ${guastoDellaCorsa(morta, letturaMemoria()).slice(PREFISSO_CORSA.length)}`);
  const corsa = apriCorsa(ROOT, { sha: shaProvato });
  // Ogni corsa arrivata in fondo è la misura che un ramo largo non va oltre il tetto dei comandi (#2571).
  process.on('exit', () => console.log(`\n▸ Memoria della corsa: ${corsa.bilancio().replace(/^memoria: /, '')}`));
  const albero = apriProvaSulCommit({ root: ROOT, sha: shaProvato });
  if (albero.errore) { console.error(`\n✗ ${albero.errore}`); process.exit(1); }
  process.on('exit', () => { const c = albero.chiudi(); if (!c.ok) console.error(`[finish] ${c.motivo}: la cartella di prova resta, la toglie il prossimo giro`); });
  console.log(`\n▸ Controlli su ${branch} ${shaProvato.slice(0, 8)}, in una cartella staccata (${albero.dir})`);

  // La linea principale VERA è su origin: il ref locale può essere indietro di
  // centinaia di commit (vedi resolveDiffBase). Un fetch qui serve a due cose:
  // la base del diff per gli spec mirati e la guardia sul ramo rimasto indietro.
  const { fetchOk, remoteRefOk } = aggiornaMain(ROOT);
  const { base, note } = resolveDiffBase({ fetchOk, remoteRefOk });
  if (note) console.log(`\n${note}`);
  console.log(`\n${testoBaseMain({ base, sha: git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]).out, fetchOk })}`);

  {
    const behind = Number(git(['rev-list', '--count', `${shaProvato}..${base}`]).out);
    const prova = !checkOnly && behind > 0 ? provaFusione(base, albero.dir) : null;
    const stop = behindMainStop(behind, { checkOnly, prova });
    if (stop) { console.error(`\n${stop}`); process.exit(1); }
    const nota = behindMainNota(behind, { checkOnly });
    if (nota) console.log(`\n${nota}`);
  }

  // L'esito della verifica si legge PRIMA dei controlli: è lui a dire se gli
  // spec delle aree sono già stati corsi su questo contenuto (il cancello vero
  // resta più sotto, dopo i controlli, dov'è sempre stato).
  const v = verdictForCurrentBranch(ROOT);
  const spec = specDaRilanciare({ checkOnly, ok: v.ok, sha: v.entry && v.entry.sha, tollerato: v.tollerato });
  let unitRossi = false;
  let provaDelRamo = null;

  // Sul PC dell'owner gli unit arrivati da main girano su GitHub (D-185): la corsa parte adesso e l'esito si legge dopo
  // la verifica, che senza --check ferma prima e la corsa non serve. Qui il lanciatore prende solo i file del ramo.
  const lontane = unitLontane(ROOT);
  let avvioRemoto = null;
  let rossiQui = false;
  let specRemoti = [];
  if (lontane) process.env[VAR_LONTANE] = '1';

  {
    // Gli spec si scelgono PRIMA dei controlli di logica: se non potranno partire, ci si ferma
    // adesso e non dopo gli unit test.
    if (!spec.rilancia) console.log(`\n${spec.nota}`);
    const scelta = spec.rilancia ? cambiatiPerLaScelta({ base, marker: readMarker(ROOT), root: albero.dir }) : { changed: [], nota: '' };
    if (scelta.nota) console.log(`\n${scelta.nota}`);
    const changed = scelta.changed;
    const { specs, soloCommenti, troppoLarghi } = specDellaScelta({ changed, base, root: albero.dir });
    // Il riallineamento senza file risolti l'ha già detto nella sua nota.
    const motivo = spec.rilancia && (changed.length || !scelta.nota) ? motivoDellaScelta({ changed, soloCommenti, troppoLarghi, specs: specs.length }) : '';
    if (motivo) console.log(`\n${motivo}`);
    // Sul PC dell'owner gli spec arrivati da main li prova GitHub, come gli unit (D-185, #1737 giro 1).
    const divisi = specDelPc({ lontane, specs, dir: albero.dir });
    if (divisi.nota) console.log(`\n${divisi.nota}`);
    const qui = divisi.qui;
    specRemoti = divisi.lontani;
    const { blocking, informative } = splitKnownRed(qui, readKnownRed(albero.dir));
    // La corsa parte adesso e l'esito si legge dopo la verifica, che senza --check ferma prima e la corsa non serve.
    if (lontane && (checkOnly || v.ok)) {
      // La corsa scarica il ramo da origin.
      const fermo = spedisciIlRamo({ branch, cur: shaProvato, principale });
      if (fermo) { console.error(`\n✗ ${fermo}\n  GitHub non avrebbe il commit da provare.`); process.exit(1); }
      avvioRemoto = await avviaProvaRemota({ root: ROOT, punta: shaProvato, spec: specRemoti });
      if (avvioRemoto.errore) { console.error(`\n${giudizioRemoto({ prova: { errore: avvioRemoto.errore } }).messaggio}`); process.exit(1); }
      console.log(`\n▸ Unit sulla fusione con main ${avvioRemoto.main.slice(0, 8)}: li prova GitHub (corsa ${avvioRemoto.corsa}), di solito in 20-30 minuti.`
        + '\n  Sul tuo PC giro solo quelli che il ramo cambia; l\'esito di GitHub lo leggo dopo gli spec.'
        + (specRemoti.length ? `\n  Nella stessa corsa GitHub prova anche ${specRemoti.length} spec delle aree toccate che il ramo non cambia; qui giro solo quelli del ramo (${qui.length}).` : ''));
    } else if (specRemoti.length) {
      console.log(`\n▸ Spec delle aree toccate che il ramo non cambia (${specRemoti.length}): sul tuo PC non li giro, li prova GitHub quando chiudi il lavoro.`);
    }
    console.log(`\n${stimaDurataControlli([blocking.length, informative.length], tetto ? tetto.minuti : 0).testo}`);
    if (qui.length) {
      const schermo = preparaLancioElectron('npx', []);
      if (!schermo.ok) { console.error(`\n✗ ${schermo.motivo}`); process.exit(1); }
      if (schermo.nota) console.log(`\n${schermo.nota}`);
    }
    // 1. Logica pura — veloce, nessuna finestra che si apre.
    corsa.fase('controlli di logica');
    console.log(`\n▸ ${testoMemoria(letturaMemoria())}`);
    if (!run(process.execPath, [join(albero.dir, 'scripts', 'run-unit-tests.mjs')], 'Controlli di logica', undefined, albero.dir)) {
      if (lontane) {
        rossiQui = true;
        console.log('\n▸ Controlli di logica non verdi sul tuo PC: li giudica la prova su GitHub, che li rifà sulla fusione con main');
      } else {
        console.log('\n▸ Controlli di logica rossi sul ramo da solo: prima di giudicarli li provo come arriverebbero su main');
        const puntaProvata = shaProvato;
        const prova = provaUnitSullaFusione({ root: ROOT, punta: puntaProvata, ancheContenuto: true });
        provaDelRamo = { prova, punta: puntaProvata };
        const esito = esitoUnitDelRamo({ checkOnly, prova });
        (esito.rosso ? console.error : console.log)(`\n${esito.messaggio}`);
        if (esito.ferma) process.exit(1);
        unitRossi = esito.rosso;
      }
    }
    // 2. Spec mirati alle aree toccate. La suite completa gira SOLO in GitHub
    //    Actions, a ogni fusione su main: qui serve il segnale rapido.
    const memoria = memoriaSpecVerdi(ROOT, shaProvato);
    if (blocking.length) {
      if (!runSpecsALotti(blocking, `Spec delle aree toccate (${blocking.length})`, albero, memoria, corsa.fase, tetto)) {
        console.error('\n✗ Spec rossi: non pubblico. Sistema e rilancia.');
        if (tetto && tetto.rimasti.length) console.error(`  Al tetto del lancio (${tetto.minuti} minuti) restavano ancora ${tetto.rimasti.length} spec da correre.`);
        if (unitRossi) console.error('  Rossi anche i controlli di logica, più sopra.');
        process.exit(1);
      }
    }
    if (informative.length) {
      // Rossi noti su questa macchina (tests/rossi-noti.json): si vedono, non
      // fermano. Se uno diventa verde, è ora di toglierlo dall'elenco.
      const ok = runSpecsALotti(informative, `Spec fra i rossi noti (${informative.length}, non bloccano; feedback #563)`, albero, memoria, corsa.fase, tetto);
      if (!tetto || !tetto.rimasti.length) {
        console.log(ok
          ? '\n(i rossi noti toccati sono verdi qui: valuta se toglierli da tests/rossi-noti.json)'
          : '\n(rossi noti anche su main su questa macchina: non fermano la pubblicazione)');
      }
    }
    // Fermarsi da sé fra due lotti batte la morte al tetto del comando: il rilancio riparte dai verdi (#2777).
    if (tetto && tetto.rimasti.length) {
      const fine = uscitaAlTetto({ minuti: tetto.minuti, rimasti: tetto.rimasti, verdi: memoria ? leggiSpecVerdi(memoria.file, memoria.chiave).size : 0, unitRossi });
      (fine.codice === USCITA_A_META ? console.log : console.error)(`\n${fine.testo}`);
      process.exit(fine.codice);
    }
    // 2b. Le prove importanti (#2501), su ogni ramo: decidono la pubblicazione, col loro tetto di durata.
    const importanti = join(albero.dir, 'scripts', 'test-importanti.mjs');
    const conLeProve = existsSync(importanti) && existsSync(join(albero.dir, 'tests', 'importanti.spec.mjs'));
    if (conLeProve) corsa.fase('prove importanti');
    if (conLeProve && !run(process.execPath, [importanti], 'Prove importanti', undefined, albero.dir)) {
      console.error('\n✗ Prove importanti rosse, o sopra il tetto di durata: non pubblico. Sistema e rilancia.');
      if (unitRossi) console.error('  Rossi anche i controlli di logica, più sopra.');
      process.exit(1);
    }
  }

  // 3. La VERIFICA avversariale: un'istanza diversa da chi ha scritto il codice
  //    ha provato a romperlo, senza vedere il diff. È l'unico controllo che
  //    trova i lavori "verdi ma sbagliati": i test qui sopra li ha scritti chi
  //    ha fatto il lavoro, quindi hanno i suoi stessi punti ciechi. In cloud
  //    questo passaggio c'è da sempre; qui mancava, e si pubblicava senza.
  {
    const esito = esitoVerificaPerCheck({ checkOnly, ok: v.ok, reason: v.reason });
    if (esito.nota) console.log(`\n${esito.nota}`);
    if (esito.ferma) {
      console.error(`\n✗ Verifica mancante o non superata: ${v.reason}`);
      console.error('  Non pubblico. Per farla partire:');
      console.error('    node scripts/verify-local.mjs start "<cosa aveva chiesto l\'owner>"');
      console.error('  poi consegna il testo stampato a un\'ISTANZA NUOVA (non a te stesso:');
      console.error('  chi ha scritto il codice non può verificarlo), e lascia che registri');
      console.error('  la critica. Un esito vale per il commit su cui è stato dato: se il');
      console.error('  ramo cambia, serve un\'altra verifica (rilancia `start`, senza');
      console.error('  argomenti).');
      process.exit(1);
    }
    if (v.ok) {
      console.log(`\n▸ Verifica indipendente: superata su ${v.entry?.sha?.slice(0, 8) || '—'}${v.server ? `, con il ramo del server ${v.server.ramo} su ${v.server.sha.slice(0, 8)}` : ''}`);
      if (v.server && v.server.tollerato) console.log(`  ${v.reason}`);
      // Il verdetto vale per un commit. Se dopo di lui dalle prove del giro si
      // è solo tolto, regge lo stesso (#661): quando succede si DICE quali file
      // sono passati, perché un cancello che si apre in silenzio è
      // indistinguibile da uno che non c'è.
      if (v.tollerato) {
        console.log(`  Il ramo si è mosso dopo la verifica, ma solo togliendo prove o casi dalle prove del giro: ${(v.files || []).join(', ')}`);
        console.log('  Quello che gira non è cresciuto rispetto al contenuto verificato, quindi il verdetto regge.');
      }
    }
  }

  if (lontane) {
    const prova = await attendiProvaRemota(avvioRemoto);
    const g = giudizioRemoto({ prova, rossiQui });
    (g.ferma ? console.error : console.log)(`\n${g.messaggio}`);
    if (g.ferma) process.exit(1);
    provaDelRamo = { prova, punta: shaProvato };
  }

  if (unitRossi) {
    console.error('\n✗ Controlli di logica rossi, più sopra: sistema e rilancia.');
    process.exit(1);
  }
  const ora = git(['rev-parse', 'HEAD']).out;
  const mossa = ora !== shaProvato ? `la cartella si è mossa durante i controlli (adesso ${git(['rev-parse', '--abbrev-ref', 'HEAD']).out || 'staccata'} ${ora.slice(0, 8)})` : '';
  if (checkOnly) {
    console.log(`\n✓ Controlli passati (--check: non chiedo la fusione) su ${branch} ${shaProvato.slice(0, 8)}.${mossa ? ` Valgono per quel commit: ${mossa}.` : ''}`);
    return;
  }
  // Si spedisce e si chiede di fondere solo il commit provato.
  if (mossa) { console.error(`\n✗ ${mossa}: i controlli valgono per ${shaProvato.slice(0, 8)}, non per quello che c'è adesso. Rilancia.`); process.exit(1); }

  // 4. Il ramo dev'essere SU ORIGIN: il server fonde ciò che vede lui, non ciò
  //    che c'è su questo disco. L'hook di salvataggio di solito l'ha già
  //    spedito, ma se per qualsiasi motivo non è andato, il server guarderebbe
  //    una versione vecchia — o un ramo che per lui non esiste.
  const cur = git(['rev-parse', 'HEAD']).out;
  {
    const fermo = spedisciIlRamo({ branch, cur, principale });
    if (fermo) {
      console.error(`\n✗ ${fermo}`);
      console.error('  Il server non avrebbe la versione appena controllata.');
      process.exit(1);
    }
  }

  // I controlli durano minuti: intanto il ramo omonimo del server può essersi mosso, e il verdetto vale
  // per tutti e due (#1062).
  {
    const ancora = verdictForCurrentBranch(ROOT);
    if (!ancora.ok) {
      console.error(`\n✗ La verifica non regge più: ${ancora.reason}`);
      console.error('  Non chiedo la fusione.');
      process.exit(1);
    }
  }

  // 5. La fusione la CHIEDE, non la fa: su main scrive solo il server, con
  //    un'identità che qui non esiste.
  const giro = await chiediLaFusione({ branch, cur, pratica, provaDelRamo, specRemoti });
  if (giro.fermo) {
    console.error(`\n${fermoDopoLaProva(giro.prova)}`);
    process.exit(1);
  }
  const { reply } = giro;
  // C'è (o può esserci) una richiesta in attesa: suona il campanello, così una finestra
  // di Filo GIÀ APERTA se ne accorge da sola. Non è un permesso in più — non
  // crea niente e non approva niente, fa solo rileggere l'elenco vero — ed è
  // l'unica cosa che impedisce alla richiesta di cui parla il messaggio qui sotto
  // di comparire soltanto a chi apre una scheda nuova.
  if (richiestaForseInAttesa(reply)) mergeApprovalSignal.note(reply.requestId);
  const code = exitCodeForOwnerMerge(reply);
  const message = messageForOwnerMerge(reply, branch, { feedbackId: pratica ? pratica.id : '', feedbackNum: pratica ? pratica.seq : '' });
  if (code === 0) console.log(`\n${message}`);
  else console.error(`\n${message}`);
  if (giro.riga) console.log(giro.riga);
  if (pratica && pratica.id) {
    const { fraseDaScrivere } = await import('./owner-feedback.mjs');
    const frase = await fraseDaScrivere(pratica.id, pratica.seq ? `#${pratica.seq}` : pratica.id);
    if (frase) console.log(`\n${frase}`);
  }
  process.exit(code);
}

const isMainModule = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
// Un guasto imprevisto deve FERMARE, non finire in un errore che nessuno legge:
// senza questo, una promessa rifiutata uscirebbe con un codice che sembra un ok.
if (isMainModule) main().catch((e) => { console.error(`\n✗ ${(e && e.message) || e}`); process.exit(1); });
