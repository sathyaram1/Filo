// La richiesta di un turno della chat (#3520): strumenti e capacità, fotografia del CONTESTO, compattazione prima di ogni
// giro, ricordi e domanda finale. Legge e riempie T, lo stato del turno: le sue regole in turnoChat.js.

const ContestoFilo = require('./contestoFilo');
const Compattazione = require('./compattazioneFilo');
const { ACTIONS, PROMPTS } = globalThis.SN_CONST;
const Fx = globalThis.SN_FX;
const Onboarding = globalThis.SN_ONBOARDING;
const { cancelliDelModello } = require('./broadcast');
const { getEffectiveSettings, buildAttemptChain } = require('./impostazioniEffettive');
const { ricordaLettoInChat, shellDeiComandi } = require('./porteUscita');
const { segnaFonteLetta } = require('./autonomiaFonti');
const { parteFissaChat } = require('./chiamateModello');
const NovitaInArrivo = require('./novitaInArrivo');

// #868 — quanto si aspettano i pezzi vecchi del filo: oltre, il turno parte senza (l'attesa è attrito).
const ATTESA_RICORDI_MS = 2500;

// La shell vera e le regole del livello, solo a modalità terminale accesa (#2986): il livello lo calcola sempre il main,
// le regole servono al modello per scegliere la forma. La shell è quella che eseguirà i comandi, chiesta a chi la dà a
// loro (#2986.1): un ripiego lì vale anche per il prompt.
async function terminaleDelPrompt(settings) {
  if (!settings || !settings.terminal || !settings.terminal.enabled) return null;
  const shell = await shellDeiComandi();
  const C = globalThis.SN_CMD_CLASSIFY;
  return { shell, regole: C && C.regoleInBreve ? C.regoleInBreve(shell) : '' };
}

async function componiRichiesta(T) {
  const {
    userMessage, internal, chatId, onbActive, onbBefore, imageList, cambiP, settingsChat, modelloChat, modelloPrimo, componiFilo,
    nascostiDi, ricordiP, memoriaNascosta, profilo, preferenze, espansioni, sezioniDelTurno, fileList, fileSummaries,
    onboardingText, threadMessages, azioniViste, lettureGettoni, fontiLette, indiceDomanda, giaLetta, gettoniLetti,
    origineImmagini, push, onToolCall, comando, ripresa,
  } = T;

  // Indice COMPATTO delle capacità, sempre in contesto: l'agente sa SE Filo fa una cosa
  // e chiede il dettaglio on-demand con CAPACITA_DETTAGLIO (F2).
  const Caps = globalThis.SN_CAPABILITIES;
  const capacita = Caps ? await comando.passo(async () => Caps.renderIndexForPrompt(await cancelliDelModello()), '') : '';
  const Tools = globalThis.SN_ACTION_TOOLS;
  // Gli stessi per ogni utente, sistema e ruolo: stanno in testa alla richiesta, e un byte diverso rompe la cache da lì.
  const tools = Tools ? Tools.definitions() : null;
  const cambi = await comando.passo(() => cambiP, '');
  T.cambiStimati = Fx.tassiStimatiIn(cambi);
  // SPEC-CONTESTO § La richiesta: il CONTESTO dell'utente si fotografa e resta com'era fino al prossimo taglio del
  // tratto; quello che cambia dopo arriva nella domanda. Il sistema lo sa solo il main process (la pagina non ha
  // `process`): senza, il modello indovina Windows e su un Mac propone PowerShell e percorsi `C:\`.
  let nomeModello = modelloPrimo || modelloChat;
  try {
    const ch = buildAttemptChain(settingsChat || await getEffectiveSettings(), modelloChat, ACTIONS.FILO_CHAT);
    if (ch[0] && ch[0].model) nomeModello = ch[0].model;
  } catch (_) {}
  const TV = globalThis.SN_TRATTO_VIVO;
  const incognitoTurno = require('../shim/storage').inIncognito();
  // Il diario del filo compattato (SPEC-CONTESTO § Tre livelli) sta nel CONTESTO, dopo la memoria.
  const sezioniCon = async () => {
    let diario = '';
    try { diario = memoriaNascosta ? '' : await Compattazione.sezione(incognitoTurno); } catch (e) { console.warn('[Filo] diario del filo non letto:', e?.message || e); }
    let terminale = null;
    try { terminale = await terminaleDelPrompt(await getEffectiveSettings()); } catch (_) {}
    return TV.sezioniUtente({
      sistema: process.platform, capacita, stile: (settingsChat && settingsChat.agentStyle) || '', modelName: nomeModello,
      profilo, preferenze, espansioni, cambi,
      statoSezioni: memoriaNascosta ? sezioniDelTurno.filter((s) => s.chiave !== 'SUGGERIMENTI DELLA HOME') : sezioniDelTurno, files: fileSummaries, filesList: fileList, filo: diario,
      terminale, versione: await NovitaInArrivo.perIlContesto(),
    });
  };
  let sezioniUtente = await comando.passo(sezioniCon, []);
  // L'ultima attesa della preparazione, prima della fotografia: da lì in poi il turno va avanti intero o è un comando.
  const ricordi = await comando.passo(() => comando.ricordi(ricordiP, ATTESA_RICORDI_MS), []);
  // Un comando non porta il filo al modello: fotografarlo o consumarne la coda lo darebbe per mandato.
  if (comando.preso()) T.filo = null;
  // Quando la parte dell'utente è partita l'ultima volta: oltre la durata della cache, a tratto grande, si compatta.
  const fotoPrima = ContestoFilo.ultimaFotografia(incognitoTurno);
  let fotografia = null;
  if (T.filo) {
    fotografia = ContestoFilo.fotografa({
      incognito: incognitoTurno, soloQuesta: memoriaNascosta, sezioni: sezioniUtente, ancora: T.filo.ancora, durata: T.tettiChat && T.tettiChat.cache,
      segna: !!T.filo.haDomanda && !internal,
    });
    // Una fotografia nuova toglie dai messaggi passati le sezioni cambiate di quella prima: ora le ha il CONTESTO.
    if (fotografia.epoca !== T.filo.epoca) {
      try {
        T.filo = await componiFilo(T.tettiChat);
        T.nascostiDellaChat = nascostiDi(T.filo);
      } catch (e) { console.warn('[Filo] tratto non ricomposto dopo la fotografia:', e?.message || e); }
    }
  }
  // Il testo di altri che il CONTESTO mostra, una fonte per sezione, anche di una fotografia di prima (#2293, #2305).
  const dalleSchede = globalThis.SN_URL_EXFIL.testoDeiSitiComeAzione(fotografia
    ? fotografia.daFuori : TV.unisciDaFuori(...sezioniUtente.map((s) => (s && s.daFuori) || [])));
  if (dalleSchede) {
    azioniViste.push(dalleSchede);
    ricordaLettoInChat([dalleSchede]);
  }
  const payloadBase = {
    // Non entra nel prompt (la domanda sta in threadMessages): è la domanda come l'ha scritta l'utente, per la Cronologia AI.
    userMessage: String(userMessage || ''),
    parteUtente: comando.preso() ? '' : fotografia ? fotografia.testo : TV.parteUtente(sezioniUtente, { ts: new Date().toISOString() }),
    onboarding: onboardingText,
    onboardingTurns: onbActive ? Onboarding.userTurns(onbBefore) : 0,
    onboardingMax: Onboarding ? Onboarding.MAX_EXCHANGES : 0,
    onboardingRifatta: onbActive && onbBefore.rifatta === true,
    memoriaNascosta,
    ...(T.filo ? { filoTratto: T.filo.messaggi, indiceDomanda, chatCorrente: chatId, chatNuova: T.filo.nuova } : {}),
  };
  // SPEC-CONTESTO § La compattazione: prima di ogni richiesta, anche a metà di un giro di strumenti. Oltre la soglia (o
  // fermo oltre la durata della cache, a tratto grande) il pezzo più vecchio del tratto diventa righe delle ore e la parte
  // dell'utente si rifotografa; oltre il listino, dopo, escono gli esiti dei turni passati; se non basta la richiesta parte
  // e la Cronologia AI lo segna. Il testo dell'utente non si taglia.
  const LC = globalThis.SN_FILO_COMPATTAZIONE;
  let compattazioniNelTurno = 0;
  T.ultimaStima = 0;
  let limitiDelTurno = null;
  const ricomponi = async () => {
    T.filo = await componiFilo(T.tettiChat);
    sezioniUtente = await sezioniCon();
    fotografia = ContestoFilo.fotografa({
      incognito: incognitoTurno, soloQuesta: memoriaNascosta, sezioni: sezioniUtente, ancora: T.filo.ancora, durata: T.tettiChat && T.tettiChat.cache,
      segna: !!T.filo.haDomanda && !internal,
    });
    if (fotografia.epoca !== T.filo.epoca) T.filo = await componiFilo(T.tettiChat);
    payloadBase.parteUtente = fotografia.testo;
    payloadBase.filoTratto = T.filo.messaggi;
    T.nascostiDellaChat = nascostiDi(T.filo);
  };
  const stimaRichiesta = async () => {
    const FC = globalThis.SN_FILO_CONTESTO;
    try { return Math.ceil((await T.caratteriRichiesta()) / FC.CARATTERI_PER_TOKEN); } catch (_) { return 0; }
  };
  const compattaSeServe = async (round) => {
    if (!T.filo || !T.tettiChat) return;
    let token = await stimaRichiesta();
    // Dopo un riavvio non c'è una richiesta precedente in memoria: la pausa si misura dall'ultimo messaggio del filo.
    const ultimoUso = round !== 1 ? null : (fotoPrima ? fotoPrima.usata : LC.ultimaAttivita(T.filo.tutti, { chat: chatId }));
    // La parte della richiesta che non è tratto né domanda (strumenti, parte fissa, CONTESTO), misurata al primo giro, e
    // il peso dei turni: la soglia vera, il grezzo che resta e l'anticipo vengono da lì (SN_FILO_COMPATTAZIONE.limiti).
    // Il tratto «grande» si misura come lo misura il timer da fermo: le due strade decidono sullo stesso numero.
    if (round === 1) {
      try {
        const fissi = parteFissaChat(tools, payloadBase.parteUtente);
        // Senza memoria né diario non è la misura delle altre chat.
        if (!memoriaNascosta) Compattazione.segnaBase(incognitoTurno, fissi);
        // Una parte fissa più grossa di quella prevista stringe il tratto subito: il tetto vale per la richiesta intera.
        T.tettiChat = { ...T.tettiChat, fissi };
        if (T.filo.token > globalThis.SN_FILO_CONTESTO.tettoDelTratto(T.tettiChat.token, fissi)) {
          await ricomponi();
          token = await stimaRichiesta();
        }
      } catch (e) { console.warn('[Filo] parte fissa non misurata:', e?.message || e); }
      try { limitiDelTurno = await Compattazione.limiti(incognitoTurno, { tetti: T.tettiChat }); } catch (_) { limitiDelTurno = null; }
    }
    const l = limitiDelTurno || {};
    // L'intervista rifatta il filo che si compatterebbe non ce l'ha davanti: farebbe aspettare la risposta per niente.
    const motivo = memoriaNascosta ? '' : LC.motivo({
      token, soglia: T.tettiChat.soglia, base: l.base, turno: l.turno, tokenTratto: ultimoUso != null ? l.tokenTratto || 0 : 0,
      ultimoUso, cacheMs: ContestoFilo.durataMs(T.tettiChat.cache),
    });
    // Una compattazione dura secondi: un comando non li aspetta, la fa il turno dopo.
    if (motivo && round === 1 && await comando.arriva()) return;
    if (motivo && compattazioniNelTurno < 2) {
      compattazioniNelTurno++;
      let r = null;
      try { r = await Compattazione.compatta({ incognito: incognitoTurno, motivo, tetti: T.tettiChat }); } catch (e) { console.warn('[Filo] compattazione:', e?.message || e); }
      if (r && r.fatto) {
        try { await ricomponi(); } catch (e) { console.warn('[Filo] tratto non ricomposto dopo la compattazione:', e?.message || e); }
        token = await stimaRichiesta();
      }
    }
    if (token > LC.LISTINO && !T.senzaEsitiVecchi) {
      T.senzaEsitiVecchi = true;
      try { await ricomponi(); } catch (e) { console.warn('[Filo] tratto non ricomposto senza esiti:', e?.message || e); }
      token = await stimaRichiesta();
    }
    T.ultimaStima = token;
    if (token > LC.LISTINO) {
      payloadBase.oltreListino = token;
      console.warn(`[Filo] richiesta della chat oltre il listino anche dopo la compattazione: circa ${token} token`);
    } else delete payloadBase.oltreListino;
  };

  // Le letture delle schede lasciate nel messaggio restano col turno: nei turni dopo il modello le ritrova come le sue.
  const renderedActions = ripresa ? ripresa.renderedActions : [...lettureGettoni];
  // I pezzi vecchi ripescati entrano nella domanda, e il blocco di attività lo dice come una ricerca (#868).
  if (ricordi.length) {
    const a = globalThis.SN_FILO_CONTESTO.ricordoComeAzione(ricordi);
    if (onToolCall) onToolCall({ name: a.type, id: a._callId });
    push('filo:action', { kind: 'done', action: a, kept: true, executed: true });
    renderedActions.push(a);
    azioniViste.push(a);
    ricordaLettoInChat([a]);
    await segnaFonteLetta(chatId, fontiLette, a);
  }
  // La domanda come la rende il tratto dei turni dopo (SPEC-CONTESTO: il tratto cresce solo in coda): le sezioni del
  // CONTESTO cambiate, i ricordi e le note sulle immagini si fissano qui, nel messaggio dell'utente; l'intervista vale
  // solo per questo turno.
  if (T.filo && T.filo.haDomanda && !internal) {
    const resa = T.filo.domanda({
      stato: fotografia ? fotografia.cambiate : '', epoca: fotografia ? fotografia.epoca : T.filo.epoca,
      onboarding: onbActive ? PROMPTS.filoChatOnboarding({ onboarding: onboardingText, onboardingTurns: payloadBase.onboardingTurns, onboardingMax: payloadBase.onboardingMax, onboardingRifatta: payloadBase.onboardingRifatta, memoriaNascosta: payloadBase.memoriaNascosta }) : '',
      ricordi, dopo: [origineImmagini, gettoniLetti, giaLetta], immagini: imageList,
    });
    if (resa) threadMessages[indiceDomanda] = resa;
  } else if (threadMessages[indiceDomanda]) {
    // Una domanda che il filo non ha (senza chat, la ripresa dopo l'OK): i ricordi le stanno in testa lo stesso, e gli
    // esiti cambiati dopo un turno passato si leggono senza consumarli, li fissa la domanda dopo (#1562.1).
    const testa = [T.filo && T.filo.tardive, ricordi.length ? globalThis.SN_FILO_CONTESTO.rendiRicordi(ricordi) : ''].filter(Boolean).join('\n\n');
    const d = threadMessages[indiceDomanda];
    if (testa) {
      threadMessages[indiceDomanda] = typeof d.content === 'string'
        ? { ...d, content: `${testa}\n\n${d.content}` }
        : { ...d, content: [{ type: 'text', text: testa }, ...d.content] };
    }
  }
  if (ripresa) threadMessages.push(...ripresa.messaggi);

  Object.assign(T, { Tools, tools, nomeModello, incognitoTurno, payloadBase, stimaRichiesta, compattaSeServe, renderedActions });
}

module.exports = { componiRichiesta };
