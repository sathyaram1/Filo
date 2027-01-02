// finish-local.mjs — chiude un lavoro LOCALE e lo pubblica, una volta sola.
//
// PERCHÉ ESISTE
//   Fino al 2026-08-07 una sessione locale pubblicava sul ramo principale a
//   OGNI modifica di file. Tre conseguenze, tutte reali:
//
//   1. Una versione viene costruita e distribuita agli utenti ogni notte,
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
//   La scorciatoia --no-verify NON esiste più: la
//   verifica indipendente non si salta — un controllo che si può saltare
//   finisce saltato proprio nei casi in cui serviva.
//
// LA FUSIONE NON LA FA PIÙ QUESTA MACCHINA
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
// SE IL SERVER BLOCCA (#908)
//   I controlli deterministici del server fermano chi tocca le aree protette, e
//   il lavoro locale ci cade quasi sempre. Con la pratica (`--feedback`, o il
//   feedbackId che `verify-local.mjs start --feedback` scrive nel ramo) il server
//   rilegge il feedback: un lavoro locale col mittente provato si fonde senza
//   chiedere, i blocchi restano registrati e la pratica si chiude. Senza pratica
//   qui non si parte (senzaPraticaStop); con una non ammessa il server apre una
//   richiesta che aspetta il sì dell'owner in Gestione. Qui si dice bene (messageForOwnerMerge) e si suona il
//   campanello per la pagina già aperta (src/main/services/mergeApprovalSignal.js).

import { execFileSync, spawnSync } from './lib/lanci-nascosti.cjs';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverDelRamo, verdictForCurrentBranch, readState, registraPunteScritte, writeState } from './verify-local.mjs';
import { dopoIlFinish } from './lib/domande-locali.mjs';
import { askServerMerge, messageForOwnerMerge, exitCodeForOwnerMerge, richiestaForseInAttesa } from './lib/owner-merge.mjs';
import { preparaLancioElectron } from './lib/schermo-virtuale.mjs';
import { lottiPerRigaDiComando } from './lib/riga-di-comando.mjs';
import { readKnownRed, splitKnownRed } from './lib/rossi-noti.mjs';
import { chiaveDelContenuto, leggiSpecVerdi, memoriaSpecVerdi, rigaVerdi as rigaDeiVerdi, segnaSpecVerdi, specDaRiprendere } from './lib/spec-verdi.mjs';
import { cambiatiPerLaScelta, mainUgualeAlRamo, testoRamoUgualeAMain } from './lib/confronto-con-main.mjs';
import { PROVE_DI_CHI_DECIDE, specsForChangedFiles, motivoDellaScelta, specDellaScelta, specChiesti } from './lib/spec-che-usano.mjs';
import { leggiMappa, testoDellaMappa } from './lib/mappaDelRamo.mjs';
import { NOME_PARTE, dopoLaFusione, partiServerInSospeso, riaperturaConAltraInArrivo } from './lib/parti-lavoro.mjs';
import { apriProvaSulCommit, flagDelRegistro, leggiRossiDellaCorsa, rossiDelleRighe, pulisciResti, gitIn, provaUnitSullaFusione, refspecMain } from './lib/unit-sulla-fusione.mjs';
import { proveInGithub, testoEsiti } from './lib/prove-in-github.mjs';
import { pushRamoCorrente } from './lib/canale-spedizione.mjs';
import { repoDaRemoto } from './rossi-della-suite.mjs';
import { unitLontane, VAR_LONTANE, specSulPc, cambiatiDelRamo } from './lib/unit-sul-pc.mjs';
import { cartellaDelServer } from './server-fondi-pratica.mjs';
import { motivoNonSpedibile, installaControlloSpedizione } from './lib/copie-di-dati.mjs';
import { apriCorsa, corsaInterrotta, guastoDellaCorsa, PREFISSO_CORSA } from './lib/corsa-controlli.mjs';
import { esitoUnitDelRamo } from './lib/unit-del-ramo.mjs';
import { TETTO_LANCIO_MIN, USCITA_A_META, VAR_TETTO, aLotti, apriTetto, minutiDelTetto, minutiPreparaAndroid, stimaDelLancio, uscitaAlTetto } from './lib/tetto-controlli.mjs';
import { letturaMemoria, testoMemoria } from './lib/memoria-contenitore.mjs';
import { limiteQui } from './lib/limite-sessione.mjs';
import { accanto, FILE_IN_CORSO } from './lib/campione-memoria.mjs';
import { posizioneDelRamo, testoPosizione } from './lib/posizione-ramo.mjs';
import { testoRifiutoVerifica } from './lib/rifiuto-verifica.mjs';
import { proveAndroid, segnoDiPronta } from './lib/android.mjs';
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
 * Spedisce il ramo su origin e controlla che lì ci sia `cur`. '' = fatto, se no il perché. Dal PC dell'owner è l'unico
 * punto che scrive su origin: qualunque cosa sia successa prima, il ramo principale non parte.
 */
function spedisciIlRamo({ branch, cur, principale }) {
  // Una copia dei dati del server (#1108) o un segreto (#3154) nei commit da spedire ferma: qui la storia non si riscrive, è quella controllata.
  let fermo = '';
  try { installaControlloSpedizione(ROOT); } catch (_) { /* per i push a mano dopo: questo lo controlla la riga sotto */ }
  try { fermo = motivoNonSpedibile(ROOT); } catch (_) { /* senza elenco si spedisce: la sentinella resta la seconda rete */ }
  if (fermo) return fermo;
  if (isProtectedBranch(branch, principale)) return `'${branch}' è il ramo principale: da qui non si spedisce.`;
  // La DESTINAZIONE è dichiarata dentro pushArgs: non la sceglie la configurazione locale di git.
  const pushed = git(pushArgs(branch));
  if (!pushed.ok) return testoPosizione(branch, posizioneDelRamo(git, branch), pushed.out);
  // Se `origin/<ramo>` non si risolve, `out` è il testo dell'errore di git, non uno sha.
  const rem = git(['rev-parse', `origin/${branch}`]);
  if (!rem.ok) return `Ho spedito '${branch}' ma su origin non lo trovo:\n${rem.out.slice(0, 300)}`;
  if (rem.out !== cur) return `Su origin '${branch}' è a ${rem.out.slice(0, 8)}, qui siamo a ${cur.slice(0, 8)}.`;
  return '';
}

/**
 * In routine, prima delle prove in GitHub: il ramo parte come al rilascio, anche riscritto da un rebase, che la
 * spedizione qui sopra rifiuta (chi riallinea restava a correre tutto qui). '' = su origin c'è `sha`, se no il perché.
 */
function spedisciPerLeProve(branch, sha) {
  const arrivato = () => git(['ls-remote', 'origin', `refs/heads/${branch}`]).out.startsWith(sha);
  if (arrivato()) return '';
  const p = pushRamoCorrente(ROOT);
  if (!p.ok || p.skipped) return p.reason;
  return arrivato() ? '' : `su origin '${branch}' non è a ${sha.slice(0, 8)}`;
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

/** Dove sta adesso la cartella, se durante i controlli ha lasciato il commit provato; '' se è ancora lì (#1480). */
function cartellaMossa(sha) {
  const ora = git(['rev-parse', 'HEAD']).out;
  return ora !== sha ? `la cartella si è mossa durante i controlli (adesso ${git(['rev-parse', '--abbrev-ref', 'HEAD']).out || 'staccata'} ${ora.slice(0, 8)})` : '';
}

function testoCheckPassato(branch, sha, mossa, solo = null) {
  return `\n✓ ${solo ? `Passati gli unit${solo.length ? ` e ${solo.length} spec` : ''}` : 'Controlli passati'} (--check: non chiedo la fusione) su ${branch} ${sha.slice(0, 8)}.${mossa ? ` Valgono per quel commit: ${mossa}.` : ''}`;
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

export { PROVE_DI_CHI_DECIDE, specsForChangedFiles, motivoDellaScelta, specDellaScelta };

export { splitKnownRed };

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

export { esitoUnitDelRamo };

/**
 * Gli spec delle aree toccate si lanciano? PURA. Sono la parte lunga della chiusura: li corre `finish:check` prima
 * della consegna, e un lavoro che ha passato la verifica si fonde senza rifarli (#4553), perché la suite su main li
 * riprova dopo. La logica pura non si salta: le prove del giro committate da chi verifica passano solo di qui.
 */
export function specDaRilanciare({ checkOnly, ok, sha, tollerato }) {
  if (checkOnly || !ok) return { rilancia: true, nota: '' };
  const dove = String(sha || '').slice(0, 8) || '—';
  return {
    rilancia: false,
    nota: `▸ Spec delle aree toccate: il lavoro ha passato la verifica indipendente su ${dove}${tollerato ? ' (da lì il ramo si è mosso solo dentro le prove del giro)' : ''}, non li lancio. Li corre \`npm run finish:check\` prima della consegna, e la suite intera su main dopo la fusione.\n  La logica pura gira lo stesso: le prove del giro passano solo di qui.`,
  };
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
  const passi = tetto ? aLotti(restano, tetto.specPerLotto, tetto.tempi) : [restano];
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

export { leggiSpecVerdi, segnaSpecVerdi, chiaveDelContenuto, specDaRiprendere, memoriaSpecVerdi };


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
 * Il passo 5 del finish: riapre la pratica per il server se serve, registra le punte, chiede la fusione e, fusa,
 * ricontrolla i rami del server (#1336.2). `serverAtteso`: la punta del server del verdetto. `deps` è per le prove.
 * @returns {Promise<{ reply, riga: string }>}
 */
export async function chiediLaFusione({ root = ROOT, branch, cur, pratica = null, serverAtteso = '' }, deps = {}) {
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
  // Il registro dei rami (#1148): le punte che si fondono, app e server (#1648), le ha scritte questa sessione.
  for (const riga of await (deps.registraPunteScritte || registraPunteScritte)({ ramo: branch, sha: cur, feedbackId: id, serverAtteso, root })) log(`  ${riga}`);
  log('\n▸ Chiedo al server di fondere');
  log(id ? `  pratica ${pratica.seq ? `#${pratica.seq}` : id}` : '  nessuna pratica collegata: se i controlli fermano, la fusione aspetta il tuo sì');
  for (const p of fuori) log(`  parte del server non ancora su main: ${p.branch} (la pratica resta aperta per lei)`);
  const reply = await chiedi({ branch, sha: cur, feedbackId: id, pendingParts: fuori });
  return id ? dopoLaFusioneDellApp({ reply, id, ramo: branch }, { of, inSospeso }) : { reply, riga: '' };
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
    '  --solo [spec…]       con --check: gli unit e gli spec scritti qui, niente altro. Per chi corregge o riallinea:',
    '                       `npm run finish:check -- --solo tests/a.spec.mjs tests/b.spec.mjs`',
    '  --feedback <N>       la pratica di questo lavoro (numero o id): senza, quella scritta da',
    '                       verify-local start --feedback. Senza nessuna delle due non si chiude.',
    '                       Un lavoro locale provato, o approvato da te, non aspetta il sì.',
    '                       Su un feedback di un utente la frase per lui la scrive la sessione:',
    '                       npm run feedback -- <N> --frase "…" (vale anche a pratica chiusa)',
    '  --help               questa schermata',
    '',
    `Dentro Claude Code un lancio si ferma da sé dopo ${TETTO_LANCIO_MIN} minuti, fra un lotto di spec e l'altro, ed esce`,
    `con ${USCITA_A_META}: rilanciato sullo stesso commit riprende dai verdi. ${VAR_TETTO}=<minuti> cambia il tetto, 0 lo toglie.`,
    'Nelle routine --check manda unit e spec in GitHub, su più macchine: FILO_PROVE_QUI=1 li tiene qui.',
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
  const storpiata = opzioneStorpiata(process.env, ['--check', '--solo', '--feedback']);
  if (storpiata) {
    console.error(`${storpiata}
`);
    console.error(AIUTO);
    process.exit(1);
  }
  const daNpm = argomentiDaNpm(process.env, { opzioni: ['--check', '--solo', '--feedback'], conValore: ['--feedback'] });
  if (daNpm.errore) { console.error(daNpm.errore); process.exit(1); }
  if (daNpm.nota) { console.error(daNpm.nota); argv.push(...daNpm.args); }
  // Prima dell'elenco degli sconosciuti: a chi prova la vecchia scorciatoia
  // serve il PERCHÉ, non «argomento sconosciuto» (feedback #565).
  if (argv.includes('--no-verify')) {
    console.error('La scorciatoia --no-verify non esiste più: i controlli e la verifica');
    console.error('indipendente girano sempre.');
    process.exit(1);
  }
  const { estraiOpzioneFeedback, parseRiferimento } = await import('./lib/pratica-locale.mjs');
  const opzFeedback = estraiOpzioneFeedback(argv);
  if (opzFeedback.errore) { console.error(`${opzFeedback.errore} — non ho toccato niente.`); process.exit(1); }
  if (opzFeedback.valore !== null) {
    const rif = parseRiferimento(opzFeedback.valore);
    if (!rif.ok) { console.error(`${rif.motivo} — non ho toccato niente.`); process.exit(1); }
  }
  const checkOnly = argv.includes('--check');
  const { solo, ignoti, errore: erroreSolo } = specChiesti(opzFeedback.resto.filter((a) => a !== '--check'), { checkOnly, esiste: (f) => existsSync(join(ROOT, f)) });
  if (erroreSolo || ignoti.length) {
    console.error(`${erroreSolo || `Argomento sconosciuto: ${ignoti.join(' ')}`} — non ho toccato niente.\n`);
    console.error(AIUTO);
    process.exit(1);
  }
  const inizio = Date.now();
  const tettoLetto = minutiDelTetto(process.env, { restantiSessioneMin: limiteQui().restantiMin });
  if (tettoLetto.perSessione) console.log(`▸ La sessione cloud si spegne fra poco: questo lancio si ferma dopo ${tettoLetto.minuti} minuti, in tempo per consegnare.`);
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
  process.on('exit', () => console.log(`\n▸ Durata delle fasi: ${corsa.durate()}.`));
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

  const puntoUguale = checkOnly ? mainUgualeAlRamo({ base, sha: shaProvato, fetchOk, remoteRefOk, git }) : '';
  if (puntoUguale) {
    console.log(`\n${testoRamoUgualeAMain(puntoUguale)}`);
    console.log(testoCheckPassato(branch, shaProvato, cartellaMossa(shaProvato)));
    return;
  }

  // L'esito della verifica si legge PRIMA dei controlli: è lui a dire se gli spec delle aree si saltano (il cancello
  // vero resta più sotto, dopo i controlli).
  const v = verdictForCurrentBranch(ROOT);
  const spec = specDaRilanciare({ checkOnly, ok: v.ok, sha: v.entry && v.entry.sha, tollerato: v.tollerato });
  let unitRossi = false;
  let androidRosso = false;

  // Sul PC dell'owner gli unit arrivati da main non girano (D-185): li prova GitHub su main. Qui solo i file del ramo.
  const lontane = unitLontane(ROOT);
  if (lontane) process.env[VAR_LONTANE] = '1';

  {
    // Gli spec si scelgono PRIMA dei controlli di logica: se non potranno partire, ci si ferma
    // adesso e non dopo gli unit test.
    if (!spec.rilancia) console.log(`\n${spec.nota}`);
    const delRamo = cambiatiPerLaScelta({ base, root: albero.dir });
    const changed = spec.rilancia && !solo ? delRamo : [];
    const android = proveAndroid({ cambiati: solo ? [] : delRamo, lontane });
    const strumentoAndroid = join(albero.dir, 'scripts', 'android.mjs');
    const provaAndroid = android.corre && existsSync(strumentoAndroid);
    // Con --solo la mappa serve per i tempi, con cui gli spec si dividono fra le macchine.
    const letta = changed.length || solo?.length ? leggiMappa({ file: process.env.FILO_MAPPA_PROVE || '', root: albero.dir }) : null;
    const { specs, soloCommenti, troppoLarghi, provati, lasciati, daMappa } = solo ? { specs: solo } : specDellaScelta({ changed, base, root: albero.dir, mappa: letta?.mappa || null });
    const rigaMappa = solo ? '▸ Solo gli unit e gli spec chiesti: gli altri spec del ramo, le prove importanti e quelle Android restano fuori.' : testoDellaMappa({ letta, daMappa });
    if (rigaMappa) console.log(`\n${rigaMappa}`);
    const motivo = spec.rilancia && !solo ? motivoDellaScelta({ changed, soloCommenti, troppoLarghi, provati, lasciati, specs: specs.length }) : '';
    if (motivo) console.log(`\n${motivo}`);
    // Sul PC dell'owner gli spec arrivati da main li prova GitHub, come gli unit (D-185, #1737 giro 1).
    const divisi = specDelPc({ lontane: lontane && !solo, specs, dir: albero.dir });
    if (divisi.nota) console.log(`\n${divisi.nota}`);
    const qui = divisi.qui;
    const { blocking, informative } = splitKnownRed(qui, readKnownRed(albero.dir));
    if (divisi.lontani.length) {
      console.log(`\n▸ Spec delle aree toccate che il ramo non cambia (${divisi.lontani.length}): sul tuo PC non li giro, li prova GitHub dopo la fusione.`);
    }
    const memoria = memoriaSpecVerdi(ROOT, shaProvato);
    const androidPronto = provaAndroid && existsSync(segnoDiPronta(join(albero.dir, 'android')));
    const tempi = new Map((letta?.mappa?.prove || []).map((p) => [p.spec, p.ms]));
    if (tetto) tetto.tempi = tempi;
    // In routine unit e spec girano insieme su più macchine di GitHub (#4475): qui si corre ciò che da lì non ha un esito.
    const inGithub = proveInGithub({
      checkOnly, repo: repoDaRemoto(git(['remote', 'get-url', 'origin']).out), branch, sha: shaProvato, blocking, informative,
      verdi: memoria ? memoria.verdi : new Set(), tempi, dir: albero.dir, cartella: tmpdir(),
      spingi: () => spedisciPerLeProve(branch, shaProvato),
    });
    if (inGithub) process.on('exit', inGithub.chiudi);
    else console.log(`\n${stimaDelLancio([blocking, informative], memoria && memoria.verdi, tetto ? tetto.minuti : 0, { android: provaAndroid, androidPronto, tempi }).testo}`);
    // Coi soli controlli, senza schermo gli unit girano lo stesso prima di fermarsi: il report ne porta l'esito (#3357).
    let senzaSchermo = '';
    if (qui.length) {
      const schermo = preparaLancioElectron('npx', []);
      if (!schermo.ok && !checkOnly) { console.error(`\n✗ ${schermo.motivo}`); process.exit(1); }
      if (!schermo.ok) senzaSchermo = schermo.motivo;
      else if (schermo.nota) console.log(`\n${schermo.nota}`);
    }
    let lontani = null;
    if (inGithub) {
      // Il nome di una fase che il server conosce: un altro gli arriverebbe «non riconosciuto» (#3248).
      corsa.fase('spec delle aree toccate');
      lontani = inGithub.attendi();
      if (memoria) memoria.segna(lontani.verdi);
      console.log(`\n${testoEsiti(lontani)}`);
    }
    // 1. Logica pura — veloce, nessuna finestra che si apre.
    // Il registro dice quali file rifare se è rossa: gli unit interi girano una volta sola (#4168).
    const registro = join(albero.base, 'unit-del-ramo.jsonl');
    const unitQui = () => {
      corsa.fase('controlli di logica');
      console.log(`\n▸ ${testoMemoria(letturaMemoria())}`);
      return run(process.execPath, [join(albero.dir, 'scripts', 'run-unit-tests.mjs'), ...flagDelRegistro(registro, process.stdout.isTTY ? 'spec' : 'tap')], 'Controlli di logica', undefined, albero.dir);
    };
    if (!(lontani && lontani.unit !== 'senza' ? lontani.unit === 'verdi' : unitQui())) {
      if (!lontane) console.log('\n▸ Controlli di logica rossi sul ramo da solo: prima di giudicarli li provo come arriverebbero su main');
      const rossi = lontani && lontani.unit === 'rossi' ? rossiDelleRighe(lontani.righeUnit, albero.dir) : leggiRossiDellaCorsa(registro, albero.dir);
      const prova = lontane ? { delRamo: true } : provaUnitSullaFusione({ root: ROOT, punta: shaProvato, corsa: rossi });
      const esito = esitoUnitDelRamo({ checkOnly, prova });
      (esito.rosso ? console.error : console.log)(`\n${esito.messaggio}`);
      if (esito.ferma) process.exit(1);
      unitRossi = esito.rosso;
    }
    if (senzaSchermo) {
      console.error(`\n✗ ${senzaSchermo}${unitRossi ? '\n  Rossi anche i controlli di logica, più sopra.' : ''}`);
      process.exit(1);
    }
    // 1b. Le prove Android, se il ramo tocca android/ (#3121). Come gli unit girano anche dopo una verifica superata, e il
    // loro rosso con --check non salta gli spec.
    if (android.nota) console.log(`\n${android.nota}`);
    if (provaAndroid) {
      corsa.fase('prove Android');
      const comando = (nome, label, env) => run(process.execPath, [strumentoAndroid, nome], label, env, albero.dir);
      const minuti = minutiPreparaAndroid(tetto);
      androidRosso = !(comando('prepara', `Android: SDK e librerie, al più ${minuti} minuti`, { ...process.env, FILO_ANDROID_MINUTI: String(minuti) }) && comando('test', 'Prove Android'));
      if (androidRosso) console.error(`\n✗ Prove Android rosse: ${checkOnly ? 'corro lo stesso gli spec delle aree toccate, l\'esito finale resta rosso.' : 'non pubblico. Sistema e rilancia.'}`);
      if (androidRosso && !checkOnly) process.exit(1);
    }
    // 2. Spec mirati alle aree toccate. La suite completa gira SOLO in GitHub
    //    Actions, a ogni fusione su main: qui serve il segnale rapido.
    const rossiInGithub = (noti) => new Set((lontani ? lontani.rosse : []).filter((p) => p.specs && !!p.noti === noti).flatMap((p) => p.specs));
    const giaVerdi = new Set(lontani ? lontani.verdi : []);
    const fermano = blocking.filter((s) => !giaVerdi.has(s));
    const nonFermano = informative.filter((s) => !giaVerdi.has(s) && !rossiInGithub(true).has(s));
    if (fermano.length || rossiInGithub(false).size) {
      if (rossiInGithub(false).size || !runSpecsALotti(fermano, `Spec delle aree toccate (${fermano.length})`, albero, memoria, corsa.fase, tetto)) {
        console.error('\n✗ Spec rossi: non pubblico. Sistema e rilancia.');
        if (tetto && tetto.rimasti.length) console.error(`  Al tetto del lancio (${tetto.minuti} minuti) restavano ancora ${tetto.rimasti.length} spec da correre.`);
        if (unitRossi) console.error('  Rossi anche i controlli di logica, più sopra.');
        if (androidRosso) console.error('  Rosse anche le prove Android, più sopra.');
        process.exit(1);
      }
    }
    if (nonFermano.length) {
      // Rossi noti su questa macchina (tests/rossi-noti.json): si vedono, non
      // fermano. Se uno diventa verde, è ora di toglierlo dall'elenco.
      const ok = runSpecsALotti(nonFermano, `Spec fra i rossi noti (${nonFermano.length},non bloccano; feedback #563)`, albero, memoria, corsa.fase, tetto);
      if (!tetto || !tetto.rimasti.length) {
        console.log(ok
          ? '\n(i rossi noti toccati sono verdi qui: valuta se toglierli da tests/rossi-noti.json)'
          : '\n(rossi noti anche su main su questa macchina: non fermano la pubblicazione)');
      }
    }
    // Fermarsi da sé fra due lotti batte la morte al tetto del comando: il rilancio riparte dai verdi (#2777).
    if (tetto && tetto.rimasti.length) {
      const verdi = memoria ? leggiSpecVerdi(memoria.file, memoria.chiave) : new Set();
      const fine = uscitaAlTetto({ minuti: tetto.minuti, rimasti: tetto.rimasti, verdi: verdi.size, perSessione: !!tettoLetto.perSessione, rigaVerdi: memoria ? rigaDeiVerdi(memoria.chiave, verdi) : '', androidRosso, unitRossi });
      (fine.codice === USCITA_A_META ? console.log : console.error)(`\n${fine.testo}`);
      process.exit(fine.codice);
    }
    // 2b. Le prove importanti (#2501), su ogni ramo: decidono la pubblicazione, col loro tetto di durata.
    const importanti = join(albero.dir, 'scripts', 'test-importanti.mjs');
    const conLeProve = !solo && existsSync(importanti) && existsSync(join(albero.dir, 'tests', 'importanti.spec.mjs'));
    if (conLeProve) corsa.fase('prove importanti');
    if (conLeProve && !run(process.execPath, [importanti], 'Prove importanti', undefined, albero.dir)) {
      console.error('\n✗ Prove importanti rosse, o sopra il tetto di durata: non pubblico. Sistema e rilancia.');
      if (unitRossi) console.error('  Rossi anche i controlli di logica, più sopra.');
      if (androidRosso) console.error('  Rosse anche le prove Android, più sopra.');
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
      console.error(`\n${testoRifiutoVerifica({ entry: v.entry, head: git(['rev-parse', 'HEAD']).out, reason: v.reason, root: ROOT, server: serverDelRamo(v.branch) })}`);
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

  if (unitRossi) console.error('\n✗ Controlli di logica rossi, più sopra: sistema e rilancia.');
  if (androidRosso) console.error('\n✗ Prove Android rosse, più sopra: sistema e rilancia.');
  if (unitRossi || androidRosso) process.exit(1);
  const mossa = cartellaMossa(shaProvato);
  if (checkOnly) {
    console.log(testoCheckPassato(branch, shaProvato, mossa, solo));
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
  const ancora = verdictForCurrentBranch(ROOT);
  if (!ancora.ok) {
    console.error(`\n✗ La verifica non regge più: ${ancora.reason}`);
    console.error('  Non chiedo la fusione.');
    process.exit(1);
  }

  // 5. La fusione la CHIEDE, non la fa: su main scrive solo il server, con
  //    un'identità che qui non esiste.
  const giro = await chiediLaFusione({ branch, cur, pratica, serverAtteso: (ancora.server && ancora.server.sha) || '' });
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
  // Prima della frase, che senza credenziali chiude il processo: le domande non restano mute nemmeno lì.
  dopoIlFinish({ code, reply, ramo: branch, rif: pratica ? pratica.id : '', root: ROOT, leggi: readState, scrivi: writeState });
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
