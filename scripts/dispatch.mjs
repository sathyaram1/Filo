// dispatch.mjs — il dispatcher DETERMINISTICO (non-LLM) delle routine.
//
// PERCHÉ ESISTE
//   L'orchestratore decide solo SE continuare il loop, non QUALE lavoro fare:
//   il "quale" lo sceglie il SERVER (canale autenticato, docs/ROUTINE-AUTH-SPEC.md)
//   e QUESTO script lo traduce in una consegna eseguibile, senza mai leggere
//   testi liberi — così la scelta non è pilotabile via prompt-injection. Il
//   worker (general-purpose) lancia `node scripts/dispatch.mjs --ticket <b>`,
//   riceve un JSON { role, payload, claim, instructions } e DIVENTA
//   quel ruolo.
//
// CONTRATTO (era in ROUTINES.md, abolito col ridisegno docs/SPEC-RIDISEGNO-MAX.md;
// è documentazione dello script, quindi vive qui):
//   - Il lavoro arriva SOLO col biglietto: `routine-channel.mjs work` consegna
//     la busta { role, id, num, branch, payload } e dispatch la VALIDA
//     (checkEnvelope: ruolo conosciuto, ramo presente per i ruoli dell'iter,
//     feedback non vuoto) — mezza busta è peggio di nessuna busta. Senza
//     biglietto: GUASTO, nessun cammino alternativo.
//   - DUE CASI DI LAVORAZIONE, due testi: `new-work` è il primo passaggio,
//     `fixer` è il riallineamento del ramo dopo un conflitto di fusione, o la
//     ripresa di un lavoro fermo o coi rossi sulla fusione (#3304). I rilievi
//     di una verifica NON passano più di qui: il loro giro sta in
//     FEEDBACK-STATES.md §3. Il server accompagna OGNI riallineamento con una
//     critica sua (conflitto, o base vecchia): non è un rilievo, è il perché
//     del rebase.
//   - A ogni ruolo LAVORANTE viene ACCODATO il contratto comune
//     (routines/roles/_contratto-worker.md): il testo di ritorno del worker
//     non è un canale, tutto va registrato via script.
//   - PROVENIENZA (#443): la firma `routine:<ruolo>` di un feedback creato da
//     un'automazione la mette il SERVER leggendo il ruolo dal biglietto —
//     `--role` non si passa mai a mano. Il marcatore locale
//     (.claude/routine-role.json, effimero e gitignorato) resta solo come
//     traccia di chi gira in questa directory.
//   - STATO PER BRANCH (verdetti, contatore bocciature, esito sicurezza): lo
//     tiene il SERVER. Il file locale <stateDir>/<id>.json è un ripiego che si
//     riallinea a ogni busta ricevuta: il ramo dalla busta, i punti fermi dal posizionamento.
//   - INTERRUTTORE MASTER (`config/routines.enabled`): lo guarda il preflight
//     (prima del setup) e lo applica il server (niente biglietti nuovi da
//     spento). Un biglietto già emesso si porta a termine: il feedback in
//     corso finisce e viene consegnato, mai troncato (SPEC §6).
//
// INTEGRITÀ DEL RAMO (2026-08-07, docs/ROUTINE-BRANCH-INTEGRITY.md)
//   dispatch non si limita a DIRE su quale branch lavorare: ci mette lui
//   l'istanza (prepareBranch), con nomi unici per tentativo, fail-closed, e
//   ripristinando il branch all'ultimo punto fermo se l'istanza precedente è
//   stata interrotta. Ogni --record-* ricalcola l'identità della directory e
//   RIFIUTA la transizione se non corrisponde al branch assegnato.
//
// USO (la stessa lista, per chi la chiede dal terminale: `--help`)
//   node scripts/dispatch.mjs --ticket <biglietto>     # traduce la busta del server
//   node scripts/dispatch.mjs --preflight               # prontezza (prima del setup)
//   node scripts/dispatch.mjs --rimetti-lockfile        # dopo il setup, prima del rebase
//   node scripts/dispatch.mjs --record-verifier <id> "<critica coi livelli>" [--domanda <file.json>] [--rosso-server "<file> › <caso>"]… [--ticket <b>]
//   node scripts/dispatch.mjs --record-lettura <id> [--ticket <b>]
//   node scripts/dispatch.mjs --record-pulizia <id> [--ticket <b>]
//   node scripts/dispatch.mjs --record-fixed <id> "<report>" [--frase "…"] [--domanda <file.json>] [--prova <cartella>] [--contesta <prova> "<perché>"]… [--ticket <b>]
//   node scripts/dispatch.mjs --record-secaudit <id> <pass|fail> --nota <file.md> [--motivi <file.json> --tipo <difetto|decisione>] [--ticket <b>]
//   node scripts/dispatch.mjs --clear-state <id>
//
//   Nei --record-* le opzioni valgono in ogni posizione (leggiOpzioniRegistrazione). Il biglietto
//   si rilegge dal promemoria (.claude/routine-ticket.json); `--ticket` è la scorta se è perso.
//   Un argomento NON riconosciuto è un errore d'uso (exit 1) senza effetti
//   collaterali: il promemoria si cancella solo all'avvio dichiarato di un giro
//   locale senza biglietto, mai davanti a un argomento storpiato.
//
//   Exit 0 → JSON su stdout (c'è lavoro). Exit 2 → niente da fare. Exit 1 → errore.
//   Exit 3 → GUASTO: non si può lavorare in sicurezza (vedi docs/ROUTINE-BRANCH-INTEGRITY.md §E).
//   Exit 4 (--record-*) → RIFIUTATO dal server: leggere il motivo, non aggirare.
//   `--preflight`: 0 = si lavora, e l'output CONTIENE le istruzioni
//   dell'orchestratore (routines/roles/orchestrator.md: in cloud nessuno legge
//   file di istruzioni da sé); 2 = routine spente (chiudi, non è un guasto);
//   3 = guasto. La mappatura è in `preflightExitCode`.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headSha, lavoroVivo, testoLavoroVivo, USCITA_LAVORO_VIVO } from './lib/branch-integrity.mjs';
import { isRoutineInstance, readMarker } from './lib/routine-role.mjs';
import { numeroFeedback } from './lib/su-main.mjs';
import { espandiInclusioni } from './lib/role-text.mjs';
import { avvisoForzatura, installa as installaCecita } from './lib/orchestratore-cieco.mjs';
import { accendi as accendiClone, cloneDelGiro, preparaPerIlGiro, rilancia } from './lib/worker-nel-clone.mjs';
import { bigliettoFinito, clearTicket as clearRoutineTicket, leggiMarcatoreBiglietto, readTicket as readRoutineTicket, writeTicket as writeRoutineTicket } from './lib/routine-ticket.mjs';
import { startBeat, stopBeat } from './lib/routine-beat.mjs';
import { absolutizeOutput, absolutizeRecipe, pinnedOrigin, pinTools } from './lib/tools-pin.mjs';
import { LOCKFILE, rimettiLockfile } from './lib/lockfile-del-commit.mjs';
import { leggiTestoLivello } from './lib/livelli.mjs';
import { leggiMotivi, motiviFuoriPosto, tipoFuoriPosto } from './lib/motiviSecaudit.mjs';
import { scriviRispostaVerifica } from './lib/consegna-file.mjs';
import { sembraOpzioneNelReport } from './lib/argomenti.mjs';
import { cartellaCloneServer } from './lib/git-server.mjs';
import { sessioneCloud } from './lib/sessione-cloud.mjs';
import { ramoCorrente } from './lib/lettura-diff.mjs';
import { leggiRispostaCritica, scriviRispostaCritica } from './lib/risposta-critica.mjs';
import { MAIN_BRANCH, ROOT } from './lib/dispatch-config.mjs';
import { clearState, fermaSenzaDomanda, LEGACY_VERDICT_WORDS, leggiDomandeDaFile, leggiOpzioniRegistrazione, MIN_CRITIQUE_CHARS, motivoDellaConsegna, SECAUDIT_VERDICTS, secauditSenzaNota, VERIFIER_OUTCOMES } from './lib/dispatch-stato.mjs';
import { checkoutNonAdatto, commitDelCheckout, nonVerificato, origineDelCheckout, rigaCartellaDiPartenza } from './lib/dispatch-payload.mjs';
import { fixedReplyText, recordFixed, recordLettura, recordPulizia, recordSecaudit, recordVerifier, rispostaSuFile, verifierReplyText } from './lib/dispatch-record.mjs';
import { channelRejectionText, emitFatale, emitHalt, idCheSembraOpzione, lavoroAltroveText, preflight, preflightExitCode, rebaseRejectionText, rejectionText, run, SEMBRA_OPZIONE, serverDownText, stripTicketArg, ticketMissingText, tornaAllaLineaPrincipale, usageText } from './lib/dispatch-run.mjs';

export * from './lib/dispatch-config.mjs';
export * from './lib/dispatch-stato.mjs';
export * from './lib/dispatch-payload.mjs';
export * from './lib/dispatch-git.mjs';
export * from './lib/dispatch-record.mjs';
export * from './lib/dispatch-run.mjs';

// ─── CLI ──────────────────────────────────────────────────────────────────────

const isMainModule = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMainModule) {
  // Anche i comandi nei testi stampati (i nostri e quelli del server) portano alla copia fissata (#763).
  absolutizeOutput(ROOT);
  // Il biglietto a mano si toglie PRIMA di tutto, con la regola del canale: l'ordine non conta (davanti
  // a un --record-* finiva «argomento non riconosciuto», #724.1, #545) e un codice storto o doppio si ferma qui.
  const mano = stripTicketArg(process.argv.slice(2));
  if (mano.error) { console.error(`${mano.errore} Niente è stato toccato.`); process.exit(1); }
  // Con la stessa regola le opzioni dei --record-* (#879); chi chiede aiuto lo riceve comunque.
  const reg = leggiOpzioniRegistrazione(mano.args);
  const argv = reg.args;
  const opz = reg.valori;
  const bigliettoAMano = mano.ticket;
  const flag = argv[0];
  if (reg.error && flag !== '--help' && flag !== '-h') { console.error(reg.error); process.exit(1); }
  if (bigliettoAMano && (flag === '--preflight' || flag === '--clear-state' || flag === '--linea-principale' || flag === '--rimetti-lockfile')) {
    console.error(`--ticket non vale con ${flag}: lì un biglietto non serve. Niente è stato toccato.`);
    process.exit(1);
  }

  // Nei `--record-*` il biglietto a mano è la scorta del promemoria perso; viaggia nell'ambiente, dove
  // readTicket lo trova per primo.
  const conBiglietto = (args) => {
    if (bigliettoAMano) process.env.FILO_ROUTINE_TICKET = bigliettoAMano;
    // RIARMA il battito, comunque sia arrivato il biglietto: il processo
    // staccato avviato all'inizio del giro in cloud non sopravvive a lungo (il
    // beatAt specchiato sui feedback si ferma sempre a pochi secondi dal
    // biglietto), e ogni --record-* è un momento in cui il biglietto è in mano
    // per costruzione. startBeat è idempotente: se il battito è vivo non fa
    // niente.
    const vivo = process.env.FILO_ROUTINE_TICKET || readRoutineTicket(ROOT);
    if (vivo) startBeat(ROOT, vivo);
    return args;
  };
  // I quattro esiti di un --record-* respinto: biglietto introvabile (esci 1:
  // si rimedia ripassando il codice), canale non raggiungibile (3, come da
  // contratto dei worker), rifiuto del server (4), guardia d'identità (3).
  // Quattro testi diversi perché quattro rimedi diversi.
  const esciRespinto = (s) => {
    if (s.ticketMissing) { console.error(ticketMissingText(s.message)); process.exit(1); }
    // Critica scritta male: si sistema la riga e si rilancia (esci 1, come un
    // errore d'uso). Il server non è stato chiamato e niente è stato scritto.
    if (s.formatRejected) { console.error(`[dispatch] ${s.message}\nNiente è stato registrato: sistema le righe e rilancia lo stesso comando.`); process.exit(1); }
    if (s.rebase) { console.error(rebaseRejectionText(s.message)); process.exit(1); }
    if (s.nonSpedito) { console.error(`[dispatch] ${s.message}`); process.exit(1); }
    if (s.altrove) { console.error(lavoroAltroveText(s.message)); process.exit(1); }
    if (s.serverDown) { console.error(s.sospesa ? `[dispatch] ${s.sospesa}` : serverDownText(s.message)); process.exit(3); }
    console.error(s.fromChannel ? channelRejectionText(s.message) : rejectionText(s.message));
    process.exit(s.fromChannel ? 4 : 3);
  };

  // Da quando il giro ha preso il biglietto, un errore imprevisto esce come guasto (emitFatale).
  let giroDelBiglietto = false;
  try {
    if (flag === '--record-verifier') {
      const [, id, ...rest] = conBiglietto(argv);
      if (!id) { console.error('Uso: --record-verifier <id> "<critica: una riga per rilievo, con livello e sede davanti: [2i] …>"'); process.exit(1); }
      if (SEMBRA_OPZIONE(id)) { console.error(idCheSembraOpzione(id, '--segnala <file.md>')); process.exit(1); }
      // La parola del vecchio verdetto (pass|migliorabile|fail) NON si tollera
      // più: veniva buttata via in silenzio, e senza rilievi la verifica
      // risulta superata — chi scriveva `fail` per bocciare registrava una
      // PROMOZIONE. Tollerarla solo quando è da sola non bastava: il caso
      // peggiore è proprio quello in cui il motivo c'è, perché chi scrive
      // verdetto E perché è sicuro di aver bocciato (feedback #565).
      if (rest.length && LEGACY_VERDICT_WORDS.includes(rest[0])) {
        console.error(`«${rest[0]}» non è più un verdetto: non ho registrato niente.`);
        console.error('L\'esito non lo scegli tu, lo calcolano i livelli dei rilievi: senza rilievi la verifica risulta SUPERATA, quindi questa riga registrerebbe una promozione.');
        console.error('Togli quella parola e scrivi i rilievi, uno per riga, con livello e sede davanti: «[2i] il pulsante Salva non salva col titolo vuoto», coi passi per rifarlo.');
        process.exit(1);
      }
      // Qui la critica è UN testo, e non ci sono opzioni: una parola con due
      // trattini finiva incollata dentro alla critica — che poi non si
      // modifica più, e che l'owner legge nella chat del feedback (#565).
      const intrusa = rest.find((a) => SEMBRA_OPZIONE(a));
      if (intrusa) {
        console.error(`Argomento non capito: ${intrusa} — non ho registrato niente. Qui la critica è un testo solo, fra virgolette: opzioni non ce ne sono.`);
        process.exit(1);
      }
      // In UN pezzo solo: unendo i pezzi con uno spazio, un rilievo che sta nel
      // secondo non apre più una riga, smette di essere un rilievo, e la
      // bocciatura diventa una promozione (feedback #565).
      if (rest.length > 1) {
        console.error(`Ho ricevuto ${rest.length} pezzi invece di uno: non ho registrato niente. La critica va fra virgolette, tutta in un pezzo solo — probabilmente ne manca una.`);
        console.error(`Primo pezzo: "${String(rest[0]).slice(0, 60)}…" · secondo: "${String(rest[1]).slice(0, 60)}…"`);
        process.exit(1);
      }
      // Il pavimento al motivo, uguale nei due sensi: copre insieme la critica
      // vuota (l'identificativo e basta) e quella di due parole.
      const critica = rest.join(' ').trim();
      if (critica.length < MIN_CRITIQUE_CHARS) {
        console.error(`Critica troppo corta (${critica.length} caratteri, il minimo è ${MIN_CRITIQUE_CHARS}): non ho registrato niente.`);
        console.error('Vale anche quando promuovi: senza rilievi la verifica risulta superata, e una promozione senza motivo non dice a nessuno cosa hai provato.');
        process.exit(1);
      }
      // Le domande si leggono qui, a critica già buona: un file assente ferma con la frase giusta, e niente parte a metà.
      const lette = opz['--domanda'] ? await leggiDomandeDaFile(opz['--domanda'], { elenco: true }) : { ok: true, domande: [] };
      if (!lette.ok) { console.error(lette.errore); process.exit(1); }
      const s = await recordVerifier(id, critica, lette.domande, opz['--rosso-server']);
      if (s.rejected) esciRespinto(s);
      const risposta = `stato ${id}: esito=${VERIFIER_OUTCOMES.includes(s.reply?.outcome) ? s.reply.outcome : 'non comunicato'}\n${verifierReplyText(s.reply, id)}`;
      // La critica è già registrata: un file che non si scrive non la disfa, ma chi legge deve sapere che la stampa è l'unica copia.
      let salvata = '';
      try { salvata = scriviRispostaCritica(ROOT, { id, ramo: ramoCorrente(ROOT), sha: s.verifierSha || headSha(ROOT) || '', testo: risposta }); } catch (e) {
        process.stderr.write(`[dispatch] risposta non salvata su file (${e.message}): questa stampa è l'unica copia, leggila intera.\n`);
      }
      console.log(risposta);
      const suFile = rispostaSuFile(() => scriviRispostaVerifica(ROOT, risposta));
      // Una riga sola in fondo, perché sopravviva a un `| tail`, che è il filtro che l'ha persa (#2316).
      console.log(salvata ? `\nLa risposta intera sta anche in ${salvata}; se l'hai filtrata o persa la ristampa: node scripts/dispatch.mjs --risposta-critica ${id}` : suFile);
      process.exit(0);
    } else if (flag === '--risposta-critica') {
      // Sola lettura: niente server, niente stato, niente battito. Il biglietto a mano si accetta e non serve.
      const [, id, ...avanzo] = argv;
      if ((id && SEMBRA_OPZIONE(id)) || avanzo.length) { console.error('Uso: --risposta-critica [<id>] [--ticket <b>]. Niente è stato toccato.'); process.exit(1); }
      const r = leggiRispostaCritica(ROOT, { id: id || '', ramo: ramoCorrente(ROOT) });
      if (r.errore) { console.error(r.errore); process.exit(2); }
      console.log(r.testo);
      process.exit(0);
    } else if (flag === '--record-fixed') {
      const ferma = opz['--ferma'] === true;
      const [, id, ...rest] = conBiglietto(argv);
      if (!id) { console.error('Uso: --record-fixed <id> "report" [--motivo "…" (obbligatorio per il correttore)] [--frase "…"] [--domanda <file.json>] [--prova <cartella>]'); process.exit(1); }
      if (SEMBRA_OPZIONE(id)) { console.error(idCheSembraOpzione(id, '--motivo "…", --frase "…", --domanda <file.json>, --prova <cartella>, --consegna <file.json>, --contesta <prova> "<perché>" e --ferma')); process.exit(1); }
      const senza = fermaSenzaDomanda(ferma, opz['--domanda']);
      if (senza) { console.error(senza); process.exit(1); }
      // La frase è la riga in chiaro per chi ha mandato il feedback; il resto è il report per l'owner,
      // che il server cifra.
      const frase = typeof opz['--frase'] === 'string' ? opz['--frase'] : '';
      const report = rest.join(' ');
      // Un'altra cosa coi trattini davanti finirebbe sepolta nel report cifrato (#565).
      const altra = rest.find((a) => sembraOpzioneNelReport(a));
      if (altra) {
        console.error(`Argomento non capito: ${altra} — non ho consegnato niente. Qui ci sono solo --motivo "…", --frase "…", --domanda <file.json>, --prova <cartella>, --consegna <file.json>, --contesta <prova> "<perché>" e --ferma; il resto è il report, un testo solo fra virgolette.`);
        process.exit(1);
      }
      // Anche di qui esce un esito — il lavoro torna in coda a un'altra
      // verifica — e un esito senza motivo non vale: stesso pavimento della
      // critica, per la stessa ragione (feedback #565).
      if (report.trim().length < MIN_CRITIQUE_CHARS) {
        console.error(`Report della correzione troppo corto (${report.trim().length} caratteri, il minimo è ${MIN_CRITIQUE_CHARS}): non ho consegnato niente.`);
        console.error('Scrivi cosa hai corretto e cosa hai lasciato stare: è quello che l\'owner legge, e non si riscrive più.');
        process.exit(1);
      }
      const letta = opz['--domanda'] ? await leggiDomandeDaFile(opz['--domanda']) : { ok: true, domande: [] };
      if (!letta.ok) { console.error(letta.errore); process.exit(1); }
      const domanda = letta.domande[0] || null;
      // Senza motivo il biglietto del correttore non si chiude (SPEC-RIDISEGNO-LAVORO.md §3, regola 4).
      const siFerma = (await import('./routine-channel.mjs')).domandaCheFerma({ domanda });
      const motivo = motivoDellaConsegna(opz['--motivo'], readMarker(ROOT)?.role, { siFerma });
      if (!motivo.ok) { console.error(`${motivo.errore} Non ho consegnato niente.`); process.exit(1); }
      let consegna = null;
      if (opz['--consegna']) {
        const { leggiConsegna } = await import('./lib/consegna.mjs');
        const l = leggiConsegna(opz['--consegna'], ROOT);
        if (l.errore) { console.error(`${l.errore}\nNon ho consegnato niente.`); process.exit(1); }
        consegna = l.consegna;
      }
      const s = await recordFixed(id, report, frase, ferma, domanda, motivo.motivo, typeof opz['--prova'] === 'string' ? opz['--prova'] : '', consegna, opz['--contesta'] || []);
      if (s.rejected) esciRespinto(s);
      console.log(fixedReplyText(id, s.reply, ferma || !!domanda));
      process.exit(0);
    } else if (flag === '--record-lettura') {
      // #3251: la verifica d'ambito «lettura» registra solo il verdetto della lettura del diff.
      const [, id, ...avanzo] = conBiglietto(argv);
      if (!id || SEMBRA_OPZIONE(id)) { console.error('Uso: --record-lettura <id>'); process.exit(1); }
      if (avanzo.length) {
        console.error(`Argomento non capito: ${avanzo[0]} — non ho registrato niente. Qui ci va solo l'identificativo: il verdetto l'ha scritto la lettura.`);
        process.exit(1);
      }
      const s = await recordLettura(id);
      if (s.rejected) esciRespinto(s);
      const poi = s.reply && s.reply.poi === 'fusione' ? 'il lavoro va alla prova degli unit e alla fusione' : 'si apre la decisione sul controllo bocciato';
      console.log(`stato ${id}: lettura del diff registrata; ${poi}. Rilascia il biglietto.`);
      process.exit(0);
    } else if (flag === '--record-pulizia') {
      const [, id, ...avanzo] = conBiglietto(argv);
      if (!id || SEMBRA_OPZIONE(id)) { console.error('Uso: --record-pulizia <id>'); process.exit(1); }
      if (avanzo.length) {
        console.error(`Argomento non capito: ${avanzo[0]} — non ho registrato niente. Qui ci va solo l'identificativo: cosa hai tolto lo dice il commit.`);
        process.exit(1);
      }
      const s = await recordPulizia(id);
      if (s.rejected) esciRespinto(s);
      const quante = s.files.length === 1 ? '1 prova toccata' : `${s.files.length} prove toccate`;
      console.log(s.dopo
        ? `stato ${id}: pulizia dopo le correzioni registrata su ${String(s.sha).slice(0, 8)} (${quante}). La consegna non le rilancia più com'erano: di quelle a cui ha tolto un caso rilancia quello che resta, e ogni altra prova del giro tolta o cambiata dalla pulizia di prima, se com'era è ancora rossa, la ferma.`
        : `stato ${id}: pulizia registrata su ${String(s.puliziaSha).slice(0, 8)} (${s.files.length === 1 ? '1 prova tolta' : `${s.files.length} prove tolte`}). Da qui parte il confronto della consegna: ogni prova del giro tolta o cambiata dopo, o che usa un file di supporto cambiato, se com'era è ancora rossa, la ferma.`);
      console.log(s.files.map((f) => `  · ${f}`).join('\n'));
      process.exit(0);
    } else if (flag === '--record-secaudit') {
      const [, id, verdict, ...avanzo] = conBiglietto(argv);
      if (id && SEMBRA_OPZIONE(id)) { console.error(idCheSembraOpzione(id, '--nota <file.md>')); process.exit(1); }
      if (!id || !SECAUDIT_VERDICTS.includes(verdict)) { console.error('Uso: --record-secaudit <id> <pass|fail> --nota <file.md>'); process.exit(1); }
      // Qui non c'è altro da dire: un argomento in più veniva ignorato in
      // silenzio e il verdetto partiva lo stesso (feedback #565).
      if (avanzo.length) {
        console.error(`Argomento non capito: ${avanzo[0]} — non ho registrato niente. Qui ci vanno solo l'identificativo, pass|fail, --nota <file.md> e su fail --motivi <file.json> e --tipo difetto|decisione.`);
        process.exit(1);
      }
      const testo = opz['--nota'] ? leggiTestoLivello(opz['--nota'], 'nota') : { ok: true, testo: '' };
      if (!testo.ok) { console.error(testo.message); process.exit(1); }
      // Un pass senza nota si ferma PRIMA di consegnare, con cosa scrivere.
      const ferma = secauditSenzaNota(verdict, testo.testo);
      if (ferma) { console.error(ferma); process.exit(1); }
      const mot = opz['--motivi'] ? leggiMotivi(opz['--motivi']) : { ok: true, motivi: [] };
      if (!mot.ok) { console.error(mot.message); process.exit(1); }
      const fuori = motiviFuoriPosto(verdict, mot.motivi) || tipoFuoriPosto(verdict, opz['--tipo']);
      if (fuori) { console.error(fuori); process.exit(1); }
      const s = await recordSecaudit(id, verdict, testo.testo, mot.motivi, verdict === 'fail' ? String(opz['--tipo']).trim() : '');
      if (s.rejected) esciRespinto(s);
      console.log(`stato ${id}: secaudit=${s.secauditVerdict}`);
      process.exit(0);
    } else if (flag === '--help' || flag === '-h') {
      // Chi chiede aiuto riceve aiuto. La versione che non conosceva `--help`
      // lo trattava da giro nuovo senza biglietto e gli cancellava il
      // promemoria: è il comando che ha perso il verdetto di #444.
      console.log(usageText());
      process.exit(0);
    } else if (flag === '--preflight') {
      // Prontezza: gira PRIMA del setup dell'ambiente (npm install, binario
      // Electron ~102MB, scrot). Se il giro deve fermarsi, deve scoprirlo prima
      // di aver pagato il setup.
      //
      // Su "si può lavorare" l'output CONSEGNA le istruzioni dell'orchestratore
      // (docs/SPEC-RIDISEGNO-MAX.md §8): in cloud nessuno legge file di istruzioni
      // da sé — orchestratore ← preflight, worker ← dispatch. Il prompt salvato
      // della routine resta di due righe e non si tocca più quando si
      // ritoccano i ruoli.
      const perFeedback = opz['--feedback'] === undefined ? '' : numeroFeedback(opz['--feedback']);
      if (opz['--feedback'] !== undefined && !perFeedback) {
        console.error(`--feedback vuole un numero di feedback (1680, #1680 o 1680.2), non "${String(opz['--feedback']).slice(0, 30)}". Niente è stato toccato.`);
        process.exit(1);
      }
      preflight().then((r) => {
        if (r.ok) {
          // GLI STRUMENTI SI FISSANO QUI, e qui soltanto: questo è l'unico
          // momento del giro in cui la cartella è ancora sulla versione
          // aggiornata, prima che qualunque ramo di lavoro venga aperto.
          // Da adesso in poi il giro esegue la copia, che nessun cambio di ramo
          // può riportare indietro (lib/tools-pin.mjs).
          const scomodo = checkoutNonAdatto();
          if (scomodo) {
            console.error(`[dispatch] GUASTO (transient): ${scomodo}`);
            process.exit(3);
          }
          const pin = pinTools(ROOT, { origine: origineDelCheckout(), commit: commitDelCheckout() });
          if (!pin.ok) {
            // FERMA IL GIRO, non prosegue. Proseguire vorrebbe dire eseguire gli
            // strumenti del ramo di lavoro, cioè esattamente il guasto che
            // questa copia viene a togliere — e quel guasto non si vede: costa
            // un'ora di lavoro e la si scopre alla consegna rifiutata.
            console.error(`[dispatch] GUASTO (transient): strumenti non fissati (${pin.why})`);
            process.exit(3);
          }
          const tools = pin.dir;
          const dirRuoli = resolve(tools, 'routines', 'roles');
          const f = resolve(dirRuoli, perFeedback ? 'sessione.md' : 'orchestrator.md');
          // Anche qui i richiami ai pezzi condivisi si espandono: letto grezzo,
          // un richiamo arrivava all'orchestratore come una riga di commento
          // vuota, al posto delle regole che doveva portare.
          const letto = existsSync(f) ? espandiInclusioni(readFileSync(f, 'utf8'), dirRuoli) : '';
          const brief = perFeedback ? letto.split('<numero-del-feedback>').join(perFeedback) : letto;
          const da = pinnedOrigin(tools);
          console.log(`[dispatch] prontezza OK. Strumenti fissati${da ? ` da ${da}` : ''}.`);
          if (nonVerificato) {
            process.stderr.write(
              `[dispatch] ATTENZIONE: non ho potuto controllare che il progetto fosse aggiornato `
              + `(${nonVerificato}). Gli strumenti fissati potrebbero essere già vecchi.\n`);
          }
          // Chi ha passato il preflight è l'orchestratore: da qui la sua sessione non riceve il testo dei worker
          // (lib/orchestratore-cieco.mjs). Senza gancio il giro non parte: meglio un giro saltato che uno che vede.
          // Solo in cloud: sulla macchina dell'owner le impostazioni utente valgono per tutte le sue sessioni.
          // Anche la sessione di un feedback tiene la parola d'ordine: cieca come l'orchestratore, lancia il worker (#1680 giro 1).
          // Coi ganci di Filo: una sessione partita sopra i cloni non legge le impostazioni del progetto (#1967).
          const cieco = sessioneCloud(process.env)
            ? installaCecita({ sessione: process.env.CLAUDE_CODE_SESSION_ID || '', clone: cartellaCloneServer(), strumenti: tools, progetto: ROOT })
            : { ok: true, saltato: true };
          if (cieco.saltato) console.error('[dispatch] ATTENZIONE: fuori dal cloud il gancio dell\'orchestratore cieco non si installa; resta quello dei worker (chiudono con FATTO).');
          const forzatura = avvisoForzatura();
          if (forzatura) console.error(`[dispatch] ATTENZIONE: ${forzatura}`);
          if (!cieco.ok) {
            console.error(`[dispatch] GUASTO (transient): gancio dell'orchestratore cieco non installato in ${cieco.file} (${cieco.why})`);
            process.exit(3);
          }
          // Stessa porta del gancio: in cloud ogni worker lavora in un clone suo, fuori da questa cartella (#1182).
          if (!cieco.saltato) {
            const acceso = accendiClone(tools);
            if (!acceso.ok) {
              console.error(`[dispatch] GUASTO (transient): clone dei worker non acceso in ${tools} (${acceso.why})`);
              process.exit(3);
            }
          }
          const partenza = rigaCartellaDiPartenza(process.cwd(), ROOT);
          if (partenza) console.log(`\n${partenza}`);
          console.log('Le tue istruzioni:\n');
          console.log(absolutizeRecipe(brief, tools, ROOT)
            || `(routines/roles/${perFeedback ? 'sessione' : 'orchestrator'}.md mancante: segnala il guasto e fermati)`);
          process.exit(0);
        }
        if (r.kind === 'off') console.log(`[dispatch] SPENTO: ${r.message}`);
        else console.error(`[dispatch] GUASTO (${r.kind}): ${r.message}`);
        process.exit(preflightExitCode(r));
      }).catch((e) => { console.error(`[dispatch] GUASTO (transient): ${e?.message || e}`); process.exit(3); });
    } else if (flag === '--linea-principale') {
      const r = tornaAllaLineaPrincipale();
      if (r.vivo) {
        console.error(`[dispatch] LAVORO VIVO: ${r.message}\nChiudi il giro senza rilasciare niente: chi lavora qui consegna e rilascia da sé.`);
        process.exit(USCITA_LAVORO_VIVO);
      }
      if (!r.ok) {
        console.error(`[dispatch] ${r.uso ? '' : 'GUASTO (transient): '}${r.message}`);
        process.exit(r.uso ? 1 : 3);
      }
      console.log(`[dispatch] cartella sulla linea principale (${String(r.head).slice(0, 9)}): il prossimo worker parte con gli agenti di ${MAIN_BRANCH}.`);
      process.exit(0);
    } else if (flag === '--rimetti-lockfile') {
      if (argv.length > 1) { console.error(`[dispatch] --rimetti-lockfile non vuole argomenti (${argv[1]}). Niente è stato toccato.`); process.exit(1); }
      // Scarta modifiche: fuori da un giro un lockfile cambiato può essere il lavoro di qualcuno.
      if (!isRoutineInstance(ROOT)) {
        console.error(`[dispatch] solo nelle routine (FILO_ROUTINE=1, il biglietto del giro nella cartella o gli strumenti del preflight): scarta le modifiche a ${LOCKFILE}. Niente è stato toccato.`);
        process.exit(1);
      }
      const r = rimettiLockfile(ROOT);
      if (!r.ok) { console.error(`[dispatch] ${LOCKFILE} non torna com'è nel commit: ${r.why}`); process.exit(1); }
      console.log(r.rimesso
        ? `[dispatch] ${LOCKFILE} riscritto dall'install: rimesso com'è nel commit. Ora il rebase.`
        : `[dispatch] ${LOCKFILE} è già com'è nel commit. Ora il rebase.`);
      process.exit(0);
    } else if (flag === '--clear-state') {
      const id = argv[1];
      if (!id) { console.error('Uso: --clear-state <id>'); process.exit(1); }
      clearState(id);
      console.log(`stato ${id}: rimosso`);
      process.exit(0);
    } else {
      // Default: sceglie il bucket e stampa il JSON.
      //
      // `--ticket <biglietto>` (#477.2): con un biglietto il lavoro lo sceglie
      // il SERVER e le consegne passano di lì. Il biglietto viene messo dove
      // chi consegna lo ritrova da solo (vedi lib/routine-ticket.mjs): le
      // consegne le fanno script diversi in momenti diversi, e pretendere che
      // il lavoratore se lo ricordi ogni volta è la scommessa già persa sulla
      // provenienza dei feedback.
      // Due sole forme legittime arrivano qui: NESSUN argomento (giro locale)
      // o `--ticket <codice>` (giro col server). Tutto il resto — un flag
      // storpiato, un `--ticket` senza codice — esce con un errore d'uso e NON
      // tocca niente. Prima questa porta era anche quella degli argomenti
      // sconosciuti: un `--help` battuto a metà lavoro veniva letto come "giro
      // nuovo senza biglietto" e cancellava il promemoria — il verdetto di
      // un'ora di verifica (#444) non si è più potuto registrare.
      // Il codice ha già la FORMA di un biglietto (stripTicketArg, in cima): un flag finito al posto del
      // codice (`--foo`, `-h`) qui sovrascriveva il promemoria del giro in corso.
      const ticket = bigliettoAMano;
      const estranei = argv;
      if (estranei.length) {
        console.error(`[dispatch] argomento non riconosciuto: ${estranei[0]} (vedi --help). Niente è stato toccato: promemoria e battito restano come sono.`);
        process.exit(1);
      }
      // Il biglietto viene messo dove chi consegna lo ritrova da solo: le
      // consegne le fanno script diversi, in momenti diversi, e pretendere che
      // il lavoratore se lo ricordi ogni volta è la scommessa già persa sulla
      // provenienza dei feedback. Un giro DICHIARATO senza biglietto cancella
      // il marcatore, o quello del giro prima sopravvivrebbe a questo.
      giroDelBiglietto = true;
      // Nel giro acceso dal preflight il worker non lavora qui ma nel suo clone: lo stesso comando riparte da lì,
      // e lì vanno promemoria e battito. Senza clone si ferma: la cartella della sessione resta fuori (#1182).
      const giro = ticket ? cloneDelGiro(ROOT) : null;
      if (giro) {
        const c = preparaPerIlGiro(ROOT, giro);
        if (!c.ok) {
          console.error(`[dispatch] GUASTO: il clone del worker non è pronto (${c.why}). Nella cartella della sessione non si lavora: dichiaralo come guasto (gruppo «guasto: ${c.gruppo || 'clone git'}»).`);
          process.exit(1);
        }
        process.exit(rilancia(c.strumenti, 'dispatch.mjs', ['--ticket', ticket]));
      }
      // Prima di ogni marcatore: biglietto, battito e ruolo di chi lavora ancora qui restano i suoi (#1480).
      // Chi rilancia dispatch col biglietto che la cartella ha già è lo stesso worker: i processi lì sono i suoi.
      const marcatore = ticket ? leggiMarcatoreBiglietto(ROOT) : null;
      const giaSua = !!(marcatore && String(marcatore.ticket || '') === ticket && !bigliettoFinito(marcatore));
      if (ticket && !giaSua) {
        const vivo = lavoroVivo(ROOT, { mio: ticket });
        if (vivo.vivo) process.exit(emitHalt('transient', testoLavoroVivo(vivo, 'preso la cartella per il tuo lavoro'), { vivo: true }).exit);
      }
      if (ticket) writeRoutineTicket(ROOT, ticket); else clearRoutineTicket(ROOT);
      // E col biglietto parte il BATTITO, qui e non nelle ricette: il semaforo
      // cade dopo un'ora di silenzio (era mezz'ora quando è nato il battito) e
      // una lavorazione lunga (finish:check più le prove del giro) lo supera
      // — la suite completa, che lo superava sempre, dal 2026-09-15 gira solo
      // in GitHub Actions a ogni fusione su main, mai nelle routine —
      // quindi senza battito ogni lavorazione lunga arriva alla consegna con un
      // biglietto morto (è già costato un giro intero: venti commit spinti e
      // nessun esito registrato). Chiederlo al prompt del lavoratore è la
      // scommessa già persa sulla firma dei feedback e sul biglietto delle
      // consegne: quello che deve succedere sempre lo fa lo strumento.
      if (ticket) {
        const b = startBeat(ROOT, ticket);
        if (!b.started && b.why !== 'already_live' && b.why !== 'disabled') {
          process.stderr.write(`[dispatch] battito non avviato (${b.why}): la lavorazione lunga rischia il semaforo\n`);
        }
      } else {
        stopBeat(ROOT);
      }
      run().then((r) => {
        process.exit(r?.exit ?? 0);
      }).catch((e) => {
        process.exit(emitFatale(e).exit);
      });
    }
  } catch (e) {
    if (giroDelBiglietto) process.exit(emitFatale(e).exit);
    console.error('[dispatch] errore:', e.message);
    process.exit(1);
  }
}
