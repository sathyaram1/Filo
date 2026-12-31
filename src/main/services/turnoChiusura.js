// La chiusura di un turno della chat (#3520): la risposta composta con fonti, immagini e collegamenti giudicati, la proposta
// di segnalazione, l'archivio, l'intervista e l'anticipo di compattazione. Legge T, lo stato del turno: le sue regole in
// turnoChat.js.

const SegretiLetti = require('./segretiLetti');
const ContatoriServizio = require('./contatoriServizio');
const GiroAzioni = require('./giroAzioni');
const ContestoFilo = require('./contestoFilo');
const Compattazione = require('./compattazioneFilo');
const RicordiFilo = require('./ricordiFilo');
const { MSG } = globalThis.SN_MSG;
const Calc = globalThis.SN_CALC;
const APezzi = globalThis.SN_RISPOSTA_A_PEZZI;     // #1167.2 — la risposta scritta in più giri
const FiloMem = globalThis.SN_FILO_MEMORY;
const Onboarding = globalThis.SN_ONBOARDING;
const TurniVivi = require('./turniVivi');
const { broadcastToTabs } = require('./broadcast');
const { testoDiAltriNelleAzioni, linkCheChiedonoOk } = require('./porteUscita');
const { classeLettaDelCompito, executeFiloAction } = require('./autonomiaFonti');
const PerimetroCompiti = require('./perimetroCompiti');
const LavoroFuori = require('./altreApp/lavoroFuori');
const {
  RISPOSTA_PROXY_NON_DISPONIBILE, unisciTesti, soloLetture, fraseSenzaRisposta, observationsForPrompt,
} = require('./osservazioniPerModello');
const { maybeProposeFeedbackAction, maybeAutoFeedback } = require('./segnalazioniDellaChat');
const NovitaInArrivo = require('./novitaInArrivo');
const { fileNominatiDallaRisposta, segnaSalvateNominate } = require('./nominatiDallaRisposta');
const { compattaDaFermo } = require('./chiamateModello');
const { appendToChatArchive, closeAndTriageChat } = require('./archivioChat');
const { saveOnboarding, contaScelteIntervista, finishOnboarding } = require('./intervista');
const { releaseOnboardingResume } = require('./turniInCorso');

// La conferma che il client disegna e la voce d'archivio salva: una forma sola per i tre cammini che sospendono.
function confermaDaEsito(res) {
  return {
    id: require('./confermeDate').nuovoId(), level: res.needsConfirm, text: res.describe || '', parti: res.parti,
    ...(res.avviso ? { avviso: res.avviso } : {}), ...(res.motivo ? { motivo: res.motivo } : {}),
  };
}

// Il modello risponde fra quadre all'avviso su dov'è finito il suo testo solo dopo averlo ricevuto (#1921.4).
const senzaNote = ({ notes, risposta, sollecitato }, t, o) => (notes.length || risposta.length || sollecitato ? APezzi.senzaNotaAlSistema(t, o) : t);

// Il punto per cui passa ogni testo di risposta che resta in chat o va in archivio: finita, fermata, fallita (#868.6,
// #868.13). I collegamenti che il modello non avrebbe aperto senza un OK lo chiedono al clic; senza giudizio, tutti (#1505).
async function giudicaCollegamenti(T, testo, fontiDelTesto = []) {
  const { sender, azioniViste, provenienza, fontiLette, paroleUtente, domandaDiAdesso, richiesta, renderedActions } = T;
  try {
    const linkDaConfermare = await linkCheChiedonoOk(testo, {
      sender, contesto: azioniViste, provenienza, fontiLette, parole: paroleUtente, domanda: domandaDiAdesso, richiesta,
      // Il bottone di NAVIGA apre l'indirizzo caricato («localhost:3000» → http://…): il verdetto va a quello (#1318).
      indirizzi: [...renderedActions.flatMap((a) => (a ? [a.url, a.url && globalThis.SN_URL_NAV?.indirizzoChiesto?.(String(a.url)), a.percorso, a.path, a.link, a.href] : [])), ...fontiDelTesto.map((f) => f && f.url)],
    });
    return linkDaConfermare.length ? { linkDaConfermare } : {};
  } catch (e) {
    console.warn('[Filo] collegamenti della risposta non controllati', e?.message || e);
    return { senzaVerdetto: true };
  }
}
// Le azioni di cui la risposta mostra le immagini: quelle del turno e, dopo un OK, quella confermata, che sta nel
// messaggio prima (#3498). Senza, le foto trovate dopo il sì non comparirebbero da nessuna parte.
function conLeConfermate({ dopoOk, threadHistory, renderedActions }) {
  if (!dopoOk) return renderedActions;
  const prima = (Array.isArray(threadHistory) ? threadHistory : []).filter((m) => m && m.role !== 'user').pop();
  const confermate = (prima && Array.isArray(prima.actions) ? prima.actions : []).filter((a) => a && a._confirmed);
  return [...confermate, ...renderedActions];
}
// Le pagine che il turno ha mostrato (#2385): codice e stato del turno si salvano col messaggio, che le riapre.
function pagineDelTurno(azioni) {
  const ids = azioni
    .filter((a) => a && String(a.type || '').toUpperCase() === 'MOSTRA_PAGINA' && a._output && a._output.pagina)
    .map((a) => a._output.pagina.id);
  return ids.length ? require('./portaPagine').daSalvare(ids) : [];
}
// Turno finito prima del suo ultimo giro (fermato, o un guasto): nell'archivio restano le azioni successe davvero e la
// parte di risposta già scritta coi bottoni, come nella bolla. Riaperta, la chat racconta lo stesso. `conIlGiro`:
// fermato, nella bolla resta anche il pezzo del giro interrotto; fallito, la scheda lo toglie.
async function archiviaGiaFatto(T, { conIlGiro = false } = {}) {
  const { chatId, sender, onbActive, azioniViste, fontiLette, renderedActions, risposta, scrittoNelGiro, cambiStimati, numeriScritti, reasoningReqId } = T;
  const successe = renderedActions.filter(globalThis.SN_ESITO.successa);
  const aMeta = conIlGiro ? (Calc ? Calc.resolveCalcMarkers(scrittoNelGiro, { cambiStimati, numeriScritti }) : scrittoNelGiro).trim() : '';
  // Anche la parte già scritta porta le sue fonti e immagini controllate, mai i marcatori grezzi (#2383, #2272).
  const scritta = aMeta ? APezzi.unisci([...risposta, senzaNote(T, aMeta, { diretta: true })], { diretta: true }) : APezzi.unisci(risposta);
  const citate = globalThis.SN_IMMAGINI_RISPOSTA.controllaConFonti(globalThis.SN_RIFIUTO_MODELLO.nascondi(scritta), conLeConfermate(T), require('./immaginiDelleRisposte').giaViste());
  const giaScritta = citate.text;
  const verdetti = await giudicaCollegamenti(T, giaScritta, citate.fonti);
  // Il testo di una trascrizione a metà è già costato: resta anche se il turno non ha fatto altro (#1815.1).
  const resta = successe.length || renderedActions.some(globalThis.SN_ESITO.trascrittaAMeta);
  if (!chatId || (!resta && !giaScritta && !citate.immagini.length)) return verdetti;
  const cambi = successe.flatMap((x) => (x && Array.isArray(x._cambi) ? x._cambi.map((c) => c.id) : []));
  const pagine = pagineDelTurno(successe);
  const classeLetta = await classeLettaDelCompito(sender, { contesto: azioniViste, fontiLette });
  const dopo = await appendToChatArchive(chatId, {
    role: 'filo', text: giaScritta, actions: successe, esiti: renderedActions, classeLetta, ...verdetti, ...(cambi.length ? { cambi } : {}),
    ...(citate.fonti.length ? { fonti: citate.fonti } : {}),
    ...(citate.immagini.length ? { immagini: citate.immagini } : {}),
    ...(pagine.length ? { pagine } : {}),
  }, { onboarding: onbActive });
  const ultimo = dopo && Array.isArray(dopo.messages) ? dopo.messages[dopo.messages.length - 1] : null;
  if (ultimo && ultimo.role === 'filo') {
    TurniVivi.segnaArchiviata(reasoningReqId);
    ContestoFilo.ricordaEsiti(chatId, ultimo.ts, { azioni: successe });
  }
  return verdetti;
}

async function chiudiTurno(T) {
  // Qui i giri sono finiti e niente cambia più lo stato del turno: si estrae anche ciò che durante i giri si legge da T.
  const {
    userMessage, threadHistory, internal, dopoOk, daModello, daFuori, chatId, sender, sitoOsservato, turnoDellUtente, onbActive, volo, conto,
    push, cleanHistory, tettiChat, filo, conFileNelTetto, threadMessages, azioniViste, provenienza, fontiLette,
    compito, indiceDomanda, incognitoTurno, renderedActions, pagineLasciate, fileOltreIlTetto, paroleUtente, richiesta,
    domandaDiAdesso, ultimaStima, r, risposta, fermato, reasoningDetails, costEur, keyFallback, exhausted, passi, rawActions,
    lasciati, notes, noteAllaRisposta, noteAlRifiuto, interrotta, azioneTagliata, tettoPassi, giroChiusura, giroReplicabile,
    seguitiLetti, seguitiNelFilo, famiglie, noteDiLavoro, reasoningReqId,
  } = T;
  let { textReply } = T;

  const azioniNelGiro = renderedActions.length;
  await famiglie.segnaPronte(compito);
  // Quello che l'ultimo giro ha letto vale per il messaggio dopo, che eredita da qui il perimetro dichiarato.
  await PerimetroCompiti.aggiorna(compito, { sender, contesto: azioniViste, fontiLette });
  PerimetroCompiti.salva(compito);
  if (!fermato && lasciati.size) {
    for (const a of lasciati.values()) {
      let res = null;
      try {
        res = await executeFiloAction(a, {
          sender, contesto: azioniViste, provenienza, parole: paroleUtente, domanda: domandaDiAdesso, chatId, fontiLette, richiesta, soloConferma: true, turnoDellUtente, compito,
        });
      } catch (_) { res = null; }
      if (!res || !res.needsConfirm) continue;
      const rendered = { ...a };
      delete rendered._argsError;
      rendered._confirm = confermaDaEsito(res);
      if (res.domanda) rendered._domanda = res.domanda;
      rendered._executed = false;
      renderedActions.push(rendered);
      push('filo:action', { kind: 'done', action: rendered, kept: true, executed: false });
    }
  }
  if (fermato) {
    // Già scritto al clic (segnaStopAccoglienza); riscritto qui per uno stop che il turno ha visto da sé.
    if (onbActive) await saveOnboarding(Onboarding.segnaFermato(await FiloMem.getOnboarding()));
    if (onbActive && !internal) releaseOnboardingResume();
    const verdettiFermata = await archiviaGiaFatto(T, { conIlGiro: true });
    volo.esito = 'fermato';
    return {
      text: '', actions: renderedActions, stopped: true, notes, reasoningDetails: [], costEur,
      model: r && r.model, provider: r && r.provider, seguitiLetti,
      ...(verdettiFermata && verdettiFermata.linkDaConfermare ? { linkDaConfermare: verdettiFermata.linkDaConfermare } : {}),
    };
  }
  // #162 — quando Filo vuole solo ESEGUIRE qualcosa (es. aprire un link) non
  // deve scrivere testo di riempimento: il "(vuoto)" che compariva era un
  // placeholder confuso ("hai scritto tu vuoto o è stato prodotto da filo?").
  // Il fallback "(vuoto)" resta SOLO per la risposta davvero vuota (niente
  // testo E niente azioni), che sarebbe altrimenti una bolla muta.
  // La nota che diventa risposta: la scheda la toglie dal blocco, dove l'aveva già messa.
  let notaRisposta = '';
  // La scheda mette «Continua» sotto la frase: si riprende da qui, senza riscrivere la domanda.
  let senzaRisposta = null;
  // Muto dopo sole letture: una frase di lavoro che diventa la bolla («cerco ancora…») non è una risposta (#557).
  // L'avviso chiede al modello di riscrivere la risposta finita fra le note, ma non lo garantisce (#1921.1). Vale anche
  // muto: la nota più lunga può essere la risposta, e l'ultima una frase sul passo dopo (#1921.4).
  const sepolta = exhausted || interrotta ? '' : GiroAzioni.rispostaFraLeNote(notes.slice(noteAllaRisposta), textReply, {
    diLavoro: (i) => noteDiLavoro.has(noteAllaRisposta + i),
  });
  const mutoDopoLetture = !exhausted && !interrotta && !sepolta && !String(textReply || '').trim() && rawActions.length > 0 && soloLetture(renderedActions);
  let nonDisponibile = false;
  if (exhausted) {
    senzaRisposta = { passi, motivo: 'tetto_giri' };
    textReply = unisciTesti([APezzi.unisci([...risposta, textReply]), fraseSenzaRisposta(passi)]);
  } else if (!String(textReply || '').trim() && noteAlRifiuto >= 0 && notes.length <= noteAlRifiuto) {
    nonDisponibile = true;
    // Muto anche sollecitato: prima cosa non si può, poi la frase com'era, dichiarata scritta
    // prima di saperlo. Toglierla perdeva le risposte ad altro che conteneva (#771).
    const prima = notes.length > noteAllaRisposta ? notes.pop() : '';
    if (prima) notaRisposta = prima;
    textReply = unisciTesti([APezzi.unisci(risposta), prima
      ? `${RISPOSTA_PROXY_NON_DISPONIBILE}\n\nPrima di saperlo avevo scritto: «${prima}»`
      : RISPOSTA_PROXY_NON_DISPONIBILE]);
  } else if (!sepolta && !String(textReply || '').trim() && notes.length > noteAllaRisposta) {
    // Ultimo giro muto dopo un giro con azioni: la frase scritta insieme alle
    // azioni («Ti metto la sveglia alle 7, buonanotte!») era la risposta, non
    // una nota di lavoro. Lasciarla nel blocco chiuso voleva dire un turno
    // senza nessuna bolla. Torna alla scheda come testo, e non più come nota.
    notaRisposta = notes.pop();
    textReply = APezzi.unisci([...risposta, notaRisposta]);
  } else {
    if (sepolta) {
      notaRisposta = sepolta;
      notes.splice(notes.lastIndexOf(sepolta), 1);
    }
    textReply = APezzi.unisci([...risposta, sepolta, textReply]);
  }
  if (tettoPassi) {
    // Per i contatori è un tetto come quello dei giri (elenco chiuso anche sul server); la scheda ci mette «Basta così».
    senzaRisposta = { passi, motivo: 'tetto_giri', tettoPassi: true };
    textReply = unisciTesti([textReply, LavoroFuori.fraseTetto(volo.fuori.passiFatti())]);
  } else if (mutoDopoLetture) {
    senzaRisposta = { passi, motivo: 'muto_dopo_letture' };
    textReply = unisciTesti([textReply, fraseSenzaRisposta(passi)]);
  }
  // Il seguito di una risposta fermata dentro un blocco di codice lo riapre, o si leggerebbe come testo (#1302).
  if (internal && String(userMessage || '') === globalThis.SN_CHAT_ERRORS.CHIEDI_SEGUITO_HOME && textReply) {
    const prima = (Array.isArray(threadHistory) ? threadHistory : []).filter((m) => m && m.role !== 'user').pop();
    if (prima) textReply = globalThis.SN_CHAT_ERRORS.seguitoNelRecinto(String(prima.text || ''), textReply);
  }
  if (interrotta && !senzaRisposta) {
    senzaRisposta = { passi, interrotta: true, motivo: 'tagliato' };
    const CE = globalThis.SN_CHAT_ERRORS;
    textReply = unisciTesti([CE.chiudiRecinto(textReply), azioneTagliata ? CE.FRASE_AZIONE_TAGLIATA : CE.rispostaInterrotta(interrotta)]);
  }
  // #1596 — le pagine lette e rimaste fuori dalla finestra: lo sa l'utente, e lo sa il modello ai turni dopo.
  textReply = unisciTesti([textReply, globalThis.SN_FILO_CONTESTO.frasePagineLasciate(pagineLasciate()), ...fileOltreIlTetto()]);
  // #1373 — dopo l'OK il modello riprende sempre: a lavoro finito non ha niente da aggiungere, e il silenzio è la risposta.
  let mutoDopoOk = dopoOk && !String(textReply || '').trim() && !rawActions.length;
  // #2383 — i marcatori di fonte si controllano qui, prima che la risposta si salvi o si mostri: resta l'etichetta solo
  // per un indirizzo letto in questo turno, con la frase cercata nella pagina intera.
  // #2272 — lo stesso per le immagini: restano solo quelle che Filo ha trovato o creato, in questo turno o in uno di
  // prima che il modello ha ancora davanti, al posto del marcatore.
  const Immagini = globalThis.SN_IMMAGINI_RISPOSTA;
  const Rifiuto = globalThis.SN_RIFIUTO_MODELLO;
  const Fonti = { nascondi: (t) => Rifiuto.nascondi(Immagini.nascondi(globalThis.SN_FONTI_CITATE.nascondi(t))) };
  // #2923 — un rifiuto del modello non è un limite di Filo: sotto la risposta la riga che lo dice e l'uscita, che si
  // costruiscono solo dalle parole scritte dall'utente. Il segno si toglie prima delle fonti, che contano i caratteri.
  const rifiuto = Rifiuto.leggi(textReply, { parole: turnoDellUtente && !daFuori ? userMessage : '' });
  // Se l'utente aveva chiesto la cosa che manca o ne ragionava, lo dice il modello col suo segno (#2371.1).
  // Un segno da solo, senza una risposta, non ammette niente.
  const segnale = rifiuto.testo.trim() ? Rifiuto.richiesta(textReply) : '';
  textReply = rifiuto.testo;
  const citate = Immagini.controllaConFonti(textReply, conLeConfermate(T), require('./immaginiDelleRisposte').giaViste());
  const fonti = citate.fonti;
  const immagini = citate.immagini;
  textReply = citate.text || (rawActions.length || mutoDopoOk || immagini.length ? '' : '(vuoto)');
  if (immagini.length) mutoDopoOk = false;
  if (notaRisposta) notaRisposta = Fonti.nascondi(notaRisposta).trim();
  // L'esito che la persona ha davanti (#1463): lo stesso «Continua» che la scheda mette sotto, o la frase che lo sostituisce.
  const esitoTurno = senzaRisposta ? senzaRisposta.motivo : nonDisponibile ? 'non_disponibile' : textReply === '(vuoto)' ? 'vuoto' : 'risposta';
  // #360 — Filo ha ammesso una mancanza e non ha proposto niente: la proposta di
  // segnalazione entra tra le azioni di QUESTO turno, così l'utente la trova già
  // scritta nella stessa bolla invece di doverla chiedere.
  // Un rifiuto del modello non è una mancanza di Filo: niente da segnalare (#2923).
  // #3487 — una cosa già in una versione uscita si dice, col tasto per aggiornare, e non si segnala.
  const segnalazioneFermata = renderedActions.map((x) => x && x._output && x._output.inArrivo).find(Boolean) || null;
  const inArrivo = internal || sitoOsservato || rifiuto.rifiuto || nonDisponibile || senzaRisposta ? null : await NovitaInArrivo.perLaRisposta({
    testo: textReply === '(vuoto)' ? '' : textReply, richiesta: userMessage, fermata: segnalazioneFermata,
    mancanza: globalThis.SN_AUTO_FEEDBACK.ammetteMancanza(textReply, userMessage, { segnale }),
  }).catch(() => null);
  if (inArrivo) textReply = inArrivo.testo;
  let proposal = internal || sitoOsservato || rifiuto.rifiuto || inArrivo
    ? null // turno di prosecuzione automatica o testo di una scheda osservata: non è l'utente che chiede
    : await maybeProposeFeedbackAction({ textReply, rawActions, userMessage, segnale, threadHistory: cleanHistory });
  if (proposal && proposal._unaVolta) {
    let versione = '';
    try { versione = require('electron').app.getVersion(); } catch (_) {}
    if (!(await require('./autoFeedbackInviati').prenota(versione, proposal._unaVolta))) proposal = null;
  }
  if (proposal) {
    // La proposta è un'uscita come le altre: passa dalla porta con quello che la chat ha letto (#810).
    // Se la risposta citata porta un segreto letto da fuori, la proposta parte senza citarla.
    // La segnalazione la propone Filo, non l'ha chiesta l'utente: è fuori dal perimetro del compito (#530).
    // Nel filo resta con la sua chat (#1561.2): porta le parole dell'utente, e togliendo la chat se ne va.
    const conContesto = { sender, contesto: azioniViste, parole: paroleUtente, fontiLette, richiesta, dentroPerimetro: false, chiesta: false, nelFilo: 'segnalazione', chatNelFilo: chatId || '', compito };
    let res = await executeFiloAction(proposal, conContesto);
    if (res.output && res.output.blocked === 'segreto') {
      proposal = await maybeProposeFeedbackAction({ textReply, rawActions, userMessage, segnale, threadHistory: cleanHistory, citaRisposta: false });
      res = proposal ? await executeFiloAction(proposal, conContesto) : { kept: false };
      if (res.output && res.output.blocked === 'segreto') { proposal = null; res = { kept: false }; }
    }
    if (res.kept) {
      const rendered = res.needsConfirm
        ? { ...proposal, _confirm: confermaDaEsito(res) }
        : { ...proposal };
      if (res.output) rendered._output = res.output;
      renderedActions.push(rendered);
      conto.recupero('proposta_segnalazione');
      ContatoriServizio.misura('proposta', 'mostrata');
    }
  }
  // #947 — il documento che la risposta nomina ha il suo bottone anche se il modello non l'ha mostrato con APRI_FILE:
  // «eccolo» senza niente da cliccare è una promessa che dipende dal modello.
  for (const a of fileNominatiDallaRisposta(textReply, renderedActions)) {
    const res = await executeFiloAction(a, { sender, contesto: azioniViste, parole: paroleUtente, fontiLette, richiesta, chatNelFilo: chatId || '', compito });
    if (res && res.kept && res.executed && !res.needsConfirm) {
      renderedActions.push({ ...a, _executed: true, ...(res.output ? { _output: res.output } : {}) });
      conto.recupero('file_aggiunto');
    }
  }
  segnaSalvateNominate(textReply, renderedActions);
  // I segreti letti da fuori che la risposta ripete, con la loro fonte: restano con la frase (#810).
  let lettiRisposta = [];
  try { lettiRisposta = globalThis.SN_URL_EXFIL.lettiNelTesto(textReply, SegretiLetti.tutti()); } catch (_) {}
  const verdetti = await giudicaCollegamenti(T, textReply, fonti);
  const linkDaConfermare = verdetti.linkDaConfermare || [];
  const senzaVerdetto = !!verdetti.senzaVerdetto;
  // #525 — la risposta di Filo raggiunge l'archivio insieme al messaggio che
  // l'ha provocata. `onbActive` marca la chat dell'intervista di benvenuto:
  // quella è SEMPRE una conversazione, qualunque cosa dica il classificatore.
  // Una ripresa dopo l'OK chiusa muta non lascia niente nella conversazione (#1373).
  // L'ora della risposta nell'archivio: le lezioni imparate dopo ci si appendono (#592.5).
  let rispostaTs = '';
  if (chatId && !mutoDopoOk) {
    // `actions`: ciò che è successo, più le azioni fermate (#810). `esiti`: com'è andata ognuna, anche la fallita e quella
    // ferma sulla conferma (#1294, #1130.2). Una conferma data dopo la aggiunge la scheda (FILO_CHAT_NOTE).
    const successe = renderedActions.filter(globalThis.SN_ESITO.successa);
    const cambi = renderedActions.flatMap((x) => (x && Array.isArray(x._cambi) ? x._cambi.map((c) => c.id) : []));
    const pagine = pagineDelTurno(successe);
    const classeLetta = await classeLettaDelCompito(sender, { contesto: azioniViste, fontiLette });
    const dopo = await appendToChatArchive(
      chatId,
      {
        role: 'filo', text: textReply, actions: successe, esiti: renderedActions, classeLetta,
        ...(lettiRisposta.length ? { letti: lettiRisposta } : {}),
        ...(linkDaConfermare.length ? { linkDaConfermare } : {}),
        ...(senzaVerdetto ? { senzaVerdetto } : {}),
        ...(cambi.length ? { cambi } : {}),
        ...(fonti.length ? { fonti } : {}),
        ...(immagini.length ? { immagini } : {}),
        ...(pagine.length ? { pagine } : {}),
        ...(rifiuto.uscita ? { uscitaRifiuto: rifiuto.uscita } : {}),
        ...(inArrivo ? { inArrivo: { versione: inArrivo.versione } } : {}),
      },
      { onboarding: onbActive },
    );
    // Gli esiti di questo turno restano davanti al modello anche dalle altre schede, finché il messaggio è recente.
    const risposta = dopo && Array.isArray(dopo.messages) ? dopo.messages[dopo.messages.length - 1] : null;
    if (risposta && risposta.role === 'filo') {
      TurniVivi.segnaArchiviata(reasoningReqId);
      ContestoFilo.ricordaEsiti(chatId, risposta.ts, { azioni: renderedActions, reasoningDetails });
    }
    if (risposta && risposta.role === 'filo' && typeof risposta.ts === 'string') rispostaTs = risposta.ts;
    // I turni passati non si riscrivono (SPEC-CONTESTO § La richiesta): il giro torna com'era, e con lui il ragionamento.
    if (risposta && risposta.role === 'filo' && !internal && giroReplicabile && filo && filo.haDomanda) {
      const dopoIlGiro = observationsForPrompt(renderedActions.slice(azioniNelGiro));
      ContestoFilo.ricordaGiro(chatId, risposta.ts, {
        messaggi: [...threadMessages.slice(indiceDomanda + 1), ...(giroChiusura || [])].map(conFileNelTetto),
        testo: dopoIlGiro ? `${textReply}\n\n${dopoIlGiro}` : textReply,
        reasoningDetails: giroChiusura ? [] : reasoningDetails,
        azioni: renderedActions,
        seguiti: seguitiNelFilo,
      });
    }
    if (!internal && filo) {
      compattaDaFermo(incognitoTurno, tettiChat);
      RicordiFilo.programma();
      // L'anticipo si misura col turno appena finito dentro il tratto: la stessa regola della soglia e del taglio.
      if (tettiChat) {
        const stima = ultimaStima;
        Compattazione.limiti(incognitoTurno, { tetti: tettiChat })
          .then((l) => (stima > l.anticipo ? Compattazione.compatta({ incognito: incognitoTurno, motivo: 'anticipo', tetti: tettiChat }) : null))
          .catch((e) => console.warn('[Filo] compattazione in anticipo:', e?.message || e));
      }
    }
    // La chat può essere finita mentre Filo stava ancora rispondendo: l'utente
    // ha chiesto qualcosa ed è tornato alla home (o ha chiuso la scheda) prima
    // di leggere. La risposta si salva lo stesso, ma poi la chat va RICHIUSA,
    // altrimenti resta «in corso» col titolo di mezza conversazione e Filo non
    // la ritrova più quando gli si chiede di riprenderla.
    if (dopo && dopo.closedAt) {
      closeAndTriageChat(chatId, { via: 'risposta_tardiva' })
        .then(() => { try { broadcastToTabs({ type: MSG.FILO_CHATS_UPDATED }); } catch (_) {} })
        .catch((e) => console.warn('[Filo] richiusura chat dopo la risposta:', e?.message || e));
    }
  }
  // #524 — chiusura dell'intervista di benvenuto: la sequenza sta in
  // `finishOnboarding`. Se invece l'intervista prosegue, il turno di Filo viene
  // messo da parte per la ripresa.
  let onboardingClosed = false;
  if (onbActive) {
    let after = await FiloMem.getOnboarding();
    if (textReply && textReply !== '(vuoto)') {
      after = Onboarding.appendTurn(after, {
        role: 'filo', text: textReply,
        ...(testoDiAltriNelleAzioni(renderedActions) ? { daFuori: true } : {}),
        ...(renderedActions.some((x) => x && x._output && x._output.sceltaAutonomia) ? { autonomia: true } : {}),
        ...(renderedActions.some((x) => x && x._output && x._output.sceltaContatori) ? { contatori: true } : {}),
        ...(renderedActions.some((x) => x && x._output && x._output.sceltaPrivacy) ? { privacy: true } : {}),
      });
    }
    const tetto = !after.done && Onboarding.shouldForceClose(after);
    if (tetto) after = Onboarding.close(after);
    await saveOnboarding(after, { via: tetto ? 'tetto' : '' });
    await contaScelteIntervista();
    onboardingClosed = !!after.done;
    if (!internal) releaseOnboardingResume();
  }
  // Dopo il turno nessun agente delle lezioni: quello che vale la pena ricordare lo scrive il modello con memoria(scrivi),
  // e la compattazione fa da rete (SPEC-CONTESTO § Le memorie).
  if (onboardingClosed) finishOnboarding();
  // F4 — Feedback autonomo: fire-and-forget, non blocca la risposta all'utente.
  // Se in questo turno abbiamo già proposto la segnalazione all'utente (#360),
  // quella anonima non parte: una sola segnalazione per lo stesso buco. Nemmeno dopo
  // un'azione fermata perché portava fuori un segreto (#810): il «non ho potuto» è voluto.
  const fermata = renderedActions.some((x) => x && x._output && x._output.blocked === 'segreto');
  // Il testo di «Riprova» ripete parole del modello (#3497): non è una lamentela dell'utente.
  if (!fermata && !sitoOsservato && !rifiuto.rifiuto) maybeAutoFeedback({ textReply, rawActions, userMessage: internal && daModello ? '' : userMessage, segnale, sender, proposed: !!proposal || !!inArrivo, chatId }).catch(() => {});
  volo.esito = esitoTurno;
  return {
    text: textReply, actions: renderedActions, model: r.model, provider: r.provider, costEur,
    // L'ora della risposta in archivio: la bolla la prende, e le lezioni imparate dopo la ritrovano (#1835.1).
    ...(rispostaTs ? { ts: rispostaTs } : {}),
    // Note di lavoro e ragionamento strutturato dell'ultimo giro: la scheda li tiene con la
    // conversazione, e il ragionamento torna al modello al turno dopo.
    notes: notes.map((n) => Fonti.nascondi(n).trim()).filter(Boolean), reasoningDetails,
    ...(notaRisposta ? { notaRisposta } : {}),
    ...(fonti.length ? { fonti } : {}),
    ...(immagini.length ? { immagini } : {}),
    ...(senzaRisposta ? { senzaRisposta } : {}),
    ...(lettiRisposta.length ? { letti: lettiRisposta } : {}),
    ...(linkDaConfermare.length ? { linkDaConfermare } : {}),
    ...(keyFallback ? { keyFallback } : {}),
    ...(rifiuto.uscita ? { uscitaRifiuto: rifiuto.uscita } : {}),
    ...(inArrivo ? { inArrivo: { versione: inArrivo.versione } } : {}),
    // Il client lo usa per dire subito che sta preparando la home invece di
    // lasciare la chat muta finché non arriva FILO_ONBOARDING_DONE.
    ...(onboardingClosed ? { onboardingClosed: true } : {}),
    seguitiLetti,
  };
}

module.exports = { chiudiTurno, archiviaGiaFatto, confermaDaEsito, senzaNote };
