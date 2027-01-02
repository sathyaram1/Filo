// Handler centrale dei messaggi: handleMessage, il registro on()/handlerCtx, il preambolo di eseguiAzioneFilo.
// La routing IPC sta in src/main/ipc.js; i domini in handlers/ (elenco in handlers/index.js), le azioni in azioni/,
// il resto nei moduli che si caricano qui sotto.

const { BrowserWindow } = require('electron');
const Defaults = require('./defaultsStore');
const { fillMovedSlots } = require('./resolveSupportModel');
const {
  azioneAmmessaDa, domandaAmmessaDaUnSito, vuoleUnGesto, DOMANDE_WEB_UNA_PER_GESTO, indirizziDelMittente, rispostaPerUnSito,
} = require('./impostazioniPerOrigine');
const { origineDi, daUnSito, vietatoAllaPassword, daPaginaNonDiFilo } = require('./handlers/origine');
const SegretiLetti = require('./segretiLetti');
const { uscitaLetta } = require('./pavimentoIsolato');
const Registro = require('./registroCambi');
const Compattazione = require('./compattazioneFilo');
const ConversazioniApp = require('./conversazioniApp');
const FiloParla = require('./filoParla');
const TabellaAzioni = require('./tabellaAzioni');
const { SN_CONST, SN_MSG } = globalThis;
const { ACTIONS } = SN_CONST;
const { MSG } = SN_MSG;
const Storage = globalThis.SN_STORAGE;
const Costs = globalThis.SN_COSTS;
const FiloMem = globalThis.SN_FILO_MEMORY;
const {
  broadcastLiveUpdate, broadcastToTabs, broadcastToFiloPages, ambitoDellaFinestra, annunciaAlLato, annunciaCarteHome,
  annunciaBarraSiti, annunciaIconaScheda, memoriaCambiata,
} = require('./broadcast');
const {
  Schermo, contaSe, filoWin, winOf, refreshProxyRulesAllWindows,
} = require('./handlersComuni');
const {
  Gate, safeBrowsingKeyFor, withDefaults, getEffectiveSettings, modelForAction, buildAttemptChain, providerRouting,
  openWeightsBlockReason, AvvisiFuoriPolitica, applySettingsUpdate,
} = require('./impostazioniEffettive');
const {
  pendingConfirmKey, recordPendingConfirm, consumePendingConfirm, daPaginaDiFilo, bersagliMostrati,
  segretiCustoditi, ricordaLettoDallAiuto, ricordaLettoInChat, controllaUscita,
  SCHEMI_USCITA, sitoDaConfermare, contattabilePrimaDelClic,
  ricordaVerdettiArchiviati, apriDaFilo,
} = require('./porteUscita');
const {
  nuovaConversazioneAiuto, decisioneAutonomia, decisioneComandoAMano, executeFiloAction, azioneNelFilo, azioneDellAiuto, segnaChatAiuto, chatAiutoDi,
  ingressiContati, segnalazioneSenzaPersona,
} = require('./autonomiaFonti');
const { apriPaginaSalvata } = require('./osservazioniPerModello');
const ConsiglioAutonomia = require('./consiglioAutonomia');
const { handleAIRequest, handleStream, riordinaMemoria, stimaSogliaCompattazione, stimaBudgetDelTurno, stimaMemoriaDelContesto } = require('./chiamateModello');
const {
  runTabTriageDecision, affidaChat, dimenticaChat, cancellaChatPerSempre, nascondiChat, portaAllaChat,
  archiviaCongedoAccoglienza, closeAndTriageChat, sweepPendingChats, searchArchivedTabs, archivioDaCancellare,
} = require('./archivioChat');
const {
  saveOnboarding, ricominciaIntervista, ripristinaImpostazioni, finishOnboarding,
} = require('./intervista');
const { generaPerFiloParla, filoPuoParlare, handleFiloGenerateDashboard, contaHomeVista } = require('./homeDashboard');
const {
  claimOnboardingResume, releaseOnboardingResume, fermaFiloChat, seguitoFiloChat, handleFiloChat,
} = require('./turnoChat');

// Coi crediti un modello che i nomi non riconoscono si cerca nel catalogo del router (#830): lo stesso del listino.
SN_CONST.registraCaricatoreCatalogo(() => require('./costoModelli').listino());

// `contesto` = le azioni (con il loro `_output`) che il modello ha davanti in questo turno, turni passati
// compresi: servono all'anti-esfiltrazione di NAVIGA.
async function eseguiAzioneFilo(action, {
  confirmed = false, sender = null, contesto = null, provenienza = null, assistente = false, parole = '', avanzamento = null,
  chatId = null, richiesta = '', origine = 'chat', accoglienza = false, segnale = null, nascostiDellaChat = null,
  domanda = '', soloConferma = false, capRilettura = null, schedeViste = null, intervista = false, senzaRilettura = false, chatNelFilo = '',
  turnoDellUtente = false, via = '', mostraFoto = null, azioniDelTurno = null, giro = null, finito = null,
} = {}) {
  if (!action || typeof action !== 'object') return { executed: false, kept: false };
  const type = String(action.type || '').toUpperCase();
  // Da un sito (anche via una chat aperta da lì) passano solo le azioni della
  // barra d'aiuto, confermate o no. `sender` assente = chiamata interna del main.
  if (sender && !azioneAmmessaDa(action, sender?.tab?.url || sender?.url || '')) {
    return { executed: false, kept: false, rejected: true, code: 'forbidden' };
  }
  // #2876 — accendere, spegnere e frenare l'osservazione lo chiede solo l'utente (il suo messaggio o il suo clic sul sì):
  // mai un turno nato da una scheda osservata. Il motivo sta in `error`, che è quello che il modello legge.
  if (confirmed !== true) {
    const error = await require('./osservaScheda').negatoAllOsservatore(action, { chatId, turnoDellUtente });
    if (error) return { executed: false, kept: true, rejected: true, error, output: { error } };
  }

  // La preparazione di ogni tipo sta accanto alla sua esecuzione, in services/azioni/ (tabellaAzioni.js): qui niente
  // rami per tipo. Quello che scrive sull'azione lo scrive il main, mai l'LLM.
  const perEsecuzione = {};
  // Se la domanda a cui si è detto sì chiedeva un OK (2) o la parola (3): letto prima che la preparazione riscriva l'azione.
  const livelloMostrato = confirmed ? Number((bersagliMostrati(sender, action) || {}).livello) || 0 : 0;
  const opzioni = {
    confirmed, sender, contesto, provenienza, assistente, parole, avanzamento, chatId, richiesta, origine,
    accoglienza, segnale, nascostiDellaChat, domanda, capRilettura, schedeViste,
    intervista, senzaRilettura, turnoDellUtente, type, perEsecuzione,
  };
  const primaDellUscita = await TabellaAzioni.prepara(TABELLA, 'primaDellUscita', type, action, opzioni);
  if (primaDellUscita) return primaDellUscita;

  // Le uscite (elenco in src/shared/urlExfil.js, USCITE) passano dalla porta unica
  // PRIMA del gate: un segreto che Filo custodisce si ferma a ogni livello, anche confermato; uno che ha letto vale
  // costo 4, e il riquadro lo dice. Il resto del verdetto è l'anti-esfiltrazione di #587, che alza NAVIGA e CERCA_WEB
  // a costo 2 con `_exfil` (mai dall'LLM). Vedi src/shared/urlExfil.js.
  // La porta non lancia: un suo guasto arriva qui come blocco e l'azione non parte (#1505).
  // Un bottone nato prima che Filo leggesse il codice chiedeva un clic solo: quel sì non lo lascia uscire. E una proposta
  // nata da una mail (`soloConferma`) non l'ha chiesta nessuno: lì un codice letto resta fermo.
  const conRiquadro = !soloConferma && !(confirmed && action._confirm && action._confirm.level < 3);
  const u = await controllaUscita(action, { sender, contesto, provenienza, parole, domanda, conRiquadro });
  delete action._segretoLetto;
  delete action._effetto;
  if (u.letto && conRiquadro) action._segretoLetto = u.regola;
  else if (u.blocca) {
    const comando = type === 'ESEGUI_COMANDO' ? { command: String(action.comando ?? action.command ?? action.cmd ?? '').trim() } : {};
    return { executed: false, kept: false, output: { blocked: 'segreto', frase: u.frase, ...(u.regola === 'guasto' ? { guasto: true } : {}), ...comando } };
  }
  // `_exfilDa`: con cosa combacia e da dove veniva (#783), per chi sa il bersaglio; senza, la provenienza è ignota.
  if (u.exfil) { action._exfil = true; action._exfilReason = u.reason; action._exfilDa = Array.isArray(u.provenienze) ? u.provenienze : null; }
  if (u.uscitaComando) action._uscitaComando = u.uscitaComando;
  if (u.nonCompare) {
    action._nonCompare = true;
    if (u.datiReason) action._exfilReason = u.datiReason;
  }

  const preparata = await TabellaAzioni.prepara(TABELLA, 'prepara', type, action, opzioni);
  if (preparata) return preparata;

  // Il registro dà costo, freno tolto e segreti (src/shared/actionLevels.js), mai l'LLM.
  const Levels = globalThis.SN_ACTION_LEVELS;
  let impostazioni = {};
  try { impostazioni = await Storage.getSettings(); } catch (_) {}
  const letta = Levels ? await uscitaLetta(action) : null;
  // Alla conferma la richiesta non viaggia: valgono le parole dell'utente che la pagina rimanda, come per la porta delle uscite.
  const ingressiOra = () => (Levels ? Levels.ingressi(action, { richiesta: richiesta || parole, impostazioni, uscitaLetta: letta }) : null);

  // Un indirizzo scritto dal modello, o che porta dati dell'utente, lo giudica il guardiano (#4500), mai uno che porta un
  // segreto: lì vale la regola dei segreti. Un messaggio di una pagina web che non viene dall'Aiuto resta da chiedere: chi
  // la scrive sceglie anche le parole che arrivano da lì.
  const Guardate = require('./azioniGuardate');
  const daUnaPagina = daPaginaNonDiFilo(sender) && !assistente;
  const azioniViste = azioniDelTurno || contesto;
  const prima = ingressiOra();
  // La richiesta in corso, per i conti del guardiano (#4508): nell'Aiuto un'azione richiesta con un altro messaggio è la stessa.
  const posto = azioniDelTurno || (sender && sender.wc);
  const richiestaInCorso = { posto, domanda: assistente ? type : domanda || parole, giro };
  const contatiPrima = prima ? ingressiContati(prima, { ...decisioneAutonomia(prima, { origine, impostazioni }), risposta: 'no' }, { origine }) : {};
  const guardato = confirmed || daUnaPagina || prima?.segreto ? null
    : await require('./indirizziGuardati').giudica(action, {
      type, chatId, parole, azioni: azioniViste, provenienza, segnale, conto: { ...contatiPrima, ...richiestaInCorso },
    });
  if (guardato && guardato.fermo) {
    if (guardato.fermo.output) contaSe('confermaDecisa', type, contatiPrima, 'negata');
    return guardato.fermo;
  }
  // Un ricordo non chiede a nessun livello: lo giudica il guardiano mentre Filo risponde, e la riga sotto la risposta
  // dice com'è finita.
  const Ricordi = require('./ricordiGuardati');
  const esaminato = await Ricordi.esamina(action, { type, chatId, parole, azioni: azioniViste, confirmed, finito, perEsecuzione });
  if (esaminato) return esaminato;

  // ── chi decide se parte ────────────────────────────────────────────────────
  // La tabella col livello dell'utente, e il guardiano dove lei non basta (azioniGuardate.js). Fuori registro o senza
  // costo: non parte. `confirmed` salta solo la sospensione, il registro si rilegge anche alla conferma. Il costo si rifà
  // qui: il guardiano degli indirizzi può averlo abbassato.
  const ing = ingressiOra();
  if (!ing) {
    console.warn('[Filo] azione non registrata o senza costo, rifiutata:', type);
    return { executed: false, kept: false, rejected: true };
  }
  const ricordo = Ricordi.eUnRicordo(type);
  const decidi = (i) => decisioneAutonomia(i, { origine, impostazioni, guardato: ricordo });
  let decisione = decidi(ing);
  if (guardato && guardato.muto) decisione = Guardate.muta(decisione, origine);
  else if (via === 'interfaccia' && decisione.risposta === 'guardiano') decisione = { ...decisione, risposta: 'si' }; // un tasto premuto dall'utente
  else if (!confirmed && !soloConferma && !daUnaPagina) {
    const g = await Guardate.guarda(action, {
      ing, decidi, origine, segnale, domanda: domanda || parole, giro, ricordo, posto, insiste: assistente ? type : '',
      voci: () => require('./guardiano').conversazione({ chatId, parole, azioni: azioniViste || [] }),
      sePaga: () => TabellaAzioni.prepara(TABELLA, 'sePaga', type, action, opzioni),
    });
    if (g.fermo) {
      if (g.fermo.output) contaSe('confermaDecisa', type, ingressiContati(ing, { ...decisione, risposta: 'no' }, { origine }), 'negata');
      return g.fermo;
    }
    decisione = g.decisione;
  }
  if (decisione.risposta === 'guardiano') decisione = { ...decisione, risposta: origine === 'automazione' ? 'propone' : 'chiede' };
  const contati = ingressiContati(ing, decisione, { origine });
  // PULISCI_TAB e CANCELLA_ARCHIVIO lavorano in un pannello del client (bottone → RUN_TAB_TRIAGE / elenco
  // da eliminare) che ha solo la chat della home: niente sospensione qui, il pannello chiede come dice `domanda`
  // (sotto, nello switch). L'assistente sulla pagina usa il popup generico, e senza l'elenco davanti
  // una cancellazione definitiva non si propone (#825.3).
  if (type === 'CANCELLA_ARCHIVIO' && assistente) {
    return {
      executed: false,
      kept: false,
      output: { rifiuto: true, error: 'l\'elenco delle schede da eliminare si vede e si conferma dalla chat di Filo nella home' },
    };
  }
  const hasBespokeConfirm = (type === 'PULISCI_TAB' || type === 'CANCELLA_ARCHIVIO') && !assistente;
  const daChiedere = decisione.risposta !== 'si';
  // L'attesa della risposta dell'utente, la stessa per il popup generico e per i pannelli di riordino e archivio.
  const sospesa = () => {
    const describe = Levels.describe(action);
    const parti = Levels.describeParts(action);
    const motivo = Levels.motivoFor(action);
    return {
      executed: false,
      kept: true,
      needsConfirm: decisione.digita ? 3 : 2,
      ...(motivo ? { motivo } : {}),
      ...(decisione.risposta === 'propone' ? { proposta: true, conto: { tipo: type, info: contati, seguito: decisione.seguito || null } } : {}),
      ...(decisione.esitoGuardiano === 'muto' ? { muto: true } : {}),
      // Subito sopra i tasti del riquadro: perché il guardiano non ha lasciato partire l'azione da sola.
      ...(decisione.riga ? { guardiano: decisione.riga } : {}),
      describe: decisione.perche ? `${describe}\n\n${decisione.perche}` : describe,
      parti: decisione.perche ? [...parti, `\n\n${decisione.perche}`] : parti,
      // Il box da digitare dice «non è reversibile»: per una difesa abbassata non è vero, per un comando che Filo non
      // riconosce non si sa (#2873).
      ...(decisione.digita && ing.difesa && !ing.segreto ? { avviso: 'Abbassa una difesa di Filo.' }
        : decisione.digita && type === 'ESEGUI_COMANDO' && Levels.avvisoDelComando(action) ? { avviso: Levels.avvisoDelComando(action) } : {}),
    };
  };
  // Solo la domanda, per quello che una mail propone (#535): mai eseguita da qui.
  if (soloConferma && (!daChiedere || confirmed || hasBespokeConfirm)) return { executed: false, kept: false };
  if (daChiedere && !confirmed && !hasBespokeConfirm) {
    // Da qui in poi QUESTO mittente potrà confermare questa stessa azione
    // (difesa in profondità #250): registriamo il pending prima di sospendere.
    action._livelloChiesto = decisione.digita ? 3 : 2;
    recordPendingConfirm(sender, action);
    // Di una proposta non si sa qui se qualcuno la vedrà: la conta chi la tiene, col suo `conto` (postaGiro.js, riflessione.js).
    if (decisione.risposta !== 'propone') {
      contaSe('confermaChiesta', pendingConfirmKey(sender, action), type, contati, decisione.seguito,
        guardato && guardato.muto ? require('./indirizziGuardati').riquadroDi(type, azioniDelTurno) : null);
    }
    // #811 — quanto ci mette l'utente a rispondere: chi conferma tutto al volo riceve una volta il consiglio di un livello.
    // Quella nata dal guardiano non la toglie nessun livello, e non conta.
    if (!decisione.esitoGuardiano) ConsiglioAutonomia.chiesta(pendingConfirmKey(sender, action), { tipo: type, action, decisione });
    return sospesa();
  }
  // #250 — Un'azione che RICHIEDE conferma non può arrivare `confirmed` da una
  // pagina web esterna a meno che quel mittente non sia PRIMA passato per la
  // richiesta di conferma (RUN → popup → CONFIRM). Le pagine interne filo://
  // sono fidate per origine. Un FILO_CONFIRM_ACTION forgiato "a freddo" da fuori
  // non ha un pending corrispondente → rifiutato (l'azione non si esegue).
  if (daChiedere && confirmed && !hasBespokeConfirm) {
    if (!daPaginaDiFilo(sender) && !consumePendingConfirm(sender, action)) {
      console.warn('[Filo] FILO_CONFIRM_ACTION senza conferma legittima: rifiutata', type);
      return { executed: false, kept: false, rejected: true };
    }
  }
  // Il sì vale per ciò che la domanda mostrava (#3783): se intanto è cambiato non parte niente, e la domanda si rifà.
  const daRifare = confirmed && !hasBespokeConfirm ? (perEsecuzione.richiedi || (daChiedere && perEsecuzione.seChiede)
    || (daChiedere && decisione.digita && livelloMostrato === 2 && !perEsecuzione.siConfronta ? 'Rifaccio la domanda: intanto è cambiato qualcosa, e un OK non basta più.' : '')) : '';
  if (daRifare) {
    action._livelloChiesto = decisione.digita ? 3 : 2;
    recordPendingConfirm(sender, action);
    const { CAMPI_MOSTRATI } = globalThis.SN_ESITO;
    return {
      ...sospesa(), richiesta: daRifare,
      ...(daPaginaDiFilo(sender) ? { mostrati: Object.fromEntries(Object.entries(action).filter(([k]) => CAMPI_MOSTRATI.includes(k))) } : {}),
    };
  }
  if (daChiedere && confirmed && !hasBespokeConfirm) {
    if (via !== 'posta' && via !== 'riflessione') contaSe('confermaRisposta', pendingConfirmKey(sender, action), 'approvata', { tipo: type, info: contati });
    ConsiglioAutonomia.risposta(pendingConfirmKey(sender, action), 'approvata').catch(() => {});
  }
  if (!confirmed) {
    if (!daChiedere) {
      contaSe('confermaDecisa', type, contati, 'automatica');
      require('./contatoriGuardiano').misura('partita', action, contati.costo, richiestaInCorso);
    // Il pannello chiede lui: la risposta della persona arriva da lì (dashboard-attivita-schede.js, `chiediSecondoRegola`).
    } else if (hasBespokeConfirm) contaSe('confermaChiesta', `pannello:${type}`, type, contati, decisione.seguito);
  }

  try {
    const esegui = Object.hasOwn(AZIONI, type) ? AZIONI[type] : null;
    if (!esegui) return { executed: false, kept: false };
    return await esegui(action, {
      confirmed, sender, contesto, assistente, parole, avanzamento, chatId, chatNelFilo, segnale, nascostiDellaChat,
      domanda, capRilettura, schedeViste, intervista, type, ...perEsecuzione, impostazioni,
      decisione, daChiedere, sospesa, senzaRilettura: senzaRilettura === true, mostraFoto,
      // I segreti per cui l'utente ha appena scritto «conferma»: il riquadro lo diceva, e non si richiede (#2645).
      segretiConfermati: confirmed && daChiedere && decisione.digita && ing.segreto && Array.isArray(ing.segreti) ? ing.segreti : [],
    });
  } catch (e) {
    console.warn('[Filo] action exec failed', type, e);
    return { executed: false, kept: false };
  }
}

// Le azioni di Filo per tipo, coi moduli di services/azioni/ letti da tabellaAzioni.js: un modulo nuovo non passa da qui.
const TABELLA = TabellaAzioni.carica();
const AZIONI = TABELLA.esegui;

// Registro degli handler per dominio: ogni modulo sotto handlers/ registra i suoi tipi e
// handleMessage fa lookup e fallback; le funzioni di supporto arrivano via ctx.

const registry = new Map();

function on(type, fn) {
  if (registry.has(type)) throw new Error(`[handlers] handler duplicato per "${type}"`);
  registry.set(type, conSegnoDelGesto(type, fn));
}

// Un tasto dell'interfaccia che fa quello che fa un'azione del catalogo lascia la stessa azione nel filo (#1561), da
// qui per tutti: quali sono lo dice src/shared/filoAccaduti.js (GESTI).
function conSegnoDelGesto(type, fn) {
  const A = globalThis.SN_FILO_ACCADUTI;
  if (!A || !A.GESTI || !Object.prototype.hasOwnProperty.call(A.GESTI, type)) return fn;
  return async (msg, sender, origin, ...resto) => {
    const res = await fn(msg, sender, origin, ...resto);
    segnoDelGesto(type, msg, res, origin);
    return res;
  };
}
// Un tasto dentro una risposta (il calendario) dice la sua chat, solo da una pagina di Filo: se ne va con lei (#1561.7).
function segnoDelGesto(type, msg, res, origin) {
  try {
    const g = globalThis.SN_FILO_ACCADUTI.gestoComeAzione(type, msg, res);
    if (!g) return;
    const daRisposta = String(origin || '').startsWith('filo://') && !!msg && typeof msg.chat === 'string';
    azioneNelFilo(g.action, g.res, {
      via: 'interfaccia', chatId: daRisposta ? msg.chat : '', conversazione: daRisposta, incognito: require('../shim/storage').inIncognito(),
    });
  } catch (_) {}
}

const handlerCtx = {
  MSG,
  stimaSogliaCompattazione,
  stimaBudgetDelTurno,
  stimaMemoriaDelContesto,
  memoriaCambiata,
  winOf,
  filoWin,
  broadcastToTabs,
  broadcastToFiloPages,
  annunciaAlLato,
  annunciaCarteHome,
  annunciaBarraSiti,
  ambitoDellaFinestra,
  broadcastLiveUpdate,
  getEffectiveSettings,
  fillMovedSlots,
  withDefaults,
  Defaults,
  isAdmin: () => {
    try { return require('../auth/google-auth').isAdmin(); } catch (_) { return false; }
  },
  applySettingsUpdate,
  wireSafebrowse,
  modelForAction,
  buildAttemptChain,
  providerRouting,
  openWeightsBlockReason,
  avvisiFuoriPolitica: AvvisiFuoriPolitica,
  modelGate: Gate,
  handleAIRequest,
  apriPaginaSalvata,
  searchArchivedTabs,
  archivioDaCancellare,
  handleFiloChat,
  fermaFiloChat,
  seguitoFiloChat,
  handleFiloGenerateDashboard,
  contaHomeVista,
  executeFiloAction,
  // Il no dell'Aiuto rimanda la segnalazione come l'ha scritta il modello: la chiave è quella del testo ripulito.
  chiaveConferma: async (sender, action) => pendingConfirmKey(sender, await segnalazioneSenzaPersona(action)),
  segretiCustoditi,
  controllaUscita,
  apriDaFilo,
  sitoDaConfermare,
  contattabilePrimaDelClic,
  SCHEMI_USCITA,
  ricordaLettoDallAiuto,
  ricordaLettoInChat,
  ricordaVerdettiArchiviati,
  azioneDellAiuto,
  segnaChatAiuto,
  chatAiutoDi,
  nuovaConversazioneAiuto,
  // Archivio delle chat (#525)
  closeAndTriageChat,
  sweepPendingChats,
  archiviaCongedoAccoglienza,
  dimenticaChat,
  portaAllaChat,
  affidaChat,
  nascondiChat,
  cancellaChatPerSempre,
  // Intervista di benvenuto (#524)
  saveOnboarding,
  finishOnboarding,
  claimOnboardingResume,
  releaseOnboardingResume,
  // I pulsanti delle Preferenze, uguali dalla pagina e dalla chat (#1619)
  ricominciaIntervista,
  ripristinaImpostazioni,
};

require('./handlers/index')(on, handlerCtx);

// Da una pagina che non è di Filo passano solo le domande della lista del confine, ognuna col suo (#589.1).
function ammessaDaUnSito(msg, sender) {
  const type = msg && msg.type;
  // «In vista» è la regola di foto e appunti (appuntiDaiSiti.js): la foto la vuole dal frame principale, ciò che cambia
  // quello che l'utente guarda anche in uso.
  const ammessa = domandaAmmessaDaUnSito(type, {
    inVista: Boolean(require('./fotoDellaPagina').paginaDaFotografare(sender)),
    schedaInVista: require('./appuntiDaiSiti').mittenteInUso(sender),
    disegnoSullaBarra: Boolean(sender && sender.win && sender.win._filoDisegnoSullaBarra),
    indirizzi: indirizziDelMittente(sender),
  }, msg);
  if (!ammessa || !vuoleUnGesto(type, msg)) return ammessa;
  if (type === MSG.DOWNLOAD_MEDIA && require('./lettoreVideo').copiaChiestaInChat(sender, msg.url)) return true;
  return require('./permessiPagine').gestoPerFilo(sender && sender.wc, DOMANDE_WEB_UNA_PER_GESTO.has(type) ? type : null);
}

async function handleMessage(msg, sender = {}) {
  const origin = origineDi(sender);
  const sito = daUnSito(origin, sender);
  if (sito && !ammessaDaUnSito(msg, sender)) return { ok: false, code: 'forbidden', error: 'forbidden' };
  if (vietatoAllaPassword(origin, msg && msg.type)) return { ok: false, code: 'forbidden', error: 'forbidden' };
  const fn = registry.get(msg && msg.type);
  if (fn && sito) return rispostaPerUnSito(msg.type, await fn(msg, sender, origin), indirizziDelMittente(sender));
  if (fn) return fn(msg, sender, origin);
  return { ok: false, error: `Tipo messaggio sconosciuto: ${msg && msg.type}` };
}

Registro.collega({
  // Annullare un cambio è una scelta come farlo: in incognito arriva al disco come il cambio (#590.13).
  applicaImpostazioni: (parziale, scelte) => applySettingsUpdate(parziale, { scelta: true, ...scelte }),
  aggiornaVivo: () => broadcastLiveUpdate(),
  aggiornaRegoleProxy: () => refreshProxyRulesAllWindows(),
  // Lo zoom di un sito vale per la sua sessione: un annullo dell'incognito non tocca le finestre normali.
  zoomSu: async (host, percentuale) => {
    const incognito = require('../shim/storage').inIncognito();
    const finestre = BrowserWindow.getAllWindows()
      .map((w) => (!!w._filoIncognito === incognito ? w._filoTabs : null))
      .filter((tm) => tm && typeof tm.zoomSulSito === 'function');
    for (const tm of finestre) {
      if (await tm.zoomSulSito(host, percentuale)) return true;
    }
    // Nessuna scheda del sito aperta: lo zoom vive nella memoria, e l'annullo rimette quella (#2815.2).
    let fatto = false;
    for (const tm of finestre) if (tm.zoomRicordatoSulSito(host, percentuale)) fatto = true;
    return fatto;
  },
  disposizioneIcone: (cambia, { mossa } = {}) => require('./layoutIcone').riscrivi(cambia, { incognito: require('../shim/storage').inIncognito(), mossa }),
  annuncia: (ids) => broadcastToFiloPages({ type: MSG.CAMBI_AGGIORNATI, ids }),
  // `evento`: il cambio su cui si è premuto «annulla», per i contatori dei ripensamenti (#1471).
  annullato: (ids, evento) => { contaSe('cambioAnnullato', ids); contaSe('cambioRitirato', evento); },
});
Registro.avvia();
// Gli altri accaduti del filo (#1561): i documenti dell'editor si osservano nel salvataggio, il sistema anche a home chiusa.
require('./accaduti').avvia();
try { require('./statoSistema').sorveglia(); } catch (_) {}

// Le righe delle conversazioni delle app (#974): la home le richiede, la Cronologia rilegge l'elenco; una tolta perché
// l'app l'ha cancellata la dice come le chat cancellate. Quanti giorni mostrarne: quelli che la chat ha davanti.
ConversazioniApp.collega({
  annuncia: (tolte) => {
    broadcastToFiloPages({ type: MSG.FILO_RIGHE_APP_CAMBIATE });
    if (Array.isArray(tolte) && tolte.length) for (const id of tolte) broadcastToTabs({ type: MSG.FILO_CHATS_UPDATED, cancellata: id });
    else broadcastToTabs({ type: MSG.FILO_CHATS_UPDATED });
  },
  tetti: async () => globalThis.SN_FILO_CONTESTO.tetti((await getEffectiveSettings()).contestoFilo, Defaults.get().contestoFilo),
});

// Pagine entrate, rititolate o tolte dal filo, da qualunque strada: le home aperte rifanno le righe delle pagine (#869).
globalThis.SN_IL_FILO.suPagine(() => broadcastToFiloPages({ type: MSG.FILO_PAGINE_CAMBIATE }));
// Una pagina tolta porta via subito anche le righe del diario nate da lei, come una conversazione cancellata.
globalThis.SN_IL_FILO.suPagine(({ incognito }) => {
  Compattazione.dimenticaPagine(incognito).catch((e) => console.warn('[Filo] diario della pagina cancellata:', e?.message || e));
});

// Filo parla per primo (#869): cosa genera il messaggio, quando può farlo, e a chi lo dice.
FiloParla.collega({
  genera: (o) => generaPerFiloParla(o),
  puoParlare: () => filoPuoParlare(),
  // Il messaggio sta nel filo di disco: una finestra incognito ha il suo, e non lo vede.
  annuncia: (m) => broadcastToTabs({ type: MSG.FILO_PARLA, ...m }, { soloNormali: true }),
});

// Configura il rilevatore di siti pericolosi (services/safebrowse) dalle
// impostazioni SALVATE (non quelle con i default già dentro): va richiamato al
// boot e a ogni UPDATE_SETTINGS. La chiave GSB invece si ricalcola a ogni
// verifica, perché accesso e uscita dell'admin la cambiano senza toccare
// le preferenze (#679.4). Feature spenta: resta solo l'analisi locale.
async function wireSafebrowse(settingsArg) {
  const SB = globalThis.SN_SAFEBROWSE;
  if (!SB || typeof SB.configure !== 'function') return;
  if (typeof SB.suGiudizioFermo === 'function') SB.suGiudizioFermo(giudizioSitiCambiato);
  let settings = settingsArg;
  if (!settings) {
    try { settings = await Storage.getSettings(); } catch (_) { settings = {}; }
  }
  settings = settings || {};
  const sb = (settings.security && settings.security.safeBrowse) || {};
  // I siti fidati valgono anche col rilevatore spento: l'analisi locale resta, e l'elenco è dell'utente (#967).
  const fidati = SB.impostaFidati ? SB.impostaFidati(sb.trustedSites) : { aggiunti: [], tolti: [] };
  if (fidati.aggiunti.length || fidati.tolti.length) {
    for (const w of BrowserWindow.getAllWindows()) { try { w._filoTabs?._sbFidatiCambiati?.(fidati); } catch (_) {} }
  }
  if (sb.enabled === false) {
    SB.configure({ gsbKey: '', runLlm: null, enableSandbox: false, enableNetwork: false });
    return;
  }
  // Giudice LLM: riusa la catena di fallback dei provider con il modello
  // configurato per questa funzione (slot proprio, visibile nell'editor dei
  // modelli). Solo METADATI (mai contenuto pagina) passano da llm.judge.
  const runLlm = sb.llmJudge === false ? null
    : (messages) => Gate.text({ action: ACTIONS.SAFEBROWSE_JUDGE, messages });
  SB.configure({
    gsbKey: () => safeBrowsingKeyFor(settings),
    runLlm,
    enableSandbox: sb.sandbox !== false,
    enableNetwork: sb.networkSignals !== false,
    limiteMese: settings.monthlyLimitEur,
  });
}

// #1310 — Il giudizio AI dei siti fermato dal limite di spesa del mese: l'avviso una volta, col tasto verso Opzioni dove
// il limite si cambia; la pagina Sicurezza aperta si aggiorna. «Una volta» vale anche fra un riavvio e l'altro: per mese e
// limite, e conta come detto solo quando la finestra davanti lo mostra (all'avvio una finestra che lo mostri non c'è ancora).
const GIUDIZIO_FERMO_DETTO = 'safebrowseGiudizioFermoDetto';
const AVVISO_GIUDIZIO_FERMO = 'giudizio-siti-fermo';
async function giudizioSitiCambiato(stato) {
  try { broadcastToFiloPages({ type: MSG.SAFEBROWSE_GIUDIZIO_STATO, ...stato }); } catch (_) {}
  AvvisiFuoriPolitica.ritira(AVVISO_GIUDIZIO_FERMO);
  if (!(stato && stato.fermo)) return;
  const quale = `${stato.finoAl || ''}|${stato.limite == null ? '' : stato.limite}`;
  try { if (await Storage.getRaw(GIUDIZIO_FERMO_DETTO, null) === quale) return; } catch (_) {}
  const ora = globalThis.SN_SAFEBROWSE?.statoGiudizio?.() || {};
  if (!ora.fermo || ora.finoAl !== stato.finoAl || ora.limite !== stato.limite) return;
  AvvisiFuoriPolitica.avvisa(AVVISO_GIUDIZIO_FERMO, () => ({
    messaggio: { type: MSG.SHOW_TOAST, text: stato.frase, duration: 10000, rimedio: { code: 'LIMIT_REACHED' }, tipo: 'giudizio_siti_fermo' },
    alMostrare: () => { Storage.setRaw(GIUDIZIO_FERMO_DETTO, quale).catch(() => {}); },
  }));
}

// Su globalThis per evitare il ciclo di require fra TabManager e handlers.js.
globalThis.SN_TAB_TRIAGE_DECIDE = runTabTriageDecision;

// Livello 2 del geo-block (§4): classificatore LLM con un modello economico e SOLI
// metadati minimali; il contenuto è input non fidato, l'hardening è nel suo prompt.
let geoClassifierCache = null;
// #760 — il riquadro di terzi rotto che le regole non riconoscono: un modello con la vista guarda solo il riquadro.
require('./riquadriRotti').usaModello((messages) => Gate.text({ action: ACTIONS.EMBED_COOKIE_CHECK, messages }));
// #2395 — icona e nome di un dispositivo Bluetooth nuovo, una volta per dispositivo.
require('./dispositiviVicini').usaModello((messages) => Gate.text({ action: ACTIONS.BT_DISPOSITIVO, messages }));
// #2400 — icona e nome di una rete Wi-Fi, una volta per rete.
require('./retiWifi').usaModello((messages) => Gate.text({ action: ACTIONS.WIFI_RETE, messages }));
// #2407 — il suggerimento dell'app Batteria, solo ad app aperta.
require('./batteria').usaModello((messages, signal) => Gate.text({ action: ACTIONS.BATTERIA_CONSIGLIO, messages, signal }));
// #984, #985 — la categoria scritta e le pagine sconosciute: ognuna col suo modello, scelto fra i Modelli predefiniti.
require('./categorieSiti').usaModello((action, messages, signal) => Gate.text({ action, messages, signal }));
globalThis.SN_CATEGORIE_MAIN = require('./categorieSiti');

globalThis.SN_GEO_CLASSIFY = async function geoClassify(input) {
  const Classifier = globalThis.SN_GEOBLOCK_CLASSIFIER;
  if (!Classifier) return { class: null, route: { proxy: false }, skipped: true };
  if (!geoClassifierCache) geoClassifierCache = Classifier.createCache();
  const complete = ({ messages, signal }) => Gate.text({ action: ACTIONS.GEOBLOCK_CLASSIFY, messages, signal });
  return Classifier.classify(input, { complete, cache: geoClassifierCache });
};

// Su globalThis per i test Playwright (app.evaluate non ha require): è il dispatch col gate.
globalThis.SN_EXECUTE_FILO_ACTION = executeFiloAction;
// #778 — le prove mettono un sistema finto sotto la cattura delle finestre (_perProve.usaSistema).
globalThis.SN_SCHERMO = Schermo;
globalThis.SN_SEGRETI_LETTI = SegretiLetti;
// Idem per la chat della home: i test ne ispezionano il prompt costruito (#158). Dal main la chiama la scheda osservata.
globalThis.SN_HANDLE_FILO_CHAT = handleFiloChat;
require('./osservaScheda');  // #2876 — SN_OSSERVA_MAIN: la chiusura di una scheda la spegne (tabs.js)
// #525 — chiusura + classificazione di una chat archiviata: gli spec devono
// poter chiudere una chat come fa la home, senza reinventare la sequenza.
globalThis.SN_CLOSE_FILO_CHAT = closeAndTriageChat;
globalThis.SN_SWEEP_FILO_CHATS = sweepPendingChats;
// Dispatch grezzo (msg, sender) per i test che verificano il gate d'origine sui
// canali privilegiati (storage/settings): permette di simulare un mittente con
// origine web e asserire che le chiavi API non trapelano. Vedi handlers/storage.js.
globalThis.SN_HANDLE_MESSAGE = handleMessage;
// Gli spec devono usare la funzione VERA: riscriverne una copia verificherebbe il test,
// e qui la cosa da verificare è proprio CHI riceve.
globalThis.SN_BROADCAST_FILO = broadcastToFiloPages;
// Il quaderno mostra le memorie che una compattazione ha proposto: si rilegge quando ne arrivano.
Compattazione.suCompattazione(({ inAttesa }) => { if (inAttesa) handlerCtx.memoriaCambiata(); });
Compattazione.suDiario(() => broadcastToFiloPages({ type: MSG.FILO_DIARIO_CAMBIATO }));
// Le Preferenze mostrano la memoria riga per riga (#592): a ogni scrittura il
// main la rilegge una volta e la manda dentro l'avviso, alle sole pagine di Filo.
try {
  FiloMem.setOnMemoryChange(() => {
    FiloMem.viewForUser()
      .then((v) => broadcastToFiloPages({ type: MSG.FILO_MEMORY_CHANGED, ...v }))
      .catch(() => {});
  });
} catch (_) {}

module.exports = {
  handleMessage,
  handleStream,
  getEffectiveSettings,
  broadcastLiveUpdate,
  broadcastToTabs,
  broadcastToFiloPages,
  annunciaIconaScheda,
  handleAIRequest,
  riordinaMemoria,
  wireSafebrowse,
  runTabTriageDecision,
  executeFiloAction,
  applySettingsUpdate,
  decisioneComandoAMano,
  contaSe,
  // L'avvio la chiama da qui (main.js): fuori da questo elenco il giro delle chat appese non partiva mai.
  sweepPendingChats,
  // I moduli nati da handlers.js li chiedono da qui alla chiamata.
  eseguiAzioneFilo,
};
