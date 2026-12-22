// La preparazione del contesto di un turno della chat (#3520): il tratto del filo coi suoi tetti, memoria e stato, le fonti
// lette, il compito, e i messaggi fino alla domanda. Legge e riempie T, lo stato del turno: le sue regole in turnoChat.js.

const Defaults = require('./defaultsStore');
const PageRead = require('./pageRead');
const GiroAzioni = require('./giroAzioni');
const ContestoFilo = require('./contestoFilo');
const RicordiFilo = require('./ricordiFilo');
const { SN_CONST } = globalThis;
const { ACTIONS } = SN_CONST;
const RispostaA = globalThis.SN_RISPOSTA_A;        // #1620 — la risposta di Filo che un messaggio cita
const Fx = globalThis.SN_FX;
const FiloState = globalThis.SN_FILO_STATE;
const Onboarding = globalThis.SN_ONBOARDING;
const { contaSe, winOf } = require('./handlersComuni');
const { getEffectiveSettings, modelForAction } = require('./impostazioniEffettive');
const { ricordaLettoInChat } = require('./porteUscita');
const { fontiDellaChat, segnaFonteLetta, segnaFonte, LETTURE_DI_UNA_NUOVA } = require('./autonomiaFonti');
const PerimetroCompiti = require('./perimetroCompiti');
const {
  notaDeiGettoni, observationsForPrompt, interruptedActionsForPrompt, toolResultText, editorFileSummariesList,
} = require('./osservazioniPerModello');
const EsitiAPagine = require('./esitiAPagine');
const {
  noteProvenienzaImmagini, ricordaOrigineInChat, origineGiaLettaInChat, memoriaPerModello, baseDellaChat,
} = require('./chiamateModello');
const { finestreDeiModelli, modelliSenzaFoto } = require('./turnoFinestra');

const LETTURE_COL_TETTO_DELL_EDITOR = new Set(['LEGGI_FILE', 'LEGGI_DOCUMENTO']);

async function preparaContesto(T) {
  const {
    userMessage, threadHistory, internal, dopoOk, daModello, daFuori, chatId, inVista, sender, sitoOsservato, doveOsservato,
    onbActive, onbBefore, imageList, citazione, messaggioDaFuori, lettiDaiGettoni, comando, ripresa,
  } = T;

  // I cambi partono subito, in parallelo al resto del contesto: una volta al
  // giorno vanno presi in rete, e non devono sommarsi all'attesa (#724.1).
  const cambiP = Fx.get().then((fx) => Fx.formatForPrompt(fx)).catch(() => '');
  const cleanHistory = Array.isArray(threadHistory) ? threadHistory.slice(-20) : [];
  // #868 — il modello ha davanti il filo, non la sola scheda: gli ultimi giorni di conversazioni di ogni scheda, con
  // le ore, entro i due tetti. Quello che la scheda ha e il filo no (un turno interrotto, una ripresa) viene dopo.
  // Se il filo non si legge, si risponde con la conversazione della scheda come prima.
  let filo = null;
  T.tettiChat = null;
  let settingsChat = null;
  let modelloChat = '';
  // Il primo modello della catena e il tetto della risposta: con la finestra del modello misurano una rilettura (#868.7).
  let modelloPrimo = '';
  let tettoRispostaChat = 0;
  T.fotoNelTratto = true;
  // Oltre il listino anche dopo la compattazione, gli esiti dei turni passati escono e restano fuori per il turno.
  T.senzaEsitiVecchi = false;
  // Un esito oltre il tetto arriva a pagine in ogni strada che lo manda al modello, turni passati compresi, col sospetto
  // più alto delle azioni da cui nasce (SPEC-CONTESTO § Gli esiti degli strumenti).
  const esitoNelTetto = (testo, azioni) => {
    const lista = (Array.isArray(azioni) ? azioni : [azioni]).filter(Boolean);
    if (!lista.length || lista.every((a) => String(a.type || '').toUpperCase() === 'LEGGI_ESITO')) return testo;
    let fonte = null;
    for (const a of lista) {
      let f = null;
      try { f = globalThis.SN_ACTION_LEVELS.fonteDi(a); } catch (_) { f = null; }
      if (f && (!fonte || Number(f.classe) > Number(fonte.classe))) fonte = f;
    }
    let incognito = false;
    try { incognito = !!require('../shim/storage').inIncognito(); } catch (_) {}
    return EsitiAPagine.nelTetto(testo, { tetto: T.tettiChat ? T.tettiChat.esito : undefined, fonte, tipo: lista[0].type, incognito });
  };
  // Un file dell'Editor o un documento dal disco ha il tetto della chat dell'Editor (#1475.1, #2885): nel suo turno non si
  // impagina col tetto di un esito, lo tiene nella finestra la ripartizione delle letture (#1596.1). Nel giro ricordato per
  // i turni dopo, sì (`fileInteri`).
  const fileInteri = new Map();
  const testoDellEsito = (x, giro) => {
    const testo = toolResultText(x, giro);
    if (!LETTURE_COL_TETTO_DELL_EDITOR.has(String((x.action && x.action.type) || '').toUpperCase())) return esitoNelTetto(testo, x.rendered || x.action);
    fileInteri.set(GiroAzioni.perIlModello(x.action), x.rendered || x.action);
    return testo;
  };
  const conFileNelTetto = (m) => (m && m.role === 'tool' && fileInteri.has(m.tool_call_id)
    ? { ...m, content: esitoNelTetto(m.content, fileInteri.get(m.tool_call_id)) } : m);
  // Gli esiti di più azioni scritti insieme: il tetto vale per ognuno. Sotto il tetto il blocco resta quello di sempre.
  const esitiNelTetto = (azioni) => {
    const testo = observationsForPrompt(azioni);
    const tetto = T.tettiChat ? T.tettiChat.esito : undefined;
    if (!Array.isArray(azioni) || azioni.length < 2 || globalThis.SN_FILO_CONTESTO.pagineDellEsito(testo, tetto).length <= 1) {
      return esitoNelTetto(testo, azioni);
    }
    return azioni.map((a) => esitoNelTetto(observationsForPrompt([a]), a)).filter((t) => String(t || '').trim()).join('\n\n');
  };
  // #2536 — nell'intervista rifatta conta solo quello che l'utente dice lì: la memoria e le conversazioni di prima che il
  // modello vedeva le citava, gliele attribuiva o le ricopiava nel profilo, anche col divieto scritto. Una decisione sola
  // per tutto quello che Filo sa già di lui: memoria, altre chat, diario, suggerimenti della home (#2536.2), e la frase che
  // dice al modello che c'è ma è fuori. Fuori dall'intervista torna intero.
  const memoriaNascosta = onbActive && onbBefore.rifatta === true;
  const componiFilo = (tetti) => ContestoFilo.componi({
    soloQuesta: memoriaNascosta,
    chatId, inVista, userMessage: internal ? null : String(userMessage || ''), storia: threadHistory, tetti,
    osserva: esitiNelTetto,
    immagini: T.fotoNelTratto && !modelliSenzaFoto.has(modelloChat), senzaEsiti: T.senzaEsitiVecchi, impostazioni: settingsChat,
  });
  try {
    settingsChat = await getEffectiveSettings();
    T.tettiChat = globalThis.SN_FILO_CONTESTO.tetti(settingsChat.contestoFilo, Defaults.get().contestoFilo);
    try { modelloChat = String(modelForAction(settingsChat, ACTIONS.FILO_CHAT) || ''); } catch (_) {}
    try {
      const primo = SN_CONST.parseModelRefs(modelloChat)[0];
      const voce = primo ? globalThis.SN_STIMA_COSTO.voceDi(primo, settingsChat.modelRegistry || {}) : null;
      modelloPrimo = voce ? voce.model : '';
      const LR = globalThis.SN_LUNGHEZZA_RISPOSTE;
      tettoRispostaChat = (LR && LR.perAzione(ACTIONS.FILO_CHAT, settingsChat.lunghezzaRisposte, Defaults.get().lunghezzaRisposte)) || 0;
    } catch (_) {}
    const finestra = finestreDeiModelli.get(modelloChat);
    if (finestra != null && finestra < T.tettiChat.token) {
      T.tettiChat = { ...T.tettiChat, token: finestra };
      contaSe('adattamento', ACTIONS.FILO_CHAT, modelloPrimo, 'finestra_piccola');
    }
    // Il tetto vale per la richiesta intera: il tratto lascia il posto alla parte fissa (#2473.1).
    try { T.tettiChat = { ...T.tettiChat, fissi: baseDellaChat(require('../shim/storage').inIncognito()) }; } catch (_) {}
    filo = await comando.passo(() => componiFilo(T.tettiChat), null);
  } catch (e) { console.warn('[Filo] tratto del filo non letto, rispondo con la sola scheda:', e?.message || e); }
  const codaScheda = filo && chatId ? filo.coda : cleanHistory;
  const vistiDalFilo = filo ? filo.visti : [];
  // La parte della conversazione di questa scheda che il modello non ha davanti: la ricerca la trova (#868).
  const nascostiDi = (f) => {
    if (!f || !chatId) return [];
    const davanti = new Set(f.visti.map((m) => globalThis.SN_FILO_CONTESTO.chiave(m)));
    return f.tutti.filter((m) => m.chat === chatId && !davanti.has(globalThis.SN_FILO_CONTESTO.chiave(m)));
  };
  T.nascostiDellaChat = nascostiDi(filo);
  // I pezzi vecchi si cercano mentre si prepara il resto (memorie, stato, file): arrivano in coda, prima della domanda.
  // Quelli che il modello ha già davanti, ripescati da un turno prima o riletti per intero, non tornano (#868.1).
  const cercaRicordi = (f) => RicordiFilo.cerca(String(userMessage || ''), {
    vecchi: f.vecchi,
    davanti: f.visti,
    esiti: [...f.azioni, ...codaScheda.flatMap((m) => (m && Array.isArray(m.actions) ? m.actions : []))],
  });
  const ricordiP = filo && !internal && !onbActive && !ripresa && !comando.preso() && RicordiFilo
    ? comando.cerca(() => cercaRicordi(filo)).catch(() => [])
    : Promise.resolve([]);
  // #592.2 — nell'intervista di benvenuto lo stile proposto si imposta senza riquadro finché nella conversazione non
  // è entrato testo di altri; quello letto dalle azioni lo guarda executeFiloAction.
  const accoglienza = onbActive && !messaggioDaFuori && !Onboarding.haTestoDiAltri(onbBefore)
    && ![...cleanHistory, ...vistiDalFilo, ...codaScheda].some((m) => m && (m.daFuori === true || m.daModello === true || (typeof m.esterno === 'string' && !!m.esterno)));
  const { profilo, preferenze, espansioni } = memoriaNascosta ? {} : await comando.passo(() => memoriaPerModello(), {});
  // Nel benvenuto delle schede aperte arriva solo il sito: un titolo scritto da una pagina non detta lo stile (#1297).
  const { state: statoDelTurno, stateText, sezioniChat: sezioniDelTurno, attese: attesePrimaDelModello } = await comando.passo(() => FiloState.assemble({
    creditiFreschi: true, soloSiti: onbActive, finestra: winOf(sender)?.id ?? null, schedaChat: sender?.tab?.id ?? null,
  }), { state: null, stateText: '', sezioniChat: [], attese: {} });
  // I numeri delle schede che il modello vede valgono per tutto il turno: CHIUDI_SCHEDE li legge da qui (#413).
  const schedeViste = ((statoDelTurno && statoDelTurno.tabs) || []).map((t) => t.id);
  // #379.5 — i file dell'editor entrano nel contesto come RIASSUNTI (uno per
  // file), non come testo integrale: economico e sempre presente. Filo, se serve,
  // chiede il contenuto completo di un file con l'azione LEGGI_FILE.
  const fileList = await comando.passo(() => editorFileSummariesList(), []);
  let fileSummaries = '';
  try { fileSummaries = globalThis.SN_EDITOR_SUMMARY ? globalThis.SN_EDITOR_SUMMARY.renderForPrompt(fileList) : ''; } catch (_) {}
  // Finché l'intervista è aperta il prompt riceve l'elenco di ciò che resta da scoprire.
  // Per l'utente resta una chat normale: nessuna schermata a passi, nessun modulo.
  const onboardingText = onbActive ? Onboarding.renderChecklistForPrompt(onbBefore) : '';
  // Re-immissione dell'output dei comandi nel contesto del modello: l'output di
  // un ESEGUI_COMANDO eseguito in un turno precedente viene accodato al
  // messaggio dell'assistente, così nei turni successivi il modello SA davvero
  // cosa ha prodotto il comando (prima lo vedeva solo l'utente, e l'assistente
  // rispondeva "non ho ancora l'output").
  const threadMessages = [];
  // Le azioni il cui esito il modello ha davanti, da qualunque scheda e giorno: decidono se un NAVIGA di questo
  // turno può portare fuori dati (#587).
  const azioniViste = [...(filo ? filo.azioni : []), ...(ripresa ? ripresa.renderedActions : [])];
  const lettureGettoni = await lettiDaiGettoni;
  azioniViste.push(...lettureGettoni);
  const FCx = globalThis.SN_FILO_CONTESTO;
  for (const m of codaScheda) {
    if (m && Array.isArray(m.actions)) azioniViste.push(...m.actions);
    const fuori = FCx.letturaDaFuori(m);
    if (fuori) azioniViste.push(fuori);
  }
  // Le risposte di altre conversazioni davanti al modello portano quello che avevano letto, anche dopo un riavvio (#1508).
  const dalTratto = FCx.trattoComeAzione(vistiDalFilo, { chatCorrente: chatId });
  if (dalTratto) azioniViste.push(dalTratto);
  // Il testo di altri nei blocchi davanti ai messaggi (pagine visitate, nomi di dispositivi, timer), senza un'azione (#2293).
  const dalPreambolo = globalThis.SN_URL_EXFIL.testoDeiSitiComeAzione((filo && filo.daFuori) || []);
  if (dalPreambolo) azioniViste.push(dalPreambolo);
  // Quello che una conversazione nuova avrebbe davanti, compresa questa: decide se il «no» può consigliarla.
  const tuttoIlTratto = FCx.trattoComeAzione(vistiDalFilo, { chatCorrente: null });
  LETTURE_DI_UNA_NUOVA.set(azioniViste, [...(filo ? filo.perUnaNuova || [] : []), ...(tuttoIlTratto ? [tuttoIlTratto] : [])]);
  // Le parole dell'utente che il modello ha davanti: un codice che ha scritto lui può uscire (#810). Un turno
  // interno non è sua voce, nemmeno il testo di un suggerimento della home: lo scrive un modello. Né la riga di una
  // conversazione di un'altra app, che scrive Filo, né quello che l'utente ha scritto nell'Aiuto sopra un sito (#1508).
  let paroleUtente = [...vistiDalFilo, ...codaScheda].filter((m) => m && m.role !== 'filo' && !m.daModello && !m.riga && !m.daPagina).map((m) => String(m.text || ''))
    .concat(internal || daModello ? [] : [String(userMessage || '')]).join('\n');
  // Gli indirizzi che il modello ha davanti, per la regola dell'indirizzo scritto (#553, src/main/services/pageRead.js).
  const provenienza = PageRead.contestoChat();
  PageRead.annotaLink(provenienza, paroleUtente);
  // Un indirizzo scritto nella scheda osservata compare come quelli di una pagina letta (#2876).
  if (sitoOsservato) PageRead.annotaLink(provenienza, String(userMessage || ''), { ripete: true });
  for (const a of azioniViste) PageRead.annotaAzione(provenienza, a);
  // Quello che la chat ha davanti e non ha scritto l'utente entra nel registro dei segreti letti (#810). Anche
  // le frasi di Filo: riaperta dalla Cronologia, la chat non ha più l'esito che aveva portato il codice.
  ricordaLettoInChat(azioniViste, [...vistiDalFilo, ...codaScheda]);
  const fontiLette = chatId ? await fontiDellaChat(chatId) : [];
  for (const a of azioniViste) await segnaFonteLetta(chatId, fontiLette, a);
  // Nel benvenuto il testo di altri (incollato, trascinato, da un sito) sporca il compito: lo stile torna al riquadro (#592.2).
  if (onbActive && !accoglienza) {
    await segnaFonte(chatId, fontiLette, { classe: 5, campo: null, chiave: 'benvenuto:testo-di-altri', motivo: 'è entrato un testo che non hai scritto tu' });
  }
  // Un'immagine incollata o trascinata in chat l'ha fatta qualcun altro: guardarla è una lettura (#1312).
  if (imageList.length && !internal) {
    await segnaFonte(chatId, fontiLette, { classe: 5, campo: null, chiave: 'chat:immagine', motivo: 'ho guardato un\'immagine che hai incollato' });
  } else if (sitoOsservato) {
    await segnaFonte(chatId, fontiLette, globalThis.SN_OSSERVA.fonteLetta(sitoOsservato));
  } else if (!internal && (daFuori === true || daModello === true)) {
    // Così un testo incollato o trascinato nel campo, o un suggerimento scritto da un modello: la strada B lo conta (#1840).
    await segnaFonte(chatId, fontiLette, daFuori === true
      ? { classe: 5, campo: null, chiave: 'chat:testo-di-altri', motivo: 'è entrato in chat un testo che non hai scritto tu' }
      : { classe: 5, campo: null, chiave: 'chat:suggerimento', motivo: 'hai mandato un suggerimento scritto da un modello' });
  }
  // #533 — il compito di questo turno: eredita il perimetro della conversazione se aveva già letto, e da qui le uscite
  // non dichiarate prima della prima lettura chiedono. La contaminazione si fotografa prima di ogni giro.
  // Una scheda osservata è la regola che l'utente ha scritto accendendola: «fai quello che ti chiede» (#2876), e il suo
  // perimetro è quello che la tabella di #530 già lascia fare a un testo di altri.
  const compito = ripresa ? ripresa.compito : await PerimetroCompiti.apri({
    chatId: chatId || '', richiesta: internal || daModello ? '' : String(userMessage || ''), interno: !!internal,
    ...(sitoOsservato ? { sempre: globalThis.SN_PERIMETRO.DICHIARABILI, superficie: 'osserva' } : {}),
  });
  // Le letture col nome del sito; le uscite fatte le segna eseguiAzioneFilo, che vede anche quelle dopo un sì.
  const registraNelCompito = (azione) => {
    const L = globalThis.SN_ACTION_LEVELS;
    const f = L.fonteDi(azione);
    if (!f) return;
    let sito = '';
    try { sito = new URL(L.indirizzoDi(azione)).hostname; } catch (_) {}
    globalThis.SN_PERIMETRO.lettura(compito, f, { sito });
  };
  // Cosa ha scritto l'utente nel compito: le coordinate bancarie che ci stanno dentro le ha chieste lui (#530).
  // Il compito è la conversazione di questa scheda come la vede il modello: nel filo, più la coda.
  const conversazioneScheda = filo && chatId ? [...vistiDalFilo.filter((m) => m && m.chat === chatId), ...codaScheda] : codaScheda;
  let richiesta = [...conversazioneScheda.filter((m) => m && m.role !== 'filo').map((m) => String(m.text || '')), String(userMessage || '')].join('\n');
  // Le parole di adesso: un indirizzo può portarle fuori, quelle dette prima no senza un OK (#868.6). Un turno che riprende
  // rifà l'ultima richiesta della scheda; il testo di un suggerimento l'ha scritto un modello.
  const ultimaDellaScheda = conversazioneScheda.filter((m) => m && m.role !== 'filo' && !m.daModello).pop();
  let domandaDiAdesso = daModello ? '' : internal ? String((ultimaDellaScheda && ultimaDellaScheda.text) || '') : String(userMessage || '');
  // La coda partita in questo turno: a turno chiuso, anche fallito, il tratto la tiene al suo posto (#1562.1).
  const resiCoda = [];
  for (const m of codaScheda) {
    const role = m.role === 'filo' ? 'assistant' : 'user';
    const fuori = FCx.letturaDaFuori(m);
    let content = fuori ? '' : String(m.text || '');
    // Le immagini della scheda non viaggiano con la sua storia: il modello deve sapere che c'erano (#1166). Non la
    // domanda che si riprova dopo un turno interrotto: le sue immagini arrivano con lei, qui sotto.
    const riprovata = imageList.length && String(m.text || '') === String(userMessage || '');
    const quanteFoto = role === 'user' && !riprovata ? FCx.numeroImmagini(m) : 0;
    if (quanteFoto) content = `${content}\n${FCx.notaImmagini(quanteFoto)}`;
    // Le risposte citate, come la pagina le ha davanti: qui arrivano solo i messaggi che il filo non ha (#1620, #2346).
    const citateQui = role === 'user' && m.rispostaA && RispostaA ? RispostaA.daPaginaTutte(m.rispostaA) : [];
    const lette = citateQui.map((c) => {
      const passo = c.a != null ? c.testo.slice(c.da, c.a) : '';
      return { role: c.role === 'user' ? 'user' : 'filo', testo: RispostaA.taglia(passo || c.testo, RispostaA.PER_IL_MODELLO), ...(passo || c.passo ? { passo: true } : {}), ...(c.pos ? { pos: c.pos } : {}) };
    }).filter((c) => c.testo);
    if (lette.length) content = FCx.conCitazioni(content, lette);
    const msg = { role, content };
    if (role === 'assistant') {
      const parts = [];
      // Turno interrotto da un guasto: ciò che era già stato fatto è stato fatto davvero, o al
      // «Riprova» il modello rifarebbe il timer appena messo.
      if (m.interrotto) {
        const fatte = interruptedActionsForPrompt(m.actions, { fermato: !!m.fermato });
        if (fatte) parts.push(fatte);
      }
      // Anche qui un esito oltre il tetto va a pagine: un file dell'Editor letto in un turno interrotto tornava intero (#1702.1).
      const obs = esitiNelTetto(fuori ? [...(Array.isArray(m.actions) ? m.actions : []), fuori] : m.actions);
      if (obs) parts.push(obs);
      // Com'è andata (#1294): dall'archivio se la storia viene da lì, se no le proposte ancora ferme sulla conferma, che
      // gli esiti da leggere non dicono (#1130.2).
      const ES = globalThis.SN_ESITO;
      const voci = Array.isArray(m.esiti) && m.esiti.length ? m.esiti
        : ES.vociArchivio((Array.isArray(m.actions) ? m.actions : []).filter((a) => a && a._confirm));
      const storia = m.confermaDopo ? '' : ES.perModello(ES.daRaccontare(voci, !!obs));
      if (storia) parts.push(storia);
      const extra = parts.join('\n\n');
      if (extra) msg.content = content ? `${content}\n\n${extra}` : extra;
      // Il ragionamento del turno passato torna al modello così com'era
      // arrivato (blocchi strutturati del fornitore): riprende da dove aveva
      // lasciato invece di ripensare tutto. Il fornitore lo reinserisce per i
      // modelli che lo sanno usare e lo ignora per gli altri; verso Claude solo
      // col prefisso con cui è nato (providers/ragionamentoRimandato.js).
      if (Array.isArray(m.reasoningDetails) && m.reasoningDetails.length) msg.reasoning_details = m.reasoningDetails;
    }
    // Un turno senza niente da dire non va al modello (#1294).
    if (!String(msg.content || '').trim()) continue;
    threadMessages.push(msg);
    resiCoda.push({ m, msg });
  }
  const indiceDomanda = threadMessages.length;
  const giaLetta = origineGiaLettaInChat(chatId);
  // #1373 — la ripresa dopo l'OK porta com'è andata, come il risultato di uno strumento: il registro lo scrive, non la scheda.
  const esitoDopoOk = dopoOk ? globalThis.SN_ESITO.perModello(globalThis.SN_ESITO.vociArchivio(dopoOk)) : '';
  const domandaDelTurno = sitoOsservato ? globalThis.SN_OSSERVA.cornice(sitoOsservato, userMessage, doveOsservato) : String(userMessage || '');
  const domandaConCitazione = [FCx.conCitazioni(domandaDelTurno, citazione.citata), esitoDopoOk].filter(Boolean).join('\n');
  const gettoniLetti = notaDeiGettoni(lettureGettoni);
  // Le note di questo turno sulla domanda: tornano con lei nei turni dopo (src/main/services/contestoFilo.js).
  let origineImmagini = '';
  if (imageList.length) {
    const parts = [];
    if (domandaConCitazione) parts.push({ type: 'text', text: domandaConCitazione });
    if (gettoniLetti) parts.push({ type: 'text', text: gettoniLetti });
    for (const im of imageList) parts.push({ type: 'image_url', image_url: { url: im } });
    // #711 — «questa foto è fatta con l'AI?» deve avere in chat la stessa
    // risposta del tasto destro, quindi il controllo si fa SEMPRE: capire
    // dall'intento quando serve sarebbe una promessa affidata al modello.
    const origine = await noteProvenienzaImmagini(imageList);
    origineImmagini = origine || '';
    if (origine) parts.push({ type: 'text', text: origine });
    if (giaLetta) parts.push({ type: 'text', text: giaLetta });
    threadMessages.push({ role: 'user', content: parts });
    ricordaOrigineInChat(chatId, origine);
  } else {
    threadMessages.push({ role: 'user', content: [domandaConCitazione, gettoniLetti, giaLetta].filter(Boolean).join('\n\n') });
  }

  Object.assign(T, {
    cambiP, cleanHistory, filo, settingsChat, modelloChat, modelloPrimo, tettoRispostaChat,
    testoDellEsito, conFileNelTetto, esitiNelTetto, componiFilo, nascostiDi, ricordiP, accoglienza, memoriaNascosta,
    profilo, preferenze, espansioni, sezioniDelTurno, attesePrimaDelModello, schedeViste, fileList, fileSummaries, onboardingText,
    threadMessages, azioniViste, lettureGettoni, paroleUtente, provenienza, fontiLette, compito, registraNelCompito,
    conversazioneScheda, richiesta, domandaDiAdesso, resiCoda, indiceDomanda, giaLetta, gettoniLetti, origineImmagini,
  });
}

module.exports = { preparaContesto };
