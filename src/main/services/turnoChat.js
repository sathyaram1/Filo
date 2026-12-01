// Il turno della chat con Filo: handleFiloChat lo apre e chiama i pezzi in ordine (#3520). Libreria nata da handlers.js:
// niente registrazioni di messaggi qui. I pezzi si parlano solo con T, lo stato del turno: un nome che cambia a turno in
// corso si legge e si scrive come `T.nome`, mai estratto in una costante; gli altri si estraggono in testa al pezzo.

const GiroAzioni = require('./giroAzioni');
const Corsia = require('./corsiaVeloce');
const Compattazione = require('./compattazioneFilo');
const { ACTIONS } = globalThis.SN_CONST;
const { TURNO_MUTO } = require('./contatori');
const FiloMem = globalThis.SN_FILO_MEMORY;
const Onboarding = globalThis.SN_ONBOARDING;
const { Schermo, unUsoContato, contaSe } = require('./handlersComuni');
const { chiaveSchermo } = require('./porteUscita');
const LavoroFuori = require('./altreApp/lavoroFuori');
const { lettureDeiGettoni } = require('./osservazioniPerModello');
const {
  archiviaDomanda, citazioneDelMessaggio, affidaChat, archiviaAperturaAccoglienza, archiviaCongedoAccoglienza,
} = require('./archivioChat');
const { saveOnboarding, finishOnboarding } = require('./intervista');
const SeguitiInAttesa = require('./seguitiInAttesa');
const TurniVivi = require('./turniVivi');
const {
  turnoAccoglienzaInVolo, claimOnboardingResume, releaseOnboardingResume, registraTurno, togliTurno, fermaFiloChat,
  seguitoFiloChat,
} = require('./turniInCorso');
const FamiglieChieste = require('./famiglieChieste');
const ComandoSubito = require('./comandoSubito');
const Bozza = require('./bozzaChat');
const { preparaContesto } = require('./turnoContesto');
const { componiRichiesta } = require('./turnoRichiesta');
const { misuraFinestra, finestreDeiModelli } = require('./turnoFinestra');
const { eseguiGiri } = require('./turnoGiro');
const { chiudiTurno } = require('./turnoChiusura');

// Le pagine che il turno ha mostrato (#2385): codice e stato del turno si salvano col messaggio, che le riapre.
function pagineDelTurno(azioni) {
  const ids = (Array.isArray(azioni) ? azioni : [])
    .filter((a) => a && String(a.type || '').toUpperCase() === 'MOSTRA_PAGINA' && a._output && a._output.pagina)
    .map((a) => a._output.pagina.id);
  return ids.length ? require('./portaPagine').daSalvare(ids) : [];
}

async function handleFiloChat(richiesta) {
  const reqId = richiesta && richiesta.reasoningReqId;
  // I contatori del turno (#1463): l'esito lo scrive il turno quando lo sa; un turno senza esito (il congedo
  // dell'intervista, che non chiama il modello) non si conta.
  const conto = contaSe('turnoChat', ACTIONS.FILO_CHAT) || TURNO_MUTO;
  const wc = richiesta && richiesta.sender && richiesta.sender.wc;
  const volo = { accoglienza: false, turno: registraTurno(reqId, wc), conto, esito: '' };
  // #782 — il compito che agisce nelle altre applicazioni: un messaggio dell'utente ne apre uno nuovo, un seguito lo continua.
  volo.fuori = LavoroFuori.turno(LavoroFuori.chiaveDi({ chatId: richiesta && richiesta.chatId, sender: richiesta && richiesta.sender }), {
    nuovo: !(richiesta && richiesta.internal),
    // Fermato dalla striscia: la scheda chiude il filo come col suo quadrato, che poi rimanda lo stesso stop.
    ferma: () => {
      fermaFiloChat(reqId, wc);
      try { if (wc && !wc.isDestroyed()) wc.send('filo:action', { reqId, kind: 'fermato' }); } catch (_) {}
    },
  });
  const scheda = SeguitiInAttesa.idScheda(wc);
  SeguitiInAttesa.turnoDellaScheda(scheda, 1);
  try {
    // Un messaggio è un uso solo per le stime di costo, anche con più giri di strumenti (#819).
    const Costi = global.SN_COSTS;
    const turno = async () => {
      const r = await turnoFiloChat(richiesta, volo);
      return volo.ripresa ? turnoFiloChat(richiesta, volo) : r;
    };
    const r = await unUsoContato(ACTIONS.FILO_CHAT, () => (Costi && Costi.unUso ? Costi.unUso(ACTIONS.FILO_CHAT, turno) : turno()));
    const fuori = volo.fuori.esito();
    return fuori && r && typeof r === 'object' ? { ...r, fuori } : r;
  } catch (e) {
    volo.esito = 'errore';
    try { const fuori = volo.fuori.esito(); if (fuori && e && typeof e === 'object') e.fuori = fuori; } catch (_) {}
    throw e;
  } finally {
    volo.fuori.fine();
    try { conto.fine(volo.esito); } catch (_) {}
    if (volo.accoglienza) turnoAccoglienzaInVolo(-1);
    togliTurno(reqId, volo.turno);
    SeguitiInAttesa.turnoDellaScheda(scheda, -1);
  }
}

// `daModello`: il messaggio l'ha scritto un modello (un suggerimento della home), anche se parte dalla casella dell'utente.
async function turnoFiloChat({ userMessage, threadHistory, image, images, reasoningReqId = null, internal = false, dopoOk = null, daModello = false, daFuori = false, chatId = null, inVista = null, rispostaA = null, schede = null, sender = null, osservata = '', osservataDove = '' }, volo) {
  const inizioTurno = Date.now();
  // #3269 — il comando della corsia è partito senza preparazione e non ha chiuso il turno: si riparte da ciò che ha fatto.
  const ripresa = volo.ripresa || null;
  // #2876 — il testo nuovo di una scheda osservata: l'hanno scritto altri. Non è voce dell'utente (parole, domanda di
  // adesso, lezioni, segnalazioni) e sporca il compito da subito, come una lettura di pagina.
  const sitoOsservato = !internal && typeof osservata === 'string' ? osservata.trim().slice(0, 200) : '';
  // #2984 — in un'app di messaggi, chi l'ha scritto e in quale chat.
  const doveOsservato = sitoOsservato && typeof osservataDove === 'string' ? osservataDove.trim().slice(0, 300) : '';
  if (sitoOsservato) daModello = true;
  // Il messaggio di una pagina nella chat (#2385) l'ha scritto il suo codice: vale come quello di un modello, mai come
  // parole dell'utente. Arriva già imbustato dalla porta (SN_PAGINE_BOLLE.perIlModello).
  const daUnaPagina = dallaPagina === true && !internal;
  if (daUnaPagina) daModello = true;
  const turnoDellUtente = !internal && !daModello;
  // #2085 — le schede lasciate nel campo: valgono solo quelle il cui gettone è ancora nel testo.
  const gettoni = internal || !globalThis.SN_SCHEDE_IN_CHAT ? []
    : globalThis.SN_SCHEDE_IN_CHAT.allinea(String(userMessage || ''), schede).filter(Boolean);
  const lettiDaiGettoni = gettoni.length ? lettureDeiGettoni(gettoni, sender) : Promise.resolve([]);
  Compattazione.programmaFermo(null);
  // Un messaggio vero dell'utente è una richiesta nuova: le finestre guardate prima tornano a chiedere (#778).
  if (!internal) Schermo.nuovoTurno(chiaveSchermo(sender));
  await FiloMem.touchSession();
  // #524 — l'intervista di benvenuto si legge PRIMA di qualsiasi altra cosa,
  // perché la parola di stop deve funzionare anche quando il resto non
  // funziona: nessuna chiamata al modello, nessuna rete. Vedi
  // `SN_ONBOARDING.isExitRequest`.
  let onbBefore = Onboarding ? await FiloMem.getOnboarding() : { done: true };
  // L'intervista comincia col benvenuto di Filo: un messaggio scritto prima (senza crediti) non ne è una risposta, e
  // metterlo nella conversazione la faceva ripartire da lì, senza che Filo si presentasse mai.
  // Il turno è dell'intervista solo se arriva dalla sua conversazione: rifatta con altre chat aperte, quello che si
  // scrive lì resta di quelle chat, «stop» compreso (#1297).
  const onbActive = !!(Onboarding && !onbBefore.done && onbBefore.thread.length > 0)
    && (!chatId || chatId === Onboarding.chatId(onbBefore));
  if (onbActive) { volo.accoglienza = true; turnoAccoglienzaInVolo(1); }
  const imageList = (Array.isArray(images) && images.length) ? images : (image ? [image] : []);

  // #525 — la chat si scrive su disco ADESSO, non alla chiusura: se l'app
  // muore a metà discussione, la discussione c'è lo stesso. I turni interni
  // (i nudge di prosecuzione automatica) non sono parole dell'utente e non
  // entrano nell'archivio, come non entrano nell'intervista. Durante
  // l'intervista di benvenuto, prima del primo messaggio dell'utente va
  // archiviata la domanda con cui Filo l'ha aperta: è per questo che il
  // salvataggio sta qui sotto e non in cima, dove lo stato dell'intervista
  // non si era ancora letto.
  const citazione = internal ? { ref: null, citata: null } : await citazioneDelMessaggio(rispostaA, chatId);
  if (chatId && !internal) {
    // Da adesso questa chat è di questa scheda: quando la scheda sparisce, la
    // chat è finita (vedi `affidaChat`). L'intervista di benvenuto fa
    // eccezione, come già fa la pagina: chiusa a metà non è finita, riprende
    // dov'era alla prossima apertura, e classificarla adesso vorrebbe dire
    // pagare un titolo a ogni ricaricamento per una conversazione in corso.
    if (sender && sender.wc && !onbActive) affidaChat(chatId, sender.wc);
    if (onbActive) await archiviaAperturaAccoglienza(chatId, onbBefore);
    if (!ripresa) await archiviaDomanda(chatId, {
      testo: userMessage, immagini: imageList, daModello, ref: citazione.ref, schede: gettoni, osservata: sitoOsservato, osservataDove: doveOsservato,
    }, { onboarding: onbActive });
  }
  // La conversazione dell'intervista viene tenuta da parte mano a mano: è così
  // che chi chiude la finestra a metà la ritrova dov'era. I turni interni (i
  // nudge di prosecuzione automatica) non sono parole dell'utente e non entrano;
  // lo stesso messaggio ripetuto di fila non è un turno nuovo (appendTurn).
  // Il messaggio porta testo che l'utente non ha scritto lui: incollato o trascinato (lo dice la scheda), un'immagine,
  // il suggerimento di un modello.
  const messaggioDaFuori = !internal && (daFuori === true || daModello === true
    || (Array.isArray(images) && images.length > 0) || !!image);
  if (onbActive && !internal && String(userMessage || '').trim()) {
    onbBefore = await saveOnboarding(
      Onboarding.appendTurn(onbBefore, { role: 'user', text: String(userMessage), ...(messaggioDaFuori ? { daFuori: true } : {}) }),
    );
  }
  // «Riprendi» toglie il segno dello stop: da qui il turno è di nuovo in corso, e se la scheda muore riparte come gli altri.
  if (onbActive && internal && onbBefore && onbBefore.fermato) onbBefore = await saveOnboarding(Onboarding.togliFermato(onbBefore));
  // Da qui lo stop si scrive nell'intervista quando si preme; uno arrivato mentre il messaggio entrava si scrive adesso.
  const turno = volo.turno;
  const conto = volo.conto || TURNO_MUTO;
  if (onbActive) {
    turno.accoglienza = true;
    if (turno.fermato) onbBefore = await saveOnboarding(Onboarding.segnaFermato(onbBefore));
  }
  // #1376 — la corsia veloce legge il messaggio mentre il turno si prepara, solo quando lo dice la sua regola. Con lei
  // parte il vettore del messaggio; se la bozza era già questa, tutti e due sono già pronti (#3271).
  const soloParole = Corsia.parte({ turnoDellUtente, messaggioDaFuori, accoglienza: onbActive, gettoni, citazione });
  const scheda = sender && sender.wc;
  const { corsia, vettore } = turno.ctrl && soloParole && !ripresa
    ? Bozza.delTurno(scheda, userMessage, { signal: turno.ctrl.signal }) : { corsia: null, vettore: null };
  if (!corsia && turnoDellUtente && !ripresa) Bozza.scarta(scheda);
  const comando = ComandoSubito.crea(corsia);
  const famiglie = ripresa ? ripresa.famiglie : FamiglieChieste.crea({
    messaggio: userMessage, corsia, soloParole, signal: turno.ctrl && turno.ctrl.signal, avvia: Corsia.avvia,
  });
  if (onbActive && !internal && Onboarding.isExitRequest(onbBefore, userMessage)) {
    turno.chiuso = true;
    // «basta così» chiude qui, senza chiedere niente a nessuno. Il congedo è un
    // testo fisso — l'unica risposta che si può garantire anche senza modello.
    // Un «no grazie» invece NON passa di qui: rifiuta la proposta che Filo ha
    // appena fatto, e a quella risponde il modello (vedi `isExitRequest`).
    const bye = Onboarding.CLOSING_MESSAGE;
    const closed = Onboarding.close(Onboarding.appendTurn(onbBefore, { role: 'filo', text: bye, congedo: true }));
    await saveOnboarding(closed, { via: 'uscita' });
    // Il congedo è l'ultima cosa che l'utente legge dell'accoglienza: finisce
    // in archivio come ogni altra battuta. Questo turno esce di qui e non
    // passa dal salvataggio della risposta più in basso.
    const congedoTs = await archiviaCongedoAccoglienza(chatId, bye);
    releaseOnboardingResume();
    finishOnboarding();
    return { text: bye, actions: [], onboardingClosed: true, ...(congedoTs ? { ts: congedoTs } : {}) };
  }

  const T = {
    userMessage, threadHistory, reasoningReqId, internal, dopoOk, daModello, daFuori, chatId, inVista, sender,
    sitoOsservato, doveOsservato, turnoDellUtente, onbActive, onbBefore, imageList, citazione, messaggioDaFuori, lettiDaiGettoni,
    volo, turno, conto, corsia, vettore, comando, famiglie, ripresa, inizioTurno,
    // La risposta dell'ultimo giro, per la finestra del modello che l'ha servito.
    r: null,
  };
  await preparaContesto(T);

  // Reasoning in diretta: se il client ha aperto un canale, i thought summary arrivano alla
  // scheda mano a mano. Se il modello non ne dà, restano le frasi indicative.
  const wc = sender?.wc || null;
  const canPush = reasoningReqId && wc && !wc.isDestroyed?.();
  const push = (channel, payload) => {
    if (!canPush) return;
    TurniVivi.manda(reasoningReqId, wc, channel, payload);
  };
  const onReasoning = canPush ? (text) => push('filo:reasoning', { text }) : null;
  // La risposta scorre in diretta: alla scheda arrivano i delta, o il reset dopo un ripiego.
  // Coi cambi di riserva la scheda, che risolve i marker mentre il testo scorre, mette la stessa nota del main (#1260):
  // le arrivano i tassi letti, perché la nota va solo ai conti che li usano (#1801.1).
  T.cambiStimati = [];
  // Come la conversazione scrive «1,879» (domande, risposte, letture): il conto che lo copia lo legge così (#1801.3).
  T.numeriScritti = [];
  // Quello che il giro in corso ha già mostrato: fermato a metà, resta nella bolla e quindi nell'archivio (#868.13).
  T.scrittoNelGiro = '';
  const onText = canPush ? (payload) => {
    if (payload && payload.reset) T.scrittoNelGiro = '';
    else if (payload && typeof payload.delta === 'string') T.scrittoNelGiro += payload.delta;
    push('filo:answer', {
      ...payload,
      ...(T.cambiStimati.length ? { cambiStimati: T.cambiStimati } : {}),
      ...(T.numeriScritti.length ? { numeriScritti: T.numeriScritti } : {}),
    });
  } : null;
  // Il nome dell'azione arriva prima degli argomenti: la scheda dice subito «Cerco sul web…».
  const idChiamate = ripresa ? ripresa.idChiamate : GiroAzioni.idDelleChiamate();
  const onToolCall = canPush
    ? (c) => push('filo:action', { kind: 'start', type: String(c.name || '').toUpperCase(), callId: idChiamate.id(c.id) })
    : null;
  Object.assign(T, { canPush, push, onReasoning, onText, onToolCall, idChiamate });

  await componiRichiesta(T);
  misuraFinestra(T);
  await eseguiGiri(T);
  if (T.riparti) return null;
  return chiudiTurno(T);
}

module.exports = {
  claimOnboardingResume,
  releaseOnboardingResume,
  fermaFiloChat,
  seguitoFiloChat,
  finestreDeiModelli,
  handleFiloChat,
};
