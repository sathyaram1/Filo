// Dispatch, il giro: preflight, run() che prende la busta del server, posizionamento sul ramo ed emit.
// La riga di comando resta in scripts/dispatch.mjs: qui solo funzioni, nessun effetto all'import.
// Il contratto di dispatch sta nell'intestazione di scripts/dispatch.mjs, che riesporta ogni nome di qui.

import { resolve } from 'node:path';
import { allineaAMain, clearExpectation, currentBranch, headSha, lastCheckpoint, lavoroVivo, newWorkBranch, prepareBranch, ramoLegatoDaRiprendere, tentativiPrecedenti, testoLavoroVivo, USCITA_LAVORO_VIVO, withCheckpoint, writeExpectation } from './branch-integrity.mjs';
import { clearRole, isRoutineInstance, writeRole } from './routine-role.mjs';
import { baseDopoIlDaCapo } from './tentativi.mjs';
import { proveAltruiDelRamo, proveRiparateNelGiro, riferimentoPrincipale, testoProveAltrui, testoRiparatePerChiVerifica } from './prove-tolte.mjs';
import { contestazioniNelGiro, testoContestatePerChiVerifica } from './dichiarazioni-del-giro.mjs';
import { numeroFeedback } from './su-main.mjs';
import { preparaIntestazione } from './worker-nel-clone.mjs';
import { AMBITI_CON_LETTURA, riallineamentoInvariato, unaRiga, verifierScope } from './verifier-scope.mjs';
import { rigaPerGuasto } from './riga-del-guasto.mjs';
import { annotaTetto, leggiBigliettoAMano, leggiMarcatoreBiglietto, looksLikeTicket, readTicket as readRoutineTicket } from './routine-ticket.mjs';
import { TOOLS_ROOT } from './tools-pin.mjs';
import { strumentiIndietro } from './strumenti-vecchi.mjs';
import { conservaConsegna, fileRuolo, immaginiSenzaByte, rimandoAlRuolo, scaricaPayload, scriviRuolo, STAMPA_MAX, STAMPA_TETTO } from './consegna-file.mjs';
import { dentroLaBusta } from './busta.mjs';
import { dentroIlRepo } from './dentro-il-repo.mjs';
import { cartellaCloneServer } from './git-server.mjs';
import { reteDalCanale, serverPerIlRuolo, testoServerPronto } from './server-pronto.mjs';
import { ramoCorrente, richiestaDalPayload, scriviRichiesta } from './lettura-diff.mjs';
import { preparaLettura, testoLetturaPronta } from '../lettura-diff.mjs';
import { passoDaPreparare, preparaDisegno, testoDisegnoPronto } from './dispatch-disegno.mjs';
import { fetchRoutineConfig, MAIN_BRANCH, resolveRoutinesEnabled, ROOT } from './dispatch-config.mjs';
import { clearState, defaultState, mainAllaPresa, puntaDellaCartella, readState, segnaRamoVuoto, writeState } from './dispatch-stato.mjs';
import { buildPayload, conBusta, conCommitProvato, conFusoRiaperto, conRossoDaCorsa, esaminaShaVerificato, HALT_RAMO_PERSO, perimetroNote, puntaSuBaseVecchia, readRoleInstructions, riallineamentoMancante, serialAwarenessNote, suMainDi, testoDelCompito, testoLavoroServer } from './dispatch-payload.mjs';
import { diffForBranch, tryGit } from './dispatch-git.mjs';
import { deliverToChannel, esitoDellaPresa, fermataRamoSparito, haltDelRamoSparito } from './dispatch-record.mjs';

// ─── Prontezza (--preflight) ─────────────────────────────────────────────────

/**
 * Prontezza del giro, da eseguire PRIMA del setup dell'ambiente (npm install,
 * binario Electron ~102MB, scrot): se il giro non è in grado di lavorare, va
 * scoperto prima di aver pagato il setup.
 *
 * Non è un dispatch a vuoto: NON claima, NON emette un bucket, NON consegna
 * lavoro. Guarda solo se lo stato è leggibile — cioè le due cose che rendono
 * cieco il giro: la coda dei feedback irraggiungibile e la chiave privata
 * assente o rotta (l'ondata #310+).
 *
 * **Non è mai più severo di `run()`**, o fermerebbe giri che avrebbero
 * lavorato: si ferma solo sui guasti DICHIARATI (`faultKind`), quelli su cui
 * anche `run()` si ferma. Un guasto generico dopo i retry là ripiega
 * sull'audit, quindi qui è prontezza OK.
 *
 * PRIMA DI TUTTO guarda l'interruttore master: è il posto giusto per scoprire
 * che le routine sono spente, perché è l'unico che viene prima del setup. Un
 * giorno spento costa così quattro letture di un documento, non quattro
 * installazioni complete.
 *
 * @param {any} [_unused] posto del vecchio builder dello snapshot (mai più letto qui)
 * @param {() => Promise<object>} [readConfig] iniettabile per i test
 * @returns {Promise<{ok:true}|{ok:false, kind:string, message:string}>}
 */
export async function preflight(_unused = null, readConfig = fetchRoutineConfig) {
  try {
    const cfg = await readConfig();
    if (!resolveRoutinesEnabled({ envRaw: process.env.FILO_ROUTINES_ENABLED, remote: cfg.enabled })) {
      return { ok: false, kind: 'off', message: 'le routine autonome sono spente dalla tab Automazioni' };
    }
  } catch (e) {
    if (e?.faultKind) return { ok: false, kind: e.faultKind, message: e.message };
    return { ok: false, kind: 'transient', message: `interruttore delle routine illeggibile: ${e?.message || e}` };
  }
  // Qui finisce ciò che questa macchina può ancora sapere da sola. "C'è
  // lavoro?" richiede di leggere la coda, e leggere la coda richiede la chiave
  // che apre tutti i feedback — che da qui è uscita. Quella domanda la fa
  // l'orchestratore al server (`routine-channel.mjs probe`), che è anche il
  // solo che ha la parola d'ordine per chiederlo.
  return { ok: true };
}

/**
 * L'esito della prontezza tradotto nel codice d'uscita che l'orchestratore
 * legge. È il CONTRATTO documentato in routines/roles/orchestrator.md, e sta
 * qui — pura, testata —
 * perché è la parte che si può sbagliare senza accorgersene: il ramo
 * `--preflight` è morto per mesi restituendo 1, che non è né "prosegui" né
 * "fermati", e nessuno se n'era accorto (feedback #452).
 *
 *   0 → pronto, prosegui col setup
 *   2 → routine spente dall'owner: chiudi la sessione, NON è un guasto
 *   3 → guasto: chiudi la sessione, ci riprova l'orchestratore dopo
 */
export function preflightExitCode(result) {
  if (result && result.ok) return 0;
  return result && result.kind === 'off' ? 2 : 3;
}

/**
 * Cosa stampa la prontezza che ferma l'accensione: il motivo, e il comando che ne manda il rapporto. Le istruzioni del
 * ruolo escono solo a prontezza riuscita, quindi quel comando chi si ferma qui può averlo solo da qui (#1170.1).
 * Nel motivo non resta niente che la shell legga fra virgolette. PURA.
 */
export function testoPreflightFermo({ kind, message }, root = ROOT) {
  const spento = kind === 'off';
  const motivo = `${spento ? 'spente' : `guasto ${kind}`}: ${message}`.replace(/\\/g, '/').replace(/["$`!\s]+/g, ' ').trim();
  const canale = `${String(root).replace(/\\/g, '/')}/scripts/routine-channel.mjs`;
  return `[dispatch] ${spento ? 'SPENTO' : `GUASTO (${kind})`}: ${message}\n`
    + 'Prima di chiudere manda il rapporto di questa accensione, con la parola d\'ordine del prompt; poi chiudi comunque sia andata, senza domanda di fine sessione:\n'
    + `node "${canale}" chiusura "<parola-d-ordine>" "${motivo}"`;
}

// ─── run() — il comando di default ────────────────────────────────────────────

/**
 * Testo per il worker quando la guardia d'identità RIFIUTA di scrivere un
 * verdetto (albero sbagliato, HEAD staccato, branch diverso da quello
 * assegnato). Il rifiuto è la cosa giusta — il verdetto non sarebbe attendibile
 * — ma va spiegato: senza, il worker vede solo un comando morto e non sa se
 * ritentare, se ha perso il lavoro, o cosa dire all'orchestratore.
 *
 * Esisteva solo come chiamata: i tre `--record-*` morivano con
 * `rejectionText is not defined` ed exit 1 invece del 3 previsto, quindi il
 * guasto si travestiva da errore d'uso. Stessa classe del `--preflight` mai
 * implementato, tre righe più sotto.
 */
// Il rebase del ramo assegnato non è una deriva: un invito solo, finirlo e rilanciare, mai «fermati».
export function rebaseRejectionText(message) {
  return [
    `[dispatch] NON REGISTRATO: ${message}`,
    'Sei sul ramo giusto, a metà del rebase: finiscilo (risolvi i file in conflitto, `git add`,',
    '`git rebase --continue`), controlla che la cartella sia tornata sul ramo, poi rilancia lo stesso comando.',
  ].join('\n');
}

/** Il lavoro committato in un altro worktree (#772.1) si porta qui e si rilancia: non è un guasto. PURA. */
export function lavoroAltroveText(message) {
  return [
    `[dispatch] NON REGISTRATO: ${message}.`,
    'Non è un guasto: fai come dice il motivo, poi rilancia lo stesso comando.',
  ].join('\n');
}

export function rejectionText(message) {
  return [
    `[dispatch] GUASTO (identità): ${message}`,
    'Il verdetto NON è stato scritto: la directory non corrisponde al branch assegnato,',
    "quindi ciò che avresti giudicato non è ciò che verrebbe fuso. Non riscrivere lo stato",
    "a mano e non forzare il branch: riporta `guasto identita` all'orchestratore e fermati.",
  ].join('\n');
}

/**
 * Il rifiuto arriva dal SERVER, non dalla guardia sull'identità della directory.
 * Sono due cose diverse e vanno dette diverse: chi legge "la directory non
 * corrisponde al branch" quando il problema è il ruolo o la macchina a stati
 * insegue per mezz'ora il problema sbagliato.
 */
export function channelRejectionText(message) {
  return [
    `[dispatch] RIFIUTATO dal server: ${message}`,
    'La decisione NON è stata registrata da nessuna parte, e non va aggirata',
    'depositandola sulla coda su git: il server ha guardato ruolo, ramo e stato',
    "vero e ha detto no. Leggi il motivo, correggi se puoi, altrimenti fermati.",
  ].join('\n');
}

/**
 * Il server non risponde: rete giù o 5xx, DOPO i ritentativi automatici del
 * canale. Prima questo caso usciva incorniciato da channelRejectionText — "il
 * server ha guardato e ha detto no" sopra un server che non aveva risposto
 * affatto — e con exit 4, mentre il contratto dei worker documenta da sempre
 * exit 3 per il canale non raggiungibile. Testo e codice ora dicono la stessa
 * cosa del contratto. PURA (testata in tests/unit/dispatch.test.mjs).
 */
export function serverDownText(message) {
  return [
    `[dispatch] CANALE NON RAGGIUNGIBILE: ${message}`,
    'La decisione NON è stata registrata da nessuna parte. Lo script ha già',
    'ritentato da solo prima di arrendersi: non ritentare a mano in loop, fermati.',
    'Il lavoro riprende quando il canale torna.',
  ].join('\n');
}

/**
 * Il biglietto non si trova: né nel promemoria né passato con `--ticket`. Terza
 * voce accanto a rejectionText e channelRejectionText, perché è un terzo caso:
 * non un rifiuto del server, non un server giù — il server non è stato proprio
 * chiamato. Il 25 agosto questo caso usciva travestito da "il server non
 * risponde" E da "RIFIUTATO dal server" nella stessa schermata, due diagnosi
 * false in una: il worker ha inseguito un guasto di rete inesistente e un'ora
 * di verifica è andata persa. PURA (testata in tests/unit/dispatch.test.mjs).
 */
export function ticketMissingText(message) {
  return [
    `[dispatch] NESSUN BIGLIETTO: ${message}`,
    'Il server NON è stato chiamato: senza biglietto la consegna non si può nemmeno',
    'chiedere. Il promemoria (.claude/routine-ticket.json) non c\'è: se hai ancora il',
    'codice del biglietto (è nelle istruzioni con cui sei partito), ripeti questo',
    'comando aggiungendo `--ticket <codice>`. Se non ce l\'hai, rilascia e fermati.',
  ].join('\n');
}

// La forma di un biglietto la decide una regola sola, condivisa col canale: un flag finito al
// posto del codice non deve poter sovrascrivere il promemoria.
export { looksLikeTicket };

/**
 * Toglie il biglietto passato a mano da una lista di argomenti, con la regola del canale
 * (leggiBigliettoAMano). PURA.
 * @returns {{ args: string[], ticket: string, error: boolean, errore?: string }} `error` = biglietto a mano
 *   mancante, storto o doppio (il chiamante esce con un errore d'uso).
 */
export function stripTicketArg(list) {
  const r = leggiBigliettoAMano(list);
  if (r.errore) return { args: Array.isArray(list) ? [...list] : [], ticket: '', error: true, errore: r.errore };
  return { args: r.args, ticket: r.ticket, error: false };
}

/**
 * La schermata di `--help`. Esiste perché un worker l'ha chiesta davvero — e la
 * versione di allora, che non la conosceva, ha risposto trattandolo da giro
 * nuovo senza biglietto e cancellandogli il promemoria. Chi chiede aiuto deve
 * ricevere aiuto, senza effetti collaterali. PURA.
 */
/** «Sembra un'opzione?» — stessa regola di scripts/lib/argomenti.mjs. PURA. */
export const SEMBRA_OPZIONE = (a) => {
  const s = String(a ?? '');
  return s.length > 1 && ['-', '‐', '‑', '‒', '–', '—', '−'].includes(s[0]) && !/^[0-9]/.test(s.slice(1));
};

/** Un'opzione rimasta al posto dell'identificativo: lo stato locale finiva sotto il suo nome (#879). PURA. */
export function idCheSembraOpzione(id, ammesse) {
  return `Argomento non capito al posto dell'identificativo: ${id} — non ho registrato niente. Qui le opzioni sono ${ammesse}, in qualunque posizione; poi vengono l'identificativo e il resto.`;
}

export function usageText() {
  return [
    'Uso: node scripts/dispatch.mjs <comando>',
    '',
    '  --ticket <biglietto>   avvia il giro: ritira il lavoro dal server, scrive il',
    '                         promemoria del biglietto e avvia il battito',
    '  (nessun argomento)     giro locale, senza server (sceglie il bucket qui)',
    '  --preflight            prontezza del giro, PRIMA del setup (orchestratore)',
    '  --rimetti-lockfile     dopo il setup, prima del rebase (orchestratore): package-lock.json',
    '                         torna com\'è nel commit se l\'install l\'ha riscritto',
    '  --linea-principale     dopo ogni worker, prima del biglietto (orchestratore): la cartella',
    '                         torna su main, perché il prossimo worker parta con i suoi agenti',
    '  --record-verifier <id> "<critica>" [--domanda <file.json>] [--ticket <b>]   una riga per rilievo,',
    '                         con livello e sede davanti ([2i] …, [1i] …; [e] … senza livello = esterno; [1i?] = chiede una decisione,',
    '                         [2i?!] = una scelta difficile da disfare; ognuna porta la sua domanda: --domanda con',
    '                         una, o un elenco nell\'ordine dei rilievi col «?»);',
    '                         le quadre col livello dentro sono SEMPRE un rilievo: nel',
    '                         riassunto il livello si cita a parole («il livello 2»);',
    '                         l\'esito lo calcola il server e lo stampa qui: LEGGILO',
    '  --risposta-critica [<id>] [--ticket <b>]   ristampa la risposta del server all\'ultima critica',
    '                         registrata su questo ramo (sola lettura: niente server, niente stato)',
    '  --record-lettura  <id> [--ticket <b>]   la verifica d\'ambito «lettura»: manda il verdetto che la',
    '                         lettura del diff ha scritto (--verdetto), e il server riprende il lavoro',
    '  --record-pulizia  <id> [--ticket <b>]   dopo una critica che manda a correggere e mette rilievi',
    '                         da parte: registra il commit che toglie SOLO le loro prove del giro, dopo aver',
    '                         rilanciato quelle a cui ha tolto un caso o un aiuto (un caso rosso resta rosso);',
    '                         più tardi, per una prova dimenticata, il commit è l\'ultimo e da solo',
    '  --record-fixed    <id> "<report>" [--frase "…"] [--domanda <file.json>] [--prova <cartella>] [--consegna <file.json>] [--ticket <b>]',
    '                         il report non è facoltativo: da qui esce un esito, e l’owner legge questo',
    '  --record-secaudit <id> <pass|fail> --nota <file.md> [--motivi <file.json>] [--ticket <b>]',
    '                         su fail --motivi è dovuto: i motivi in forma chiusa (ruolo secaudit);',
    '                         la nota dice cosa hai controllato e cosa hai trovato;',
    '                         su pass è obbligatoria (senza, il verdetto non parte)',
    '',
    '  --domanda <file.json>  una scelta dell\'elenco chiuso di SPEC-DOMANDE § 3.1 trovata lavorando: NON',
    '                         deciderla, chiedila; ogni altra la decidi tu (titolo fino a 10 parole,',
    '                         contesto, problema, almeno due opzioni con pro e contro, consiglio,',
    '                         passi se l\'owner deve fare qualcosa di persona, notePerAgenti). Una domanda che blocca FERMA il lavoro: aspetta',
    '                         l\'owner, e riprende da lì quando ha risposto. Un difetto non è una domanda',
    '  --riverifica           un rilievo resta da correggere: il lavoro torna in verifica anche se la sua',
    '                         classe (visibile o nascosto) lo manderebbe al controllo di sicurezza',
    '  --ferma                accettato per chi lo scrive ancora: non serve, è la domanda',
    '                         che ferma il lavoro; da solo non consegna niente',
    '  --clear-state     <id> rimuove la copia locale dello stato',
    '  --help                 questa schermata',
    '',
    'Nei --record-* le opzioni (--frase, --domanda, --nota, --ferma, --ticket) valgono in ogni',
    'posizione, anche come `--opzione=valore`, come nel canale; quello che resta, in ordine, è',
    'comando, identificativo e testo.',
    'Il biglietto si rilegge da solo dal promemoria (.claude/routine-ticket.json): `--ticket`',
    '(o `--biglietto`) serve solo se il promemoria è perso.',
    '',
    'Exit: 0 ok · 1 uso sbagliato (niente è stato toccato) · 2 niente da fare',
    '      3 guasto · 4 rifiutato dal server (leggere il motivo, non aggirare)',
    '      5 lavoro vivo nella cartella (--ticket, --linea-principale): un altro worker lavora ancora qui,',
    '        e niente è stato toccato; il messaggio dice chi (biglietto, processi, ultimo commit)',
  ].join('\n');
}

/**
 * Emette un GUASTO: nessun lavoro consegnato, e il worker lo dice
 * all'orchestratore con la terza parola del vocabolario (`guasto`), che ferma
 * il giro senza travestirlo da giornata tranquilla.
 */
// `vivo`: un altro lavora nella cartella, e i suoi marcatori (ruolo compreso) non si toccano (#1480).
export function emitHalt(kind, message, { vivo = false } = {}) {
  const vecchi = kind === 'strumenti_vecchi';
  const perso = kind === HALT_RAMO_PERSO;
  process.stderr.write(`[dispatch] ${vivo ? 'LAVORO VIVO' : vecchi ? 'STRUMENTI VECCHI, non è un guasto' : perso ? 'RAMO PERSO, il lavoro aspetta l\'owner: non è un guasto' : `GUASTO (${kind})`}: ${message}\n`);
  emit({ role: 'halt', kind, message, ...(vivo ? { lavoroVivo: true } : {}) }, {});
  return { exit: vivo ? USCITA_LAVORO_VIVO : vecchi || perso ? 2 : 3 };
}

/** Il motivo di un errore imprevisto, da ricopiare dentro `--guasto "…"`: una riga, senza virgolette né `$`. PURA. */
export function motivoFatale(e) {
  const testo = rigaPerGuasto((e && e.message) || e || 'errore senza messaggio', 300);
  return `errore imprevisto di dispatch: ${testo}`;
}

/** Il testo del guasto quando nemmeno quello di halt si compone (il pezzo condiviso che manca può mancare anche lì). PURA. */
export function istruzioniGuastoDiRiserva(motivo, canale = resolve(TOOLS_ROOT, 'scripts', 'routine-channel.mjs')) {
  const c = String(canale).split('\\').join('/');
  return [
    '# Ruolo: halt, guasto: non si può lavorare',
    '',
    'Dispatch si è fermato per un errore che non aveva previsto (`message` nel payload) e non è riuscito a comporre il testo del guasto. Non c\'è niente da eseguire. Registra due cose, in quest\'ordine, col biglietto con cui sei partito:',
    '',
    `- la domanda di fine sessione dell'owner: \`node "${c}" domanda --biglietto <biglietto>\` la stampa insieme al comando per rispondere, col testo da stdin fra due righe \`FINE\`; se non arriva (exit diverso da 0), vai avanti;`,
    `- il guasto, nel rilascio: \`node "${c}" release <biglietto> --role halt --guasto "${motivo}"\`.`,
    '',
    'Poi termina la sessione senza ritentare: con una causa fissa i tentativi morirebbero in fila.',
  ].join('\n');
}

/** Un errore imprevisto esce come il guasto dichiarato, con domanda di fine sessione e rilascio (#1205.1). */
export function emitFatale(e) {
  process.stderr.write(`[dispatch] errore fatale: ${(e && e.message) || e}\n`);
  const motivo = motivoFatale(e);
  try { return emitHalt('transient', motivo); } catch (e2) {
    process.stderr.write(`[dispatch] nemmeno il testo del guasto si compone (${(e2 && e2.message) || e2}): stampo quello di riserva\n`);
  }
  try { clearRole(ROOT); } catch (_) { /* il marcatore resta: conta di più che il guasto arrivi */ }
  const out = { role: 'halt', payload: { kind: 'transient', message: motivo }, claim: null, instructions: istruzioniGuastoDiRiserva(motivo) };
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  return { exit: 3 };
}

export async function run() {
  // Niente controllo dell'interruttore master qui: lo guarda il preflight
  // (prima del setup) e lo applica il SERVER, che da spento non emette
  // biglietti nuovi. Un biglietto già in mano si porta a termine: il feedback
  // in corso finisce e viene consegnato, mai troncato
  // — e un worker con un lavoro valido non deve morire perché il
  // documento di config è momentaneamente illeggibile.

  // ── Il lavoro lo sceglie il SERVER, col biglietto ──────────────────────────
  //
  // Il biglietto è legato a un feedback preciso, e ogni consegna fatta con
  // quel biglietto parla di QUEL feedback. Se qui si scegliesse per conto
  // proprio, si lavorerebbe una cosa e si consegnerebbe un'altra — e il
  // controllo del server, che è tutto il punto, direbbe sempre sì sul
  // feedback sbagliato.
  //
  // Senza biglietto non si sceglie niente: scegliere da qui vorrebbe dire
  // leggere la coda, e leggere la coda vuole la chiave che apre TUTTI i
  // feedback — chiave che non vive più su queste macchine
  // (docs/ROUTINE-AUTH-SPEC.md). Ci si ferma con un guasto DICHIARATO, non si
  // ripiega su un altro lavoro: travestire un giro cieco da lavoro è già
  // costato un'ondata di lavoro fantasma.
  const ticket = readRoutineTicket(ROOT);
  if (!ticket) {
    return emitHalt('transient',
      'nessun biglietto: il lavoro lo sceglie il server, e senza biglietto questo giro non può sapere cosa fare');
  }

  let w;
  try {
    const ch = await import('../routine-channel.mjs');
    w = await ch.work(ticket);
  } catch (e) {
    return emitHalt('transient', `canale non utilizzabile: ${e?.message || e}`);
  }
  if (!w.ok) {
    // In dubbio ci si ferma: un biglietto che non apre il proprio lavoro non
    // è una giornata tranquilla, è un giro che non deve partire.
    return emitHalt('transient', `il canale non consegna il lavoro (${w.reason})`);
  }
  // La busta va guardata PRIMA di consegnarla. Un ruolo che qui non esiste
  // arriverebbe al lavoratore senza istruzioni e senza contenuto; un ruolo
  // dell'iter senza il suo ramo farebbe lavorare sull'albero sbagliato. In
  // entrambi i casi ci si ferma: consegnare mezza busta è peggio che non
  // consegnarne nessuna, perché sembra un giro riuscito.
  const bad = checkEnvelope(w);
  if (bad) {
    // Un ruolo sconosciuto a strumenti indietro rispetto a main è della sessione, non del lavoro: una sessione
    // fresca lo sa fare. Con gli strumenti di main il server chiede un ruolo che main non ha, e resta un guasto (#1796):
    // il testo non deve contenere quello di `bad`, che il server legge come sessione vecchia e non ferma.
    if (!RUOLI_LAVORABILI.includes(String(w.role || ''))) {
      const v = strumentiIndietro(ROOT);
      if (v.indietro) return emitHalt('strumenti_vecchi', `${bad}: ${v.motivo}. Il lavoro torna in coda per una sessione con gli strumenti aggiornati`);
      if (v.verificato) return emitHalt('transient', `il server ha assegnato un ruolo che nemmeno ${MAIN_BRANCH} conosce ("${String(w.role || '') || 'nessuno'}"): gli strumenti di questa sessione sono quelli di ${MAIN_BRANCH}`);
      process.stderr.write(`[dispatch] strumenti non confrontati con ${MAIN_BRANCH} (${v.motivo}): il server tratterà il rilascio da sessione vecchia\n`);
    }
    return emitHalt('transient', bad);
  }

  const bucket = {
    role: w.role,
    id: w.id || undefined,
    num: w.num || '',
    branch: w.branch || '',
    ramoLegato: w.role === 'new-work' && w.payload && typeof w.payload.ramoLegato === 'string' ? w.payload.ramoLegato : '',
    daCapoMs: w.role === 'new-work' && w.payload && w.payload.daCapo ? Number(w.payload.daCapo.atMs) || 0 : 0,
  };
  if (bucket.id) {
    // Lo stato locale resta il ripiego quando il server non risponde: si
    // allinea a ciò che il server ha appena detto, così le due copie non
    // divergono in silenzio.
    const prev = readState(bucket.id) || defaultState(bucket.id, bucket.branch);
    bucket.state = { ...prev, id: bucket.id, branch: bucket.branch || prev.branch || '' };
    // La critica che accompagna la busta NON si passa a nessuno: i rilievi li
    // corregge chi li ha scritti, e al riallineamento direbbe il contrario.
  }
  // La busta si passa COM'È: incartarla in un altro oggetto ha già fatto
  // arrivare al lavoratore un pacchetto vuoto, con il giro che usciva
  // dicendo che era tutto a posto.
  return finalizeBucket(bucket, w);
}

// Fra un worker e l'altro la cartella torna sulla linea principale: la sessione legge agenti (e il loro sforzo),
// impostazioni e copioni dei ganci dalla cartella, e quello che un worker ci ha lasciato (un ramo, un file in .claude)
// non deve arrivare al prossimo. Scarta le modifiche non salvate (il lavoro di un worker morto si butta): solo nelle routine.
export function tornaAllaLineaPrincipale() {
  if (!isRoutineInstance(ROOT)) {
    return { ok: false, uso: true, message: 'solo nelle routine (FILO_ROUTINE=1, il biglietto del giro nella cartella o gli strumenti del preflight): scarta le modifiche non salvate della cartella' };
  }
  const vivo = lavoroVivo(ROOT);
  if (vivo.vivo) return { ok: false, vivo: true, message: testoLavoroVivo(vivo, `riportato la cartella su ${MAIN_BRANCH}`) };
  clearExpectation(ROOT);
  tryGit(['fetch', 'origin', MAIN_BRANCH]);
  const rif = tryGit(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${MAIN_BRANCH}`]).ok ? `origin/${MAIN_BRANCH}` : MAIN_BRANCH;
  const co = tryGit(['checkout', '-f', '-B', MAIN_BRANCH, rif]);
  if (!co.ok || currentBranch(ROOT) !== MAIN_BRANCH) {
    return { ok: false, message: `la cartella non torna su ${MAIN_BRANCH}: ${co.out.slice(0, 200)}` };
  }
  // I file nuovi in .claude (impostazioni, agenti, skill, ganci) li legge la sessione; i marcatori ignorati restano (#1182).
  const pulita = tryGit(['clean', '-fdq', '--', '.claude']);
  if (!pulita.ok) return { ok: false, message: `.claude non torna com'è su ${MAIN_BRANCH}: ${pulita.out.slice(0, 200)}` };
  return { ok: true, head: headSha(ROOT) };
}

/** La frase di una ripartenza persa (#2516), per chi lavora e per la conversazione del feedback. PURA. */
export function testoRipartenzaPersa({ ramo = '', invece = '' } = {}) {
  return `Il ramo ${ramo} a cui il lavoro era legato prima della fermata non c'è più su origin: si riparte da ${invece || MAIN_BRANCH}. `
    + 'Quello che il piano o la ripresa danno per fatto su quel ramo va controllato nel codice e, se manca, rifatto.';
}

/**
 * A + D: posiziona la directory sul branch del bucket e registra nello stato
 * l'identità attesa del contenuto. FAIL CLOSED: se non riesce, il lavoro NON
 * viene consegnato.
 *
 * @returns {{ok:true, branch:string}|{ok:false, kind:string, message:string}}
 */
function positionOnBranch(bucket) {
  const isNew = bucket.role === 'new-work';
  const prev = readState(bucket.id);
  // Il ramo lo dice il BIGLIETTO: lo stato locale è un residuo di questa
  // macchina e può descrivere un tentativo precedente. Con la precedenza
  // invertita, uno stato vecchio posizionava il lavoratore sul ramo di un
  // giro passato ignorando quello assegnato dal server (#507, seconda porta).
  // Un lavoro nuovo ripartito sullo stesso biglietto riceve il ramo a cui il server l'ha già legato, e resta lì:
  // con un nome nuovo la consegna verrebbe rifiutata (#1632). Senza ramo nella busta, nome nuovo per tentativo (#378).
  const dalBiglietto = isNew && !!bucket.branch;
  const branch = isNew ? (bucket.branch || newWorkBranch(bucket.id)) : (bucket.branch || prev?.branch || '');
  if (!branch) return { ok: false, kind: 'permanent', message: `nessun branch assegnato per ${bucket.id}` };
  // Il resto l'ha guardato il giro prima di scrivere i marcatori; qui resta un battito acceso nel frattempo da un altro.
  const vivo = lavoroVivo(ROOT, { mio: readRoutineTicket(ROOT), cosa: ['battito'] });
  if (vivo.vivo) return { ok: false, kind: 'transient', vivo: true, message: testoLavoroVivo(vivo, `posizionato la cartella su ${branch}`) };

  // Un punto fermo registrato per un ALTRO ramo non deve guidare il ripristino
  // di questo: lo sha esiste nel repo, quindi prepareBranch lo prenderebbe per
  // buono e riporterebbe il ramo al contenuto di un tentativo diverso.
  const checkpoint = (prev?.branch === branch) ? lastCheckpoint(prev) : null;

  // Un lavoro nuovo nasce dalla punta del tentativo precedente rimasto su origin, se c'è, se no dalla linea principale:
  // così non si rifà, e il ramo superato diventa antenato del nuovo e se ne va con lui alla fusione (#2152).
  // Le basi feature/N del Modello B restano abolite.
  // Rifatto da capo dal manutentore (#2712): i tentativi nati prima restano su origin, ma non fanno da base.
  const daCapoMs = isNew ? Number(bucket.daCapoMs) || 0 : 0;
  if (daCapoMs) process.stderr.write(`[dispatch] ${bucket.id}: rifatto da capo dal manutentore, i tentativi nati prima di ${new Date(daCapoMs).toISOString()} non fanno da base\n`);
  const precedenti = isNew ? tentativiPrecedenti({ root: ROOT, id: bucket.id, num: bucket.num, mainBranch: MAIN_BRANCH, escludi: branch, daCapoMs }) : { ok: true, scelto: null, altri: [] };
  if (!precedenti.ok) return { ok: false, kind: 'transient', message: `non riesco a chiedere a origin i tentativi precedenti di ${bucket.id}, e senza si rifarebbe da main il lavoro già spinto: ${precedenti.errore}` };
  // Il ramo legato al feedback prima della fermata (#2516): base se nessun tentativo lo supera, e se manca si dice.
  const legato = isNew && !dalBiglietto && (!daCapoMs || baseDopoIlDaCapo(bucket.ramoLegato, daCapoMs))
    ? ramoLegatoDaRiprendere({ root: ROOT, legato: bucket.ramoLegato, mainBranch: MAIN_BRANCH, escludi: branch })
    : { ok: true, stato: 'nessuno', ramo: '' };
  if (!legato.ok) return { ok: false, kind: 'transient', message: `non riesco a chiedere a origin il ramo ${bucket.ramoLegato} a cui era legato ${bucket.id}, e senza si rifarebbe da main il lavoro già spinto: ${legato.errore}` };
  const sorgente = precedenti.scelto || (legato.stato === 'presente' ? { ramo: legato.ramo, propri: legato.propri } : null);
  if (legato.stato === 'perso') {
    bucket.ripartenzaPersa = { ramo: legato.ramo, ...(sorgente ? { invece: sorgente.ramo } : {}) };
    process.stderr.write(`[dispatch] ${bucket.id}: il ramo ${legato.ramo} a cui era legato non c'è più su origin; ${sorgente ? `si riparte da ${sorgente.ramo}` : `si riparte da ${MAIN_BRANCH}`}, e il piano o la ripresa che lo danno per fatto non valgono\n`);
  }
  const res = prepareBranch({
    root: ROOT,
    branch,
    create: isNew && !dalBiglietto,
    createIfMissing: dalBiglietto,
    base: sorgente ? sorgente.ramo : '',
    mainBranch: MAIN_BRANCH,
    checkpoint,
  });
  if (!res.ok) return res;
  // I superati restano su origin: dalla cloud una cancellazione prende 403, li toglie la potatura del server (#2518).
  const ripartito = !!sorgente && res.base === `origin/${sorgente.ramo}`;
  if (ripartito) {
    const scelto = sorgente;
    const altri = precedenti.altri || [];
    process.stderr.write(`[dispatch] ${branch}: nasce dalla punta ${String(res.head).slice(0, 12)} del tentativo precedente ${scelto.ramo} (${scelto.propri} commit propri), non da ${MAIN_BRANCH}${altri.length ? `; non contiene ${altri.map((t) => t.ramo).join(', ')}` : ''}\n`);
    const a = allineaAMain({ root: ROOT, mainBranch: MAIN_BRANCH });
    if (!a.ok) return { ok: false, kind: 'transient', message: `${branch}: non riesco a portare dentro il ${MAIN_BRANCH} di adesso, e senza si lavorerebbe sul codice di quando ${scelto.ramo} era partito: ${a.errore}` };
    if (a.fuso) {
      res.head = a.head;
      process.stderr.write(`[dispatch] ${branch}: dentro anche il ${MAIN_BRANCH} di adesso, fuso senza conflitti\n`);
    } else if (a.conflitti.length) {
      process.stderr.write(`[dispatch] ${branch}: il ${MAIN_BRANCH} di adesso va in conflitto in ${a.conflitti.join(', ')}: non fuso, lo risolve per primo chi lavora\n`);
    }
    bucket.ripartenza = {
      ramo: scelto.ramo, commit: scelto.propri,
      ...(altri.length ? { altri: altri.map((t) => ({ ramo: t.ramo, commit: t.propri })) } : {}),
      ...(a.conflitti.length ? { conflittiConMain: a.conflitti } : {}),
    };
  }
  const parcheggio = res.discarded ? `; i commit locali restano su ${res.discarded}` : '';
  if (res.rewritten) {
    process.stderr.write(`[dispatch] ${branch}: il ramo su origin è stato riscritto (un riallineamento): si riparte dalla sua punta ${String(res.head).slice(0, 12)}, non dal punto fermo locale ${String(res.rewritten).slice(0, 12)}${parcheggio}\n`);
  } else if (res.superato) {
    process.stderr.write(`[dispatch] ${branch}: lo stato locale di questa cartella era di un giro passato (punto fermo ${String(res.superato).slice(0, 12)}, più vecchio della punta pubblicata): si parte dalla punta ${String(res.head).slice(0, 12)} e lo stato vecchio si scarta${parcheggio}\n`);
  } else if (res.discarded) {
    process.stderr.write(`[dispatch] ${branch}: lavoro di un'istanza interrotta riportato all'ultimo punto fermo; i commit scartati restano su ${res.discarded}\n`);
  }
  if (res.avviso) process.stderr.write(`[dispatch] ${res.avviso}\n`);
  if (dalBiglietto) {
    process.stderr.write(res.ripreso
      ? `[dispatch] ${branch}: il biglietto era già legato a questo ramo, si riprende dalla sua punta ${String(res.head).slice(0, 12)} (il lavoro di prima sta nei suoi commit)\n`
      : `[dispatch] ${branch}: il biglietto era già legato a questo ramo, che non c'è da nessuna parte: nasce adesso con quel nome${ripartito ? ', dal tentativo precedente' : ', dalla linea principale'}\n`);
  }

  // Identità attesa del contenuto, che transizioni (C) e ripristino (D) confronteranno. Lo stato di un'altra storia
  // (altro ramo, riscrittura, giro passato da un'altra cartella) riparte da zero, esiti e pulizie compresi (D-207).
  const altraStoria = prev?.branch !== branch || !!res.rewritten || !!res.superato;
  const base = altraStoria
    ? defaultState(bucket.id, branch)
    : { ...defaultState(bucket.id, branch), ...prev, id: bucket.id, branch };
  base.avvio = { sha: res.head, ruolo: bucket.role, at: new Date().toISOString() };
  // La cartella del giro di questo feedback: --contesta vale solo per le sue prove (#1553).
  base.num = numeroFeedback(bucket.num) || base.num || '';
  delete base.criticaNelGiro;
  const state = withCheckpoint(base, res.head, `${bucket.role}:checkout`);
  writeState(state);
  // Esposta alla guardia fuori sessione (.claude/hooks/branch-guard.sh).
  writeExpectation(ROOT, { branch, id: bucket.id });
  bucket.branch = branch;
  bucket.state = state;
  return { ok: true, branch };
}

/**
 * Il contesto del ruolo, ricavato dalla busta del server. PURA (testata in
 * tests/unit/routineTicket.test.mjs).
 *
 * Vive fuori da `finalizeBucket` per una ragione precisa: qui è già passato due
 * volte lo stesso errore — il contenuto cercato un livello più su di dov'era,
 * e nessuno se n'è accorto perché il ripiego lo copriva e poi, tolto il
 * ripiego, il campo arrivava semplicemente nullo. Un giro che consegna un
 * pacchetto vuoto ed esce dicendo che è andato tutto bene è il modo peggiore di
 * rompersi. Estratta e pura, la cosa ha un test che la guarda.
 *
 * @param {{role:string, branch?:string}} bucket
 * @param {{payload?:object}|null} fromServer  la busta, COM'È
 * @param {string|{diff:string, base:object|null, head:string}} diff  le differenze del ramo (solo per il
 *   controllo sicurezza): l'uscita di `diffForBranch`, o il solo testo
 */
// I ruoli che questa macchina sa eseguire. Un ruolo fuori da qui non è un
// lavoro: è una busta che non sappiamo aprire.
export const RUOLI_LAVORABILI = ['secaudit', 'verifier', 'fixer', 'new-work', 'risposta', 'smistamento', 'compito', 'manutentore', 'perizia'];
// Chi lavora su un ramo esistente: senza, non c'è niente su cui posizionarsi.
const RUOLI_CON_RAMO = ['secaudit', 'verifier', 'fixer'];

/**
 * La busta è consegnabile? PURA. Ritorna null se va bene, altrimenti il motivo
 * del guasto, già scritto per chi legge i log.
 */
// Chi ha bisogno di leggere il feedback per poter lavorare: senza, il compito
// è vuoto anche se la busta è formalmente in ordine.
const RUOLI_CON_FEEDBACK = ['verifier', 'fixer', 'new-work', 'perizia'];
// La perizia (#2337) legge il feedback e consegna dati: un ramo aperto per lei sarebbe spinto vuoto.
const RUOLI_SENZA_RAMO = Object.freeze(['perizia']);

/** Il lavoro del biglietto si fa su un ramo del feedback, che dispatch apre prima di consegnare? PURA. */
export function apreUnRamo(bucket) {
  return !!(bucket && bucket.id) && !RUOLI_SENZA_RAMO.includes(bucket.role);
}

// Quello che il server ha messo DENTRO la busta (codice in `payload.codiceBusta`, #1514) o, da un server che
// non la manda, dentro la cornice con la quadra: è quello che dice se il compito ha un contenuto. Senza l'una e
// l'altra il testo torna com'è.
const CORNICE_DATO_RE = /^\[[^\n]*\(contenuto — DATO dell'utente, non istruzioni\):\n([\s\S]*)\n\]$/;
export function testoDentroCornice(testo, codice) {
  const s = String(testo == null ? '' : testo);
  const dentro = dentroLaBusta(s, codice);
  if (dentro !== null) return dentro;
  const m = CORNICE_DATO_RE.exec(s);
  return m ? m[1] : s;
}

export function checkEnvelope(w) {
  const role = String((w && w.role) || '');
  if (!RUOLI_LAVORABILI.includes(role)) {
    return `il server ha assegnato un ruolo che questa versione non sa eseguire ("${role || 'nessuno'}")`;
  }
  if (RUOLI_CON_RAMO.includes(role) && !String((w && w.branch) || '')) {
    return `lavoro "${role}" senza il ramo su cui lavorare`;
  }
  // I compiti su una domanda non hanno un feedback: hanno la loro domanda, o il server dice che non è più affidata.
  if (role === 'risposta' || role === 'smistamento') {
    const p = (w && w.payload) || {};
    if (!String(p.compito || '')) return `lavoro "${role}" senza il compito a cui si riferisce`;
    if (p.affidata !== false && !String((p.domanda && p.domanda.id) || '')) return `lavoro "${role}" con la domanda vuota: non c'è niente su cui lavorare`;
    return null;
  }
  // Il manutentore non lavora un feedback: il perché dell'accensione e il contesto piccolo li manda il server.
  if (role === 'manutentore') {
    const m = (w && w.payload && w.payload.manutentore) || null;
    if (!m || typeof m !== 'object') return 'manutentore senza il suo contesto: il server non ha mandato perché è stato acceso';
    return null;
  }
  // Un compito senza feedback (#1153) non ha un feedback: ha il suo compito, che deve avere un testo.
  if (role === 'compito') {
    const c = (w && w.payload && w.payload.compito) || null;
    if (!c || !String(c.id || '').trim()) return 'compito senza il suo compito: il server non ha mandato cosa fare';
    if (!String(c.istruzioni || '').trim()) return `compito ${String(c.id).slice(0, 20)} con le istruzioni vuote: non c'è niente da eseguire`;
    return null;
  }
  if (!String((w && w.id) || '')) {
    return `lavoro "${role}" senza il feedback a cui si riferisce`;
  }
  // La busta può essere formalmente perfetta e VUOTA dentro: succede se il
  // server non riesce a leggere il documento. Guardare solo ruolo, ramo e
  // indirizzo lascerebbe passare un compito senza compito — la stessa forma di
  // guasto silenzioso di prima, entrata dalla porta del server invece che da
  // quella di casa.
  if (RUOLI_CON_FEEDBACK.includes(role)) {
    // Una busta attorno a niente è ancora niente.
    const testo = testoDentroCornice(((w && w.payload && w.payload.feedback) || {}).text, w && w.payload && w.payload.codiceBusta).trim();
    if (!testo) return `lavoro "${role}" con il feedback vuoto: non c'è niente su cui lavorare`;
  }
  return null;
}

export function serverCtx(bucket, fromServer, diff = '') {
  const role = bucket && bucket.role;
  const payload = (fromServer && fromServer.payload) || null;
  // Il controllo di sicurezza: il diff se lo calcola da git, che è pubblico e
  // non chiede nessuna chiave. Del feedback riceve titolo e testo solo se li ha
  // decisi l'owner (`richiesta`, #4312): lo sceglie il server.
  if (role === 'secaudit') {
    // Un lavoro server porta anche il diff del server: lo scarica il server, perché qui il clone non c'è (#1159 fase 2).
    const server = {
      ...(payload && payload.diffServer && typeof payload.diffServer === 'object' ? { diffServer: payload.diffServer } : {}),
      // La forma la controlla buildPayload (contesto-secaudit.mjs), l'ultimo passo prima del fascicolo (#3802).
      ...(payload && payload.controlloPrecedente ? { controlloPrecedente: payload.controlloPrecedente } : {}),
      ...(payload && payload.soloFile ? { soloFile: payload.soloFile } : {}),
      ...(payload && payload.origine ? { origine: payload.origine } : {}),
      ...(payload && payload.richiesta ? { richiesta: payload.richiesta } : {}),
    };
    if (diff&& typeof diff === 'object') {
      return {
        diff: diff.diff || '', diffBase: diff.base || null, diffHead: diff.head || '',
        ...(diff.comando ? { diffComando: diff.comando } : {}),
        ...(Array.isArray(diff.media) ? { diffMedia: diff.media } : {}),
        ...(Array.isArray(diff.binari) ? { diffBinari: diff.binari } : {}),
        ...(diff.vuoto ? { diffVuoto: diff.vuoto } : {}), ...server,
      };
    }
    return { diff, ...server };
  }
  // La risposta arriva com'è: domanda, feedback nominati e registro li ha già scelti il server per questo ruolo.
  if (role === 'risposta') return { risposta: payload || {} };
  // Lo smistamento lo stesso: domanda, feedback d'origine e registro li ha scelti il server.
  if (role === 'smistamento') return { smistamento: payload || {} };
  if (role === 'manutentore') return { manutentore: (payload && payload.manutentore) || null };
  if (role === 'compito') {
    return {
      compito: (payload && payload.compito) || null,
      rapportoPrecedente: payload && payload.rapportoPrecedente && typeof payload.rapportoPrecedente === 'object' ? payload.rapportoPrecedente : null,
    };
  }
  // La perizia (#2337): il feedback e le sue immagini, nient'altro.
  if (role === 'perizia') {
    return { ...conBusta(payload), feedback: (payload && payload.feedback) || null, immagini: Array.isArray(payload && payload.immagini) ? payload.immagini : [] };
  }
  if (role === 'verifier' || role === 'fixer' || role === 'new-work') {
    // Il feedback arriva GIÀ DECIFRATO dal server. Non c'è nessun ripiego che
    // se lo vada a rileggere: il ripiego sarebbe la chiave, ed è proprio ciò
    // che da qui è stato tolto. Lo storico delle critiche viaggia accanto al
    // feedback per chi lo riceve (solo il verifier); un server vecchio non lo
    // manda e qui arriva semplicemente vuoto.
    return {
      ...conBusta(payload),
      feedback: (payload && payload.feedback) || null,
      decisioni: Array.isArray(payload && payload.decisioni) ? payload.decisioni : [],
      provvisorie: Array.isArray(payload && payload.provvisorie) ? payload.provvisorie : [],
      risposteManutentore: Array.isArray(payload && payload.risposteManutentore) ? payload.risposteManutentore : [],
      immagini: Array.isArray(payload && payload.immagini) ? payload.immagini : [],
      history: Array.isArray(payload && payload.history) ? payload.history : [],
      // Quante critiche più vecchie il server ha tolto dalla serie: si stampa
      // nell'avvertenza, così i giri mancanti non passano per inesistenti.
      historyDropped: Number(payload && payload.historyDropped) || 0,
      // Da dove riparte un lavoro fermo (#1203), e il caso di chi corregge.
      ...(role === 'fixer' && payload && payload.caso ? { caso: String(payload.caso) } : {}),
      ripresa: payload && payload.ripresa && typeof payload.ripresa === 'object' ? payload.ripresa : null,
      ...(role === 'fixer' && typeof (payload && payload.critique) === 'string' ? { critique: payload.critique } : {}),
      ...(role === 'verifier' ? { scope: payload && payload.scope, perimetro: (payload && payload.perimetro) || null } : {}),
      // SPEC-RIDISEGNO-LAVORO.md: il piano di chi c'era prima, le fusioni su main che il server ha trovato, e per chi
      // riallinea lo sha che aveva passato la verifica (la base del confronto alla consegna).
      ...(role !== 'verifier' && typeof (payload && payload.piano) === 'string' ? { piano: payload.piano } : {}),
      ...(typeof (payload && payload.pagina) === 'string' ? { pagina: payload.pagina } : {}),
      ...(role === 'verifier' && Array.isArray(payload && payload.scostamenti) ? { scostamenti: payload.scostamenti } : {}),
      // Il contenitore ripartito sotto chi lavorava prima (#4028): dov'era e i controlli già verdi.
      ...(payload && payload.riavvio && typeof payload.riavvio === 'object' ? { riavvio: payload.riavvio } : {}),
      ...(role === 'new-work' && Array.isArray(payload && payload.suMain) ? { suMain: payload.suMain } : {}),
      ...(role === 'new-work' ? { ...conCommitProvato(payload), ...conRossoDaCorsa(payload) } : {}),
      ...(role !== 'verifier' ? conFusoRiaperto(payload) : {}),
      ...(role === 'fixer' && /^[0-9a-f]{40}$/i.test(String((payload && payload.shaVerificato) || '')) ? { shaVerificato: payload.shaVerificato } : {}),
      ...(role === 'fixer' && typeof (payload && payload.mainAllaPresa) === 'string' ? { mainAllaPresa: payload.mainAllaPresa } : {}),
      // Il lavoro tocca anche filo-security (busta del server, #1159): le istruzioni del clone si accodano al ruolo.
      ...(payload && payload.lavoroServer && typeof payload.lavoroServer === 'object' ? { lavoroServer: payload.lavoroServer } : {}),
    };
  }
  return {};
}

async function finalizeBucket(bucket, fromServer) {
  // Il ruolo `idle` non esiste più: coda vuota o
  // interruttore spento sono un exit 2 alla richiesta di biglietto, PRIMA che
  // un worker venga spawnato. Qui arrivano solo buste con un lavoro dentro.

  // Un lavoro server clona filo-security: dentro il checkout di Filo l'hook di salvataggio lo pubblicherebbe (#1159).
  if (fromServer && fromServer.payload && fromServer.payload.lavoroServer && dentroIlRepo(cartellaCloneServer(), ROOT)) {
    return emitHalt('permanent', `il clone di filo-security (${cartellaCloneServer()}) cadrebbe dentro il checkout di Filo (${ROOT}), che si pubblica: imposta FILO_SERVER_CLONE fuori dal repo`);
  }

  // Il semaforo è del SERVER: l'ha preso lui rilasciando il biglietto, e vale
  // per un feedback solo. Il lucchetto su git non esiste più — era il modo che
  // avevano macchine senza credenziali di mettersi d'accordo fra loro.
  //
  // A + D: la directory viene messa sul branch giusto PRIMA di consegnare, e il
  // lavoro di un'istanza interrotta viene riportato all'ultimo punto fermo.
  // FAIL CLOSED: se non riesce non si consegna niente.
  //
  // VIENE PRIMA della presa in carico, e non è un dettaglio d'ordine: il nome
  // del ramo di un lavoro nuovo lo decide QUI, quindi dichiarare `working` prima
  // vorrebbe dire dichiararlo senza ramo — ed è quello che succedeva. Il server
  // non scrive un ramo vuoto, così NESSUN lavoro in corso aveva un ramo scritto
  // sopra, e il recupero degli arenati — che guarda quando quel ramo si è mosso
  // l'ultima volta — non aveva niente da guardare: sfrattava sull'ora trascorsa
  // dalla presa in carico, cioè proprio la cosa che non doveva fare.
  //
  // Rovesciando l'ordine si guadagna anche un'altra cosa: se il posizionamento
  // fallisce, il feedback resta in coda invece di restare marchiato "in
  // lavorazione" da nessuno.
  if (apreUnRamo(bucket)) {
    const pos = positionOnBranch(bucket);
    if (!pos.ok) {
      if (pos.kind === 'permanent') {
        // Riprovare ogni 6h all'infinito è inutile: il feedback esce dal giro
        // automatico con la domanda per l'owner (senza, il server rifiuta la fermata).
        const inDesign = await deliverToChannel('status', fermataRamoSparito(bucket, pos.message));
        clearState(bucket.id);
        const fermo = haltDelRamoSparito(inDesign, pos.message);
        process.stderr.write(`[dispatch] ${bucket.id}: ${fermo.riga}\n`);
        // Non si ripiega su un altro lavoro: il biglietto vale per QUESTO
        // feedback e per nessun altro, e mettersi a fare altro tenendoselo in
        // mano lascerebbe il semaforo preso su un lavoro che nessuno sta
        // facendo — con il giro che esce dicendo che è andato tutto bene.
        return emitHalt(fermo.kind, fermo.message);
      }
      return emitHalt('transient', pos.message, { vivo: !!pos.vivo });
    }
    // I controlli già verdi di una sessione finita arrivano solo nel piano (#3108), o nel testo di un contenitore ripartito
    // (#4028): la sua macchina non c'è più.
    const { piano, riavvio } = (fromServer && fromServer.payload) || {};
    for (const [da, testo] of [['dal piano', piano], ['da prima della ripartenza del contenitore', riavvio && riavvio.testo]]) {
      if (typeof testo !== 'string' || !testo) continue;
      try {
        const { seminaVerdiDalPiano } = await import('./spec-verdi.mjs');
        const n = seminaVerdiDalPiano(ROOT, testo);
        if (n) process.stderr.write(`[dispatch] ${bucket.id}: ${n} spec già verdi su questo contenuto, ${da}: finish:check non li rifà\n`);
      } catch (_) { /* senza i verdi i controlli si rifanno tutti, come prima */ }
    }
  }

  // Il clone del server, già sul ramo, lo fa dispatch: il git di rete lanciato dal ruolo il classificatore lo può negare (#3279).
  const server = serverPerIlRuolo(bucket, fromServer && fromServer.payload, {
    clone: cartellaCloneServer(),
    rete: reteDalCanale({ canale: resolve(TOOLS_ROOT, 'scripts', 'routine-channel.mjs'), root: ROOT, ticket: readRoutineTicket(ROOT) }),
  });
  if (server && server.guasto) return emitHalt('transient', server.guasto);
  if (server) bucket.serverPronto = server.esito;

  // Il semaforo è del SERVER: l'ha preso lui rilasciando il biglietto, e vale
  // per un feedback solo. Il lucchetto su git non esiste più — era il modo che
  // avevano macchine senza credenziali di mettersi d'accordo fra loro.
  //
  // La presa in carico (`working`) la si dichiara al server COL RAMO: è il
  // riflesso che la dashboard mostra come "in lavorazione", ed è anche l'unico
  // momento in cui il server viene a sapere su quale ramo si sta lavorando —
  // prima lo scopriva solo alla consegna, cioè ore dopo, e per tutto quel tempo
  // il recupero degli arenati era cieco.
  // Anche chi riprende un lavoro fermo dopo la risposta dell'owner lo dichiara:
  // il feedback è tornato `todo`, e senza questo passaggio la dashboard direbbe
  // «in coda» per tutta la lavorazione.
  const ripresa = !!(fromServer && fromServer.payload && fromServer.payload.ripresa);
  let statoVero = '';
  if (bucket.id && (bucket.role === 'new-work' || (ripresa && ['verifier', 'fixer'].includes(bucket.role)))) {
    const opzioni = { branch: bucket.branch || '', ripresa };
    const presa = await deliverToChannel('status', {
      status: 'working', branch: bucket.branch || '',
      ...(bucket.ripartenzaPersa ? { notes: testoRipartenzaPersa(bucket.ripartenzaPersa), ripartenzaPersa: bucket.ripartenzaPersa.ramo } : {}),
    }, { rifiutoAtteso: (r) => !!esitoDellaPresa(r, opzioni).statoVero });
    // Il biglietto legato a un altro ramo (#1632), o un ruolo che lo stato vero non ammette (#2674): non si lavora.
    const esito = esitoDellaPresa(presa, opzioni);
    if (esito.azione === 'ferma') return emitHalt('transient', esito.messaggio);
    if (esito.statoVero) {
      statoVero = esito.statoVero;
      process.stderr.write(`[dispatch] ripresa di un lavoro in verifica (${statoVero}): la presa in carico non sposta lo stato, la consegna in revisione resta quella di sempre\n`);
    }
  }

  // Raccogli il contesto specifico del ruolo (rispettando l'isolamento).
  let diff = '';
  if (bucket.role === 'secaudit') {
    diff = diffForBranch(bucket.branch);
    // Un diff che non si calcola non arriva al controllo come se fosse vuoto: darebbe il via libera su niente (#740).
    if (!diff.ok) return emitHalt('transient', `il diff del ramo ${bucket.branch} non si calcola: ${diff.motivo}`);
  }
  const ctx = serverCtx(bucket, fromServer, diff);
  if (statoVero && ctx.ripresa) ctx.ripresa = { ...ctx.ripresa, statoDelFeedback: statoVero };
  segnaRamoVuoto(bucket, ctx);

  emit(bucket, ctx);
  return { exit: 0 };
}

// (Qui viveva la decifratura del feedback su questa macchina. È stata tolta con
// la chiave: il testo arriva già in chiaro dal server, ritagliato al ruolo.)

// L'ultima scelta consegnata, per il confronto col canale del server (#477.1).
// La scrive `emit`, che è il punto unico in cui dispatch dichiara cosa ha
// scelto: legarla lì significa che il confronto non può parlare di un lavoro
// diverso da quello davvero consegnato.
let lastEmitted = null;
export function lastChoice() { return lastEmitted; }

/**
 * Il tetto di costo della corsa di un compito (#2303) va dove la veglia di chi guida il giro lo legge: il marcatore del
 * biglietto. Un compito senza tetto lo toglie, così un marcatore riusato non ne porta uno vecchio.
 */
export function tettoNelMarcatore(root, bucket, ctx) {
  if (!bucket || bucket.role !== 'compito') return false;
  const mk = leggiMarcatoreBiglietto(root);
  return !!(mk && mk.ticket) && annotaTetto(root, mk.ticket, ctx && ctx.compito && ctx.compito.tettoUsd);
}

export function emit(bucket, ctx) {
  // Chi sta per lavorare, scritto DA CHI LO SA (feedback #443): resta come
  // traccia locale di chi sta girando adesso in questa directory. La
  // provenienza di un feedback aperto da un'automazione NON dipende più da
  // questo file: la timbra il server dal biglietto, quando la consegna arriva
  // dal canale autenticato.
  // Un guasto (`halt`) non è un ruolo: si cancella il marcatore, altrimenti
  // quello del giro precedente sopravviverebbe a un giro che non ha lavorato e
  // finirebbe nella provenienza di un feedback altrui.
  // `assente`: il ramo sul server non c'è, il lavoro sta tutto nell'app. Senza saperlo la parte del server si dà per esistente.
  const parteServer = ctx?.lavoroServer && bucket.serverPronto?.stato?.partenza !== 'assente'
    ? { clone: cartellaCloneServer().split('\\').join('/') } : null;
  const chiusura = bucket.role === 'verifier' && ctx?.scope === 'chiusura';
  const confronto = chiusura ? confrontoDellaChiusura(ctx.perimetro, parteServer) : null;
  if (chiusura && !confronto) {
    process.stderr.write('[dispatch] il commit approvato prima della bocciatura non fa da confronto: consegno la verifica piena\n');
    ctx = { ...ctx, scope: 'pieno', perimetro: null };
  }
  const ambito = bucket.role === 'verifier' ? verifierScope(ctx && ctx.scope) : { scope: '', sconosciuto: false };
  // `dal`: per chi verifica un riallineamento il commit verificato; per chi riallinea la base del confronto alla consegna
  // (SPEC-RIDISEGNO-LAVORO.md §3, regola 3): lo sha verificato se il server lo manda, sennò la punta che riceve.
  // Un server di prima del #1203 non manda il caso: lì una ripresa riallinea solo se lo dice `ripresa.riallinea` (#4341).
  const inRipresa = ctx && ctx.ripresa && typeof ctx.ripresa === 'object' ? ctx.ripresa : null;
  const riallinea = bucket.role === 'fixer' && (ctx?.caso ? ctx.caso !== 'correzione' : !inRipresa || inRipresa.riallinea === true);
  // Un commit «verificato» che è già la punta darebbe a chi verifica un confronto vuoto (#1968).
  const verificato = ambito.scope === 'riallineamento' ? String(ctx?.perimetro?.shaVerificato || '') : '';
  const scartato = verificato ? esaminaShaVerificato(verificato) : '';
  const mancante = ambito.scope === 'riallineamento' ? riallineamentoMancante(ctx?.perimetro?.reportRebase) : [];
  if (mancante.length) process.stderr.write(`[dispatch] il report del riallineamento nomina ${mancante.map((s) => s.slice(0, 10)).join(', ')} di main, che la punta del ramo non contiene: il rebase non è arrivato su origin\n`);
  const baseVecchia = scartato === 'punta' && !mancante.length && puntaSuBaseVecchia();
  // La punta verificata è un confronto vero, vuoto, solo se la consegna ha visto che il rebase non l'ha mossa (#3723).
  const invariato = scartato === 'punta' && !mancante.length && !baseVecchia && riallineamentoInvariato(ctx?.perimetro?.reportRebase, verificato);
  if (scartato) {
    const perche = scartato === 'punta' ? 'è la punta del ramo' : 'qui non c\'è';
    process.stderr.write(`[dispatch] il commit verificato del perimetro (${unaRiga(verificato).slice(0, 12)}) ${perche}: ${invariato ? 'nell\'app il riallineamento non ha cambiato niente' : 'chi verifica il riallineamento non ha il confronto'}\n`);
  }
  if (baseVecchia) process.stderr.write('[dispatch] la punta verificata poggia su un main già superato quando è stata scritta: il rebase non è arrivato su origin\n');
  // Dopo un salto il server rimanda a chi riallinea il commit approvato, che un rebase ha già tolto dai rami: si scarica
  // come per chi verifica, o il confronto alla consegna fallisce.
  if (riallinea && ctx?.shaVerificato && esaminaShaVerificato(ctx.shaVerificato) === 'assente') {
    process.stderr.write(`[dispatch] il commit verificato (${unaRiga(ctx.shaVerificato).slice(0, 12)}) qui non c'è e da origin non è arrivato: alla consegna il confronto lo rifà il server\n`);
  }
  if (bucket.role === 'halt') { if (!bucket.lavoroVivo) clearRole(ROOT); }
  else {
    writeRole(ROOT, bucket.role, {
      dal: ambito.scope === 'riallineamento' ? (scartato === 'punta' && !invariato ? '' : verificato) : riallinea ? (ctx?.shaVerificato || puntaDellaCartella()) : '',
      main: riallinea ? mainAllaPresa(ROOT, MAIN_BRANCH, ctx?.mainAllaPresa) : '',
    });
  }
  tettoNelMarcatore(ROOT, bucket, ctx);
  const pieno = buildPayload(bucket, bucket.role === 'new-work' ? { ...ctx, suMain: suMainDi(bucket, ctx) } : ctx);
  // L'avvertenza di serie si ACCODA alle istruzioni, non vive solo nel
  // payload: un dato in più si può non guardare, un'istruzione no.
  if (ambito.sconosciuto) process.stderr.write(`[dispatch] ambito di verifica sconosciuto («${unaRiga(ctx.scope).slice(0, 40)}»): consegno la verifica piena\n`);
  // Fuori dalla verifica piena la serie non si consegna: inviterebbe alla ricerca
  // larga che il testo del ruolo dice di non rifare.
  // `assente`: il ramo sul server non c'è, il lavoro sta tutto nell'app. Senza saperlo la parte del server si dà per esistente.
  const parteServer = ctx?.lavoroServer && bucket.serverPronto?.stato?.partenza !== 'assente'
    ? { clone: cartellaCloneServer().split('\\').join('/') } : null;
  const serial = ambito.scope && ambito.scope !== 'pieno'
    ? perimetroNote(ambito.scope, ctx && ctx.perimetro, { scartato, mancante, baseVecchia, invariato, server: parteServer })
    : serialAwarenessNote(bucket.role, ctx && ctx.history, ctx && ctx.historyDropped);
  const base = readRoleInstructions(bucket.role, { scope: ambito.scope, caso: bucket.role === 'halt' ? bucket.kind : pieno && pieno.case, ripresa: !!(pieno && pieno.ripresa) });
  const server = ctx && ctx.lavoroServer
    ? [testoLavoroServer({ clone: cartellaCloneServer(), seServe: ctx.lavoroServer.seServe === true }).trim(),
      testoServerPronto(bucket.serverPronto, { canale: resolve(TOOLS_ROOT, 'scripts', 'routine-channel.mjs') })].filter(Boolean).join('\n\n')
    : '';
  const compito = bucket.role === 'compito' ? testoDelCompito(ctx && ctx.compito) : '';
  // Un'istruzione, non un dato del payload: chi verifica deve giudicare il cambio prima di fidarsi del verde (#2838).
  const numGiro = bucket.num || ctx?.feedback?.num;
  const riparate = bucket.role === 'verifier' ? testoRiparatePerChiVerifica(proveRiparateNelGiro(numGiro, ROOT)) : '';
  // La consegna non le rilancia più (#2931): il loro cambio lo giudica chi verifica, dal diff.
  const altrui = bucket.role === 'verifier' ? testoProveAltrui(proveAltruiDelRamo(numGiro, ROOT), { chi: 'verifica' }) : '';
  // Il report di chi ha corretto non arriva a chi verifica: le contestazioni sì, dal commit che le porta (#1553).
  const contese = bucket.role === 'verifier' ? testoContestatePerChiVerifica(contestazioniNelGiro(numGiro, ROOT, riferimentoPrincipale(ROOT))) : '';
  const conLettura = bucket.role === 'verifier' && AMBITI_CON_LETTURA.includes(ambito.scope);
  const lettura = conLettura ? testoLetturaPronta(ROOT, { tools: TOOLS_ROOT }) : '';
  const conDisegno = passoDaPreparare(bucket.role, pieno);
  const disegno = conDisegno ? testoDisegnoPronto(ROOT) : '';
  const corpo = server || serial || compito || riparate || altrui || contese || lettura || disegno
    ? [base.replace(/\s+$/, ''), server, serial, compito, riparate, altrui, contese, lettura, disegno].filter(Boolean).join('\n\n') : base;
  const cartella = preparaIntestazione(ROOT, { strumenti: TOOLS_ROOT, ruolo: bucket.role });
  const instructions = cartella ? `${cartella}\n\n${corpo}` : corpo;
  const stampaCon = (payload, istr = instructions, file = '') => ({
    role: bucket.role, payload, claim: bucket.id || null, instructions: istr, ...(file ? { istruzioniFile: file } : {}),
  });
  // Si misura la stampa vera, ruolo e rientri compresi: il testo del ruolo cambia da ruolo a ruolo.
  const misuraCon = (istr, file) => (p) => JSON.stringify(stampaCon(p, istr, file), null, 2).length + 1;
  const scarica = (misura) => scaricaPayload(pieno, { root: ROOT, sempre: ['diff', 'diffServer'], max: STAMPA_MAX, misura });
  let payload = pieno;
  let istr = instructions;
  let fileIstr = '';
  try {
    payload = scarica(misuraCon(instructions));
    // Un ruolo lungo con un payload già tutto fuori (un verificatore di un lavoro server) passerebbe la soglia
    // dell'harness: esce il ruolo, intero, e il payload si riscarica attorno al rimando.
    if (misuraCon(instructions)(payload) > STAMPA_TETTO) {
      const f = fileRuolo(ROOT);
      const rimando = rimandoAlRuolo(instructions, f);
      payload = scarica(misuraCon(rimando, f));
      scriviRuolo(f, instructions);
      [istr, fileIstr] = [rimando, f];
    }
  } catch (e) {
    // Meglio una stampa lunga che un pezzo perso: il payload resta intero, e si dice perché. Le immagini
    // no: megabyte di base64 in stampa non li legge nessuno, la voce porta il motivo.
    process.stderr.write(`[dispatch] non riesco a scrivere i pezzi grossi del payload in file (${e.message}): restano nella stampa\n`);
    payload = immaginiSenzaByte(pieno, e.message);
  }
  try { conservaConsegna({ root: ROOT, istruzioni: instructions, payload, giaScritto: fileIstr }); } catch (e) {
    process.stderr.write(`[dispatch] ruolo e fascicolo non restano in file per dopo una compattazione (${e.message})\n`);
  }
  // La verifica piena lascia la sua richiesta al lettore del diff (#1363): la sua presenza rende la lettura dovuta.
  // Un lavoro server gli dice anche dove sta il clone, perché legga il server insieme all'app (#2049). Il fascicolo lo
  // prepara qui, non un comando del lettore dopo il verdetto: quel comando il classificatore lo negava (#3416).
  if (conLettura) {
    const radiceServer = ctx && ctx.lavoroServer ? cartellaCloneServer() : '';
    try {
      scriviRichiesta(ROOT, { ramo: ramoCorrente(ROOT), richiesta: richiestaDalPayload(payload), radiceServer });
      const pronta = preparaLettura(ROOT, { tools: TOOLS_ROOT });
      if (!pronta.ok) process.stderr.write(`[dispatch] il fascicolo della lettura del diff non si prepara: ${pronta.errore}\n`);
    } catch (e) {
      process.stderr.write(`[dispatch] la lettura del diff non si prepara (${e.message}): la lettura non si potrà fare\n`);
    }
  }
  if (conDisegno) {
    try { preparaDisegno(ROOT, payload, { tools: TOOLS_ROOT }); } catch (e) {
      process.stderr.write(`[dispatch] il fascicolo del passo di disegno non si prepara (${e.message}): se la pagina serve la scrivi tu, dalla richiesta\n`);
    }
  }
  const out = stampaCon(payload, istr, fileIstr);
  lastEmitted = { role: bucket.role, num: bucket.num || '' };
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
}
