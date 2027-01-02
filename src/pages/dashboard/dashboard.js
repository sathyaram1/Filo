// Dashboard Filo (new tab): lo stato, il cablaggio e l'avvio della home. Le funzioni stanno nelle fette dashboard.<compito>.js,
// caricate prima e nello stesso scope (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md). Il centro è la coda
// del filo (#869): aprire una scheda o tornare alla home non apre né chiude una chat. Regole: patterns/la-home-e-la-coda-del-filo.md.

'use strict';

const { MSG } = self.SN_MSG;
// La home aperta come chat accanto a una pagina (#2259): niente colonne, popup dell'avvio né accoglienza (dashboard.accanto.js).
const ACCANTO = new URLSearchParams(location.search).get('accanto') === '1';
let fineAvvio = () => {};
const avvioFinito = new Promise((ok) => { fineAvvio = ok; });

const $ = (id) => document.getElementById(id);
const body = document.body;
const homeMessageEl = $('homeMessage');
const threadView = $('threadView');
const bubblesEl = $('bubbles');
const accadeEl = $('accade');
const inputForm = $('inputForm');
const inputEl = $('input');
// #2085 — sul gettone di una scheda: la carta dell'anteprima, e il clic che la porta davanti (o la riapre).
const azioniGettone = window.SN_SCHEDE_IN_CHAT ? window.SN_SCHEDE_IN_CHAT.azioni() : {};
const sendBtn = $('sendBtn');
const stopBtn = $('stopBtn');
const GLIFO_INVIO = sendBtn.innerHTML;
const GLIFO_RIPRENDI = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
// Il messaggio con cui riparte un turno fermato: non è voce dell'utente, e il main lo sa (`internal`).
const RIPRENDI = '[L\'utente ti ha chiesto di riprendere il lavoro da dove ti eri fermato.]';
// Dopo l'OK il modello riparte sempre (#1373): l'esito glielo accoda il main, e a lavoro finito il silenzio va bene.
const DOPO_OK = '[L\'utente ha risposto alla tua richiesta di conferma qui sopra: com\'è andata è scritto sotto. Se la sua '
  + 'richiesta ha altri passi, continua con quelli che mancano. Se è già compiuta non scrivere niente, o al massimo una riga.]';
// Dopo un turno finito senza risposta (#557) i passi fatti bastano spesso già: rifarli rimetterebbe Filo nello stesso giro.
const CONTINUA = '[L\'utente ti ha chiesto di continuare il lavoro che si era fermato senza una risposta. Gli esiti dei passi già fatti '
  + 'sono qui sopra: non rifarli, fai solo quelli che mancano e arriva alla risposta.]';
// Una risposta fermata dal tetto di lunghezza (#1097.3) riprende dalla parola dove si è interrotta.
const CONTINUA_RISPOSTA = globalThis.SN_CHAT_ERRORS.CHIEDI_SEGUITO_HOME;
const dashDir = $('dashDir');

// Stato locale
let suggestions = [];
// Quando sono stati scritti i suggerimenti a schermo: l'età che i contatori leggono a un clic (#1467).
let suggerimentiDel = null;
// Scritti da un modello: senza, la carta mostra le pagine salvate e la strada per sceglierne uno, che non si contano.
let suggerimentiDelModello = false;
let threadHistory = []; // [{role: 'user'|'filo', text, actions?}]
// #525 — la targa della chat in corso. Viaggia con ogni messaggio: è il main
// a scrivere la conversazione su disco, turno per turno, così una chat
// sopravvive anche se questa scheda muore a metà. Torna null quando la chat
// si chiude (ritorno alla home, chat nuova), e il messaggio dopo ne apre una.
let chatId = null;
// La conversazione riaperta apposta da qui (Cronologia, ?chat=): resta questa anche se altrove se ne scrive un'altra.
let chatScelta = null;
// Le conversazioni di altre app (Editor, Mazzi, Aiuto) aperte adesso nel filo di questa scheda: ogni turno le manda
// tutte, e il modello ha davanti solo loro (#974.1). Una conversazione chiusa le toglie, finché non si riaprono.
const appInVista = new Set();
let sending = false;
// L'utente ha scritto in questa scheda: da qui in poi c'è una conversazione da non interrompere (l'accoglienza aspetta).
let scrittoQui = false;
// Il turno che sta lavorando adesso (#578): il quadrato lo ferma. `ripresa`: l'ultimo turno è stato fermato e il
// tasto d'invio offre di riprenderlo finché l'utente non scrive altro. `tasto`: il «Continua» nella bolla di un
// turno finito senza risposta (#557), che se ne va quando l'offerta finisce.
let turnoVivo = null;
let ripresa = null;
const chiudiRipresa = () => {
  if (ripresa && ripresa.tasto) {
    const riga = ripresa.tasto.parentElement;
    ripresa.tasto.remove();
    // «Basta così» accanto al «Continua» dei 40 passi (#782): l'offerta finisce per tutti e due.
    if (ripresa.basta) ripresa.basta.remove();
    if (riga && !riga.childElementCount) riga.remove();
  }
  ripresa = null;
};
// I turni fermati la cui azione in volo non è ancora tornata dal main, per conversazione: il turno dopo della stessa
// conversazione aspetta l'esito, così non rifà l'azione (#578); un'altra conversazione non c'entra (#1296).
const chiusure = new Map();
const chiusuraDi = (chat) => (chat ? chiusure.get(chat) || null : null);
// I seguiti scritti mentre Filo lavora (#1296), in ordine: { id, c: la composizione, bolla, turno }. `turno`: affidato
// al turno in corso, che lo legge al suo passo dopo; gli altri partono a turno finito.
const seguiti = [];
// Chi ferma lo fa di fretta e insiste (doppio clic, Invio ripetuto): per un attimo il secondo colpo trova ancora il
// quadrato spento, non «riprendi».
const PAUSA_RIPRESA = 700;
let fermatoAlle = 0;
const appenaFermato = () => Date.now() - fermatoAlle < PAUSA_RIPRESA;
// Lo stesso al contrario (SN_CONST.PAUSA_QUADRATO_MS). Il «Ferma» del menu vale subito.
// L'istante della comparsa sta sul tasto (`data-comparso`): lì lo leggono le prove, e il CSS lo accende in quel tempo.
const PAUSA_QUADRATO = globalThis.SN_CONST.PAUSA_QUADRATO_MS;
const quadratoAppena = () => Date.now() - Number(stopBtn.dataset.comparso || 0) < PAUSA_QUADRATO;
stopBtn.style.setProperty('--dash-pausa-quadrato', `${PAUSA_QUADRATO}ms`);
let pendingImages = []; // dataUrl delle immagini incollate (multiple)
// #950 — file trascinati dal disco: { percorso, nome }. Il percorso parte col messaggio, come se l'utente
// l'avesse incollato; le immagini arrivate dal disco ricordano il loro.
let pendingFiles = [];
// #1623.4 — le immagini ancora in preparazione, `{ nome, lotto, preso }`: ognuna ha il suo segnaposto finché non è
// pronta, e un invio chiesto intanto aspetta che lo siano tutte.
let inArrivo = [];
let aspettaInvio = false;
// #870.1 — le carte della home trascinate nel campo: `{ titolo, testo, carta }`, un gettone ciascuna accanto alle
// immagini. Il contenuto si rilegge dalla carta all'invio (src/shared/riferimentiChat.js per la forma).
let riferimenti = [];
// Le impostazioni come le ha la home: la pausa della ricerca e le lettere del doppio tocco le leggono da qui.
let impostazioniHome = null;
// Nel campo è entrato testo incollato o trascinato: il main lo tratta come testo di altri (#592.2).
let testoDaFuori = false;
// #592.12 — nel campo c'è la richiesta di un suggerimento: all'Invio parte come testo del modello, mai come comando.
let testoDelModello = false;
// L'ultima richiesta messa da un suggerimento: quella dopo prende il suo posto (#1705.1).
let richiestaMessa = '';
// #892.5 — svuotato e riportato con Annulla, un testo incollato o di un suggerimento lo resta: la regola è dell'Aiuto e
// della home insieme.
const richiesteDelModello = self.SN_TESTO_DI_ALTRI.crea({ incolla: false });
const testiDiAltri = self.SN_TESTO_DI_ALTRI.crea();
// Per il testo messo nel campo da qui: segno e ricordo insieme, o con Annulla un incollato passa per scritto a mano (#1909.7).
function segnaDaFuori(daFuori = true) {
  testoDaFuori = daFuori;
  if (daFuori) testiDiAltri.ricorda(inputEl.value);
}
// Il testo del Ctrl+V nativo: l'evento `input` che segue non lo porta con sé (#968).
let testoIncollato = null;
// I pezzi entrati da fuori, com'erano: il guardiano legge il messaggio senza di loro (#4500).
let pezziDaFuori = [];
const percorsiImmagini = new Map();

// ===== Le parti della home =====
//
// Qui restano chat e turni, il messaggio centrale, timer e avvisi (con la
// suoneria), i suggerimenti, i controlli in alto a destra, il recap e i premi.
// Il resto vive accanto, in moduli che si registrano su globalThis e ricevono
// da qui le loro dipendenze:
//
//   SN_DASH_ATTIVITA    il blocco di attività, le righe del diario, i bottoni
//   SN_DASH_ONBOARDING  la micro-intervista di benvenuto (#524)
//   SN_DASH_COMANDI     i comandi con lo slash e la colorazione dell'input
//   SN_DASH_TERMINALE   cartella corrente, colori ANSI, comandi di shell
//   SN_DASH_CARTE       le carte ai lati e la griglia delle app (#870, #2781)
//   SN_DASH_BARRA_SITI  i collegamenti dell'utente nella griglia (#1803, #2711)
//   SN_DASH_SISTEMA     ora, batteria, rete e Bluetooth come app della griglia (#873)
//   SN_DASH_SIS_PEZZI   l'opzione, l'attesa, l'errore e il menu delle righe del riquadro di sistema e delle app
//   SN_DASH_COLONNA     la colonna destra presa da un'app: entrata e uscite comuni (#2396)
//   SN_DASH_BLUETOOTH   l'app Bluetooth della colonna: abbinati, nuovi, gestione (#2396)
//   SN_DASH_WIFI        l'app Wi-Fi della colonna: conosciute, nuove con la password, gestione (#2400)
//   SN_DASH_RETE        come va ogni rete e il cambio da solo, sulle righe dell'app Wi-Fi (#4309)
//   SN_DASH_BATTERIA    l'app Batteria della colonna: durata, consumi, modalità, salute (#2407)
//   SN_DASH_VOLUME      l'app Volume della colonna: uscite, chi suona, microfono (#2406)
//   SN_DASH_ASCOLTO     la carta «In ascolto»: l'audio del lettore, comandato da qui (#3492)
//   SN_DASH_POSTA       le carte della posta letta in sottofondo: il conto, gli avvisi, le proposte (#535)
//   SN_DASH_RIAVVIO     la carta e la riga del riavvio di Windows (#4308)
//   SN_DASH_SUGGERIMENTI  la carta «Filo ti suggerisce»: le voci, e il sito che ognuna apre (#3783)
//   SN_DASH_TASTIERA  un campo solo che prende la battitura, e il doppio tocco di una lettera (#2372)
//
// Lo stato che due parti condividono non si copia: si chiede a chi lo
// possiede — la cartella del terminale al terminale, "sto inviando" a questo
// file. Tre copie della stessa cosa sono tre modi di mostrarne una sbagliata.
const Att = self.SN_DASH_ATTIVITA;
const Accoglienza = self.SN_DASH_ONBOARDING;
const Comandi = self.SN_DASH_COMANDI;
const Term = self.SN_DASH_TERMINALE;
const Carte = self.SN_DASH_CARTE;
const Sistema = self.SN_DASH_SISTEMA;
const Conferme = self.SN_DASH_CONFERME;

Conferme.init({ send, ...Att.perLeConferme });
Att.init({
  send,
  iconaDelSito: (url) => iconaDelSito(url),
  applyCommandCwd: (actions) => Term.applyCommandCwd(actions),
  // Le parole dell'utente in questa chat viaggiano con l'OK: un codice scritto da lui può uscire (#810).
  paroleUtente: () => paroleUtente(),
  apriProposta: (url, vicino) => apriProposta(url, vicino),
  sceltaAutonomia: (a) => Accoglienza.scelteDi(a._output),
  sceltaContatori: (a) => Accoglienza.sceltaContatori(!(a._output && a._output.attivi === false)),
  // #947 — «Metti nel messaggio» dal tasto destro di un file trovato: la stessa cosa del trascinarlo nel campo.
  allegaFile: (percorso) => { addPendingFile(percorso); inputEl.focus(); },
  // L'azione confermata dopo il turno entra nel filo con la sua chat, e se ne va con lei (#1561).
  chatAttuale: () => chatId || '',
  pagina: () => PAGINA,
  // `chat`: la conversazione dove è nato il bottone (#1294); `voce`: com'è andata, per la chat riaperta.
  archiviaAzione: (type, cambi, a, { chat = '', voce = null } = {}) => {
    const id = chat || chatDellaRiga();
    const ids = Array.isArray(cambi) ? cambi : [];
    const riuscita = !voce || (voce.type !== 'FERMATA' && window.SN_ESITO.conta(voce.esito));
    // Di una finestra guardata resta il nome e basta (#778).
    const guardata = riuscita && type === 'VEDI_SCHERMO' && a && a._output && typeof a._output.finestra === 'string' ? a._output.finestra : '';
    if (!id) return null;
    // La promessa dice quando la nota è scritta: la ripresa dopo i bottoni la aspetta (#1685.4).
    try {
      return send({
        type: MSG.FILO_CHAT_NOTE, id, text: '', role: 'filo', pagina: PAGINA, actions: riuscita ? [type] : [],
        ...(voce ? { esiti: [voce] } : {}), ...(ids.length ? { cambi: ids } : {}), ...(guardata ? { guardate: [guardata] } : {}),
      }).then(() => Coda.allinea()).catch(() => {});
    } catch (_) { return null; }
  },
  // #778, #1373 — dopo l'OK la richiesta riprende da sola: un turno interno, come «Riprendi». Solo nella conversazione
  // dove è nato il bottone, se è ancora quella di questa scheda.
  // Un OK dato mentre Filo sta rispondendo riprende a turno finito (#1685).
  prosegui: (chat = '', voci = []) => {
    if (chat && chat !== chatId) return;
    const tutte = [...(ripresaInAttesa ? ripresaInAttesa.voci : []), ...(Array.isArray(voci) ? voci : [])];
    if (sending) { ripresaInAttesa = { chat, voci: tutte }; return; }
    ripresaInAttesa = null;
    riprendiDopoOk(tutte);
  },
});
let ripresaInAttesa = null;
// #867 — il segno sulla bolla dell'utente per i cambi di stato che il suo messaggio ha chiesto.
const Cambi = self.SN_DASH_CAMBI;
Cambi.init({ send });
const Gomitolo = self.SN_DASH_GOMITOLO; // #1394: il gomitolo di fine risposta porta la sua conversazione, intera.
Gomitolo.init({ storia: () => threadHistory, chatAttuale: () => chatId || '', send });
// Le conversazioni delle altre app, righe ripiegate del filo a schermo (#974).
const Righe = self.SN_DASH_RIGHE;
Righe.init({
  // Le righe stanno sempre nel filo al centro (#869).
  send, bubblesEl, homeEl: $('righeApp'), inThread: () => true, chatId: () => chatId,
  aperta: vistaApp,
});
// Copia e Rispondi sotto le risposte di Filo, Copia, Modifica e Cita sotto i messaggi dell'utente, e la citazione nel
// campo e nella bolla che parte (#1620, #2096).
const Rispondi = self.SN_DASH_RISPONDI;
Rispondi.init({
  send, bubblesEl, inputEl, formEl: inputForm, anteprimaEl: $('citazione'),
  contaCopia: (n) => contaCopia(n),
  vaiA: (o) => Coda.vaiA(o),
  modificabile: (b) => composizioni.has(b),
  modifica: (b) => modificaMessaggio(b),
  campoCambiato: () => aggiornaTasto(),
  // La richiesta di un suggerimento spostata sotto una citazione resta testo di altri.
  daFuori: () => testoDaFuori || testoDelModello,
  segnaDaFuori,
});
const Riflessione = self.SN_DASH_RIFLESSIONE;
Riflessione.init({ send, impostazioni: () => impostazioniHome });
const Salute = self.SN_DASH_SALUTE;
Salute.init({ send, bubblesEl, setBubbleText: (el, t) => setBubbleText(el, t, true), chiedi: (testo) => submitMessage(testo, { soloTesto: true }) });
// La coda del filo al centro (#869) e il campo per cercarci dentro.
const Coda = self.SN_DASH_CODA;
const lasciateConRighe = new Set();
const cancellate = new Set();
Coda.init({
  send,
  iconaDelSito: (url, opz) => iconaDelSito(url, opz),
  bubblesEl,
  rendiMessaggi: (lista, dove) => rendiMessaggi(lista, dove),
  setBubbleText: (el, t) => setBubbleText(el, t, true),
  // Il testo com'è arrivato, prima della formattazione: è quello che il filo ha, e da lì riconosce la bolla.
  scritto: (el) => Rispondi.scritto(el),
  righe: Righe,
  chatId: () => chatId,
  chatLasciata: (c) => lasciateConRighe.has(c),
  occupata: () => sending || Accoglienza.isActive(),
  conversa: () => body.dataset.state === 'thread',
});
const Cerca = self.SN_DASH_CERCA;
// Le app che prendono la colonna destra (Cerca, il Bluetooth) ne escono allo stesso modo (#2396).
const Colonna = self.SN_DASH_COLONNA;
Colonna.init();
// La ricerca prende la colonna destra dal suo tasto (#2372): chiusa, il fuoco torna nel campo della chat.
Cerca.init({
  send, coda: Coda, host: $('cercaFilo'), chat: inputEl, bubblesEl,
  pausaMs: () => self.SN_CONST.opzioniRicercaFilo(impostazioniHome && impostazioniHome.ricercaFilo).pausaMs,
});
// #590 — una pagina aperta da Filo che si è spostata da sé su un sito bloccato dopo la risposta.
if (window.filo?.onAperturaFermata) {
  window.filo.onAperturaFermata((data) => {
    const azioni = threadHistory.flatMap((m) => (m && Array.isArray(m.actions) ? m.actions : []));
    Att.aperturaFermata(azioni, data || {});
  });
}
// #525 — una riga scritta in chat senza passare dal modello (la risposta a un
// comando con lo slash, il comando di terminale e il suo esito) entra
// nell'archivio come ogni altra battuta: l'utente l'ha letta dentro questa
// conversazione, e rileggendola deve ritrovarla. Una sola strada per tutti:
// due copie della stessa cosa sono due modi di farla divergere, ed è così che
// il terminale era rimasto fuori.
//
// La riga appartiene alla conversazione in cui l'utente l'ha PROVOCATA, non a
// quella aperta quando è pronta: chi la produce prende la targa (`chatDellaRiga`)
// al momento del comando e la passa qui. Un comando lento più un ritorno alla
// home la mettevano nella chat sbagliata, o in una chat nuova mai fatta.
const archiviaRiga = (text, role, chat, esterno) => {
  // L'intervista di benvenuto ha una conversazione sua e un modo suo di
  // finire: le sue righe le archivia lei.
  if (Accoglienza.isActive()) return null;
  const id = chat || ensureChatId();
  // Una chat che la scheda ha già lasciato: la riga è tardiva, e la bolla già a schermo è la sua (#1295).
  const tardiva = !!chat && chat !== chatId;
  if (tardiva) lasciateConRighe.add(chat);
  try {
    send({ type: MSG.FILO_CHAT_NOTE, id, text, role, ...(esterno ? { esterno } : {}), ...(tardiva ? { tardiva: true } : {}) })
      .then(() => Coda.allinea()).catch(() => {});
  } catch (_) {}
  return id;
};
const chatDellaRiga = () => (Accoglienza.isActive() ? null : ensureChatId());
// Una riga di una conversazione che qui non è più a schermo si archivia e
// basta: mostrarla riporterebbe l'utente dentro una chat che aveva chiuso.
const inChatAperta = (chat) => !chat || chat === chatId;

const PezziSistema = self.SN_DASH_SIS_PEZZI;
PezziSistema.init({ send, MSG });
Sistema.init({ send, MSG, ICONS: self.SN_ICONS, bozza: () => !!($('input')?.value || '').trim() });
// #2396 — il Bluetooth prende la colonna destra come la ricerca; chiuso, il fuoco torna nel campo della chat.
const Bluetooth = self.SN_DASH_BLUETOOTH;
Bluetooth.init({ send, MSG, ICONS: self.SN_ICONS, host: $('bluetoothApp'), chat: inputEl });
// #2400 — il Wi-Fi allo stesso modo, dalla voce della rete.
const Wifi = self.SN_DASH_WIFI;
Wifi.init({ ICONS: self.SN_ICONS, host: $('wifiApp'), chat: inputEl });
const Rete = self.SN_DASH_RETE;
Rete.init({ send, MSG, chiedi: (t, opz) => chiediDallaColonna(t, opz) });
const Batteria = self.SN_DASH_BATTERIA;
Batteria.init({ send, MSG, ICONS: self.SN_ICONS, host: $('batteriaApp'), chat: inputEl, chiedi: (t, opz) => chiediDallaColonna(t, opz) });
const Volume = self.SN_DASH_VOLUME;
Volume.init({ send, MSG, ICONS: self.SN_ICONS, host: $('volumeApp'), chat: inputEl });
// Le cartelle del computer (#4486), nella colonna o a tutta scheda: la barra resta questa.
const AppFile = self.SN_DASH_FILE;
Term.init({
  dashDir,
  inputEl,
  bubblesEl,
  makeBubble: (o) => makeBubble(o),
  goThread: () => goThread(),
  updateInputClass: () => Comandi.updateInputClass(),
  archiviaRiga,
  chatDellaRiga,
  segnaDaFuori,
});
Comandi.init({
  send,
  bubblesEl,
  inputEl,
  makeBubble: (o) => makeBubble(o),
  goHome: (o) => goHome(o),
  goThread: () => goThread(),
  autoGrowInput: () => autoGrowInput(),
  refreshLive: () => refreshLive(),
  archiviaRiga,
  chatDellaRiga,
  inChatAperta,
  isTerminalMode: () => Term.isEnabled(),
  getShell: () => Term.getShell(),
  getCwd: () => Term.getCwd(),
  runShellCommand: (command, chat, opzioni) => Term.runShellCommand(command, chat, opzioni),
  // Un comando a cui la persona ha detto no torna com'era, incollato compreso; quello che intanto ha scritto resta.
  rimettiNellaBarra: (testo, incollato) => {
    if (inputEl.value.trim()) return;
    inputEl.value = testo;
    segnaDaFuori(incollato !== false);
    autoGrowInput();
    Comandi.updateInputClass();
    inputEl.focus();
    inputEl.setSelectionRange(testo.length, testo.length);
  },
});
Accoglienza.init({
  $,
  send,
  bubblesEl,
  threadView,
  inputEl,
  makeBubble: (o) => makeBubble(o),
  stepTrace: (text) => Att.stepTrace(text),
  // L'accoglienza ha ridisegnato il centro: finita, il filo si rilegge e lei ne è il primo tratto (#869).
  goHome: () => goHome({ ricarica: true }),
  goThread: () => goThread(),
  resetHistory: (onbState) => {
    threadHistory = [];
    chiudiRipresa();
    aggiornaTasto();
    // #525 — l'intervista è UNA conversazione: la sua targa la dà lo stato
    // dell'intervista, non il sorteggio di questo caricamento di pagina.
    if (onbState) chatId = chatIdOnboarding(onbState);
  },
  pushHistory: (m) => { threadHistory.push(m); },
  // Un turno dell'intervista fermato altrove (un'altra scheda, prima di ricaricare): come qui, la riga e «riprendi».
  segnaFermato: () => {
    threadHistory.push({ role: 'filo', text: '', actions: [], interrotto: true, fermato: true });
    const nota = document.createElement('div');
    nota.className = 'dash-bubble-note dash-bubble-fermato';
    nota.textContent = globalThis.SN_CHAT_ERRORS.FERMATO_PRIMA;
    bubblesEl.appendChild(nota);
    ripresa = { nota, blocco: null };
    aggiornaTasto();
  },
  isSending: () => sending || chiusure.size > 0,
  // La conversazione dell'intervista è già quella a schermo: stessi messaggi, nello stesso ordine.
  giaAschermo: (state) => {
    const riga = (m) => `${m.role === 'filo' ? 'filo' : 'user'}\n${String(m.text || '').trim()}`;
    const loro = (Array.isArray(state && state.thread) ? state.thread : []).map(riga);
    const nostri = threadHistory.filter((m) => !m.interno && (m.role !== 'filo' || String(m.text || '').trim())).map(riga);
    // Un annuncio più vecchio di quello che è a schermo (l'intervista salvata a metà turno, consegnato dopo la
    // risposta) è già superato: ridisegnare butterebbe via le righe e i bottoni delle azioni (#592.2).
    // Un'intervista rifatta da capo ha un'altra targa: si ridisegna anche se comincia uguale, così la scheda rimasta
    // aperta su quella di prima si lega alla nuova e le sue risposte contano (#1297).
    if (chatIdOnboarding(state) !== chatId) return false;
    return loro.length <= nostri.length && loro.every((x, i) => x === nostri[i]);
  },
  beginSending: () => { sending = true; aggiornaTasto(); },
  runTurnAndContinue: (args) => runTurnAndContinue(args),
  // Niente da interrompere: in questa scheda l'utente non ha scritto e non ha davanti una conversazione (riaperta,
  // o continuata da un'altra scheda), che l'intervista cancellerebbe dallo schermo (#1297).
  nienteInCorso: () => !scrittoQui && !sending && body.dataset.state !== 'thread'
    && threadHistory.every((m) => m.spontaneo),
  // La scheda ha davanti una conversazione aperta: «Riprendiamola» non la sostituisce con l'intervista (#1297). La
  // home no: è il filo, che si rilegge intero quando l'intervista finisce.
  chatInCorso: () => sending || body.dataset.state === 'thread',
  // Filo può rispondere: la frase su perché non poteva se ne va, e coi suggerimenti la carta dell'uso (#869: senza
  // modello chiamato, la home li rilegge e basta).
  allApertura: () => { mostraSenzaModello(''); loadDashboard().catch(() => {}); },
  // Solo le bolle: nel filo ci sono anche i segni dei giorni e le righe delle azioni (#869).
  soloRisposteSenzaChiave: () => {
    const bolle = [...bubblesEl.querySelectorAll('.dash-bubble')];
    return bolle.some((b) => b.dataset.senzaChiave === '1')
      && bolle.every((b) => b.dataset.senzaChiave === '1' || b.classList.contains('dash-bubble-user'));
  },
  // Arrivato il modello, l'ultima domanda rimasta senza risposta parte come col suo «Riprova» (#1692.1): quello che
  // l'utente ha scritto non si perde. Le altre risposte «non posso rispondere» non sono più vere e se ne vanno.
  riprovaSenzaChiave: () => {
    const bolle = [...bubblesEl.querySelectorAll('.dash-bubble[data-senza-chiave="1"]')];
    const ultima = bolle.filter((b) => typeof b._riprovaConLaChiave === 'function').at(-1);
    if (!ultima) return false;
    for (const b of bolle) if (b !== ultima) b.remove();
    ultima._riprovaConLaChiave();
    return true;
  },
  // Arrivano col messaggio appena scritto: la loro età parte da adesso.
  setSuggestions: (list) => { suggestions = list; suggerimentiDel = new Date().toISOString(); suggerimentiDelModello = true; renderSuggestions(); },
  loadDashboard: () => loadDashboard(),
  // Una bozza o un allegato in sospeso sono dell'utente: un clic su una scelta non li manda via con sé.
  rispondi: (testo) => {
    if (sending || inputEl.value.trim() || pendingImages.length || pendingFiles.length || inArrivo.length || riferimenti.length || Rispondi.commenti()) return false;
    submitMessage(testo);
    return true;
  },
});
const Ascolto = self.SN_DASH_ASCOLTO;
Ascolto.init({ send, avviso: Carte.avviso, disegna: Carte.disegna, volume: () => Sistema.apri('volume') });
const Posta = self.SN_DASH_POSTA;
Posta.init({ send, avviso: Carte.avviso, disegna: Carte.disegna });
const Riavvio = self.SN_DASH_RIAVVIO;
Riavvio.init({ send, errore: Carte.avvisoErrore, apri: Carte.apri, disegna: Carte.disegna, aggiorna: () => refreshLive() });
const casellaAlSicuro = self.SN_CASELLE.crea();
casellaAlSicuro.registra('casella', diCasella);
const Suggerimenti = self.SN_DASH_SUGGERIMENTI;
Suggerimenti.init({
  onSuggestionClick: (s, vicino, posizione) => onSuggestionClick(s, vicino, posizione),
  aggiornaSuggerimenti: () => loadDashboard({ force: true }).catch(() => {}),
  iconaDelSito: (url, opz) => iconaDelSito(url, opz),
});
// La colonna delle app che può diventare una barra a scomparsa (#4310).
const BarraApp = self.SN_DASH_BARRA_APP;
BarraApp.init({ send, dash: $('dash'), destra: $('destra'), form: $('inputForm'), filo: bubblesEl, input: inputEl });
Carte.init({
  send,
  accadeEl,
  tieniEl: $('tieni'),
  altroEl: $('altro'),
  refreshLive: () => refreshLive(),
  apriRicerca: () => Cerca.apri(),
  apriFile: (o) => AppFile.apri(o),
  decoraProfilo: (btn, ic) => decoraProfilo(btn, ic),
  apriNelFilo: (o) => apriNelFilo(o),
  scriviNelCampo: (t) => scriviNelCampo(t),
  // Il lavoro che si vede già al centro è quello che gira in questa scheda: la stessa conversazione, continuata in una
  // scheda nuova (#869), lì non lo mostra.
  chatCorrente: () => (sending ? chatId : null),
  editorDalCampo: () => EditorCampo.apri(),
  ridotta: (si) => BarraApp.accoglienza(si),
  finito: () => BarraApp.rivedi(),
});
// Il campo che diventa l'Editor (#2389): la bozza lascia il campo, e se l'editor non la prende ci torna.
const EditorCampo = self.SN_DASH_EDITOR_CAMPO;
EditorCampo.init({
  send, input: inputEl, form: $('inputForm'),
  svuota: () => { inputEl.value = ''; autoGrowInput(); Comandi.updateInputClass(); },
  riempi: (t) => scriviNelCampo(inputEl.value.trim() ? `${t}\n${inputEl.value}` : t),
  apriEditor: () => Carte.apriEditor(),
});
const Tastiera = self.SN_DASH_TASTIERA;
Tastiera.init({
  send, input: inputEl, dash: $('dash'),
  campo: () => (Cerca.aperta() ? $('cercaInput') : null),
  impostazioni: () => impostazioniHome,
  usa: (id) => Carte.usa(id),
});
AppFile.init({
  send, dash: $('dash'), host: $('fileApp'), doc: $('fileDoc'), proposta: $('fileProposta'), bolle: bubblesEl, campo: inputEl, tasto: sendBtn,
  impostazioni: () => impostazioniHome,
  aggiornaTasto: () => aggiornaTasto(),
  // Le parole sono di un messaggio già cominciato, o di un comando: non si cercano.
  siCerca: () => !Accoglienza.isActive() && !pendingImages.length && !pendingFiles.length && !inArrivo.length && !riferimenti.length && !Rispondi.inCorso() && !/^[/$]/.test(inputEl.value),
  aspetta: () => !!(pendingImages.length || pendingFiles.length || riferimenti.length || Rispondi.commenti()),
  // A barra vuota Invio è del tasto che si vede: ferma o riprende Filo.
  invioOccupato: () => sending || !!ripresa,
  percorsoDelFile: (f) => percorsoDelFile(f),
  chiedi: (t) => chiediDallaColonna(t),
});
// I collegamenti dell'utente, app della griglia (#2711).
const BarraSiti = self.SN_DASH_BARRA_SITI;
BarraSiti.init({
  send,
  griglia: $('altro'),
  iconaDelSito: (url) => iconaDelSito(url),
});
window.addEventListener('focus', ridiciRigaRipiego);
document.addEventListener('visibilitychange', ridiciRigaRipiego);
// Ogni collegamento web o di posta della pagina (risposte, bottoni) passa da apriProposta, anche col tasto centrale.
const apriDaCollegamento = (e) => {
  if (e.type === 'auxclick' && e.button !== 1) return;
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a || !/^(?:https?|mailto|tel|sms):/i.test(a.href)) return;
  // Una pagina chiusa nel filo si riapre com'era, dalla sua voce d'archivio: ci pensa il suo clic.
  if (e.type === 'click' && a.classList.contains('dash-pagina')) return;
  e.preventDefault();
  e.stopPropagation();
  apriProposta(a.href, a);
};
document.addEventListener('click', apriDaCollegamento, true);
document.addEventListener('auxclick', apriDaCollegamento, true);
// Un'apertura chiesta dal menu del tasto destro la ferma il main: la riga va accanto al collegamento di quel menu.
let ultimoTastoDestro = null;
document.addEventListener('contextmenu', (e) => {
  ultimoTastoDestro = e.target && e.target.closest ? e.target.closest('a[href]') : null;
}, true);

// Un ricalcolo spinto dal main mentre la richiesta è in volo è più nuovo della sua risposta, e uno arrivato
// prima vale quanto la cache che la risposta servirebbe: i suggerimenti che ha portato restano («Aggiorna» no).
let giroDashboard = 0;
let spinteDashboard = 0;
// #870.1 — i riferimenti in coda al messaggio dell'utente si vedono come gettoni, col contenuto al passaggio.
const testoSenzaRiferimenti = (text) => self.SN_RIFERIMENTI_CHAT.separa(text).testo.replace(/\s+$/, '');

// Un solo listener delegato: i link di Filo aprono una NUOVA SCHEDA invece di navigare via la
// pagina interna.
// L'etichetta di una fonte apre la pagina sulla frase dalla stessa porta dei collegamenti della chat (#2383).
self.SN_FONTI_CITATE?.aggancia(document, (url, el) => apriProposta(url, el));
// Le immagini delle risposte (#2272): clic per ingrandire, il carosello scorre, la pagina d'origine dalla stessa porta.
const ingrandisciFoto = (src, _img, fila) => openLightbox(src, fila);
self.SN_IMMAGINI_RISPOSTA?.aggancia(document, { apriPagina: (url, el) => apriProposta(url, el), ingrandisci: ingrandisciFoto, sfondo: self.SN_SFONDO_PROPOSTE.metti });
self.SN_SFONDO_PROPOSTE.init({ ingrandisci: ingrandisciFoto });

bubblesEl.addEventListener('click', (e) => {
  const a = e.target && e.target.closest && e.target.closest('a.filo-md-link');
  if (!a || !bubblesEl.contains(a)) return;
  const url = a.getAttribute('href');
  if (!url) return;
  e.preventDefault();
  e.stopPropagation();
  send({ type: MSG.OPEN_URL, url, via: 'chat' });
});

// #2388 — le spiegazioni al passaggio, anche nelle conversazioni delle app sulla home; «Spiegami di più» va alla
// chat della home solo dalle sue bolle.
self.SN_SPIEGAZIONI?.attacca(document.body, {
  chiedi: (testo) => submitMessage(testo, { soloTesto: true }),
  puoChiedere: (parola) => bubblesEl.contains(parola),
  apriLink: (url) => send({ type: MSG.OPEN_URL, url, via: 'chat' }),
});

// L'esito del riscatto da dire in chat, o `null` se il messaggio non portava un invito: «non esiste» su una frase
// qualsiasi («Cara Sara, come va?») vuol dire solo che non era un codice, e resta la risposta di sempre.
const NON_ERA_UN_INVITO = new Set(['invalid_code', 'bad_code', 'not_reachable', 'no_identity', 'internal']);
// Quello che un messaggio dell'utente aveva nel campo quando è partito: «Modifica» lo rimette lì (#2096).
const composizioni = new WeakMap();
stopBtn.addEventListener('click', () => { if (!quadratoAppena()) fermaTurno(); inputEl.focus(); });
aggiornaTasto();
self.SN_VOCI_PAGINA = Array.isArray(self.SN_VOCI_PAGINA) ? self.SN_VOCI_PAGINA : [];
if (!self.SN_VOCI_PAGINA.includes(vociAttesa)) self.SN_VOCI_PAGINA.push(vociAttesa);
document.addEventListener('copy', () => {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  contaCopia(r.startContainer, r.endContainer);
});
document.addEventListener('filo-copia', (e) => {
  const sel = document.getSelection();
  const r = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
  contaCopia(...(r ? [r.startContainer, r.endContainer] : []), e.target);
});
// Un seguito in attesa sembra già mandato (#1296.1): il main lo serba finché parte, torna nella casella o il turno lo
// legge. Ricaricata, questa scheda lo riprende (`riprendiSeguitiOrfani`); chiusa, resta nella conversazione.
const PAGINA = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
// Un seguito in attesa resta in fondo: quello che il turno aggiunge intanto (la risposta, una riga) gli va sopra.
new MutationObserver((mutazioni) => {
  if (!seguiti.length) return;
  const altro = mutazioni.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !n.classList.contains('dash-bubble-attesa')));
  if (!altro) return;
  for (const s of seguiti) if (s.bolla.parentNode === bubblesEl) bubblesEl.appendChild(s.bolla);
}).observe(bubblesEl, { childList: true });
if (!self.SN_VOCI_PAGINA.includes(vociSeguito)) self.SN_VOCI_PAGINA.push(vociSeguito);

// ===== Image paste / drop (multi-immagine) =====
const imgPreviewsEl = $('imgPreviews');
const nomeDaPercorso = (p) => String(p || '').split(/[\\/]/).pop() || String(p || '');
// Oltre il tetto un'immagine dal disco entra come file col suo percorso; senza percorso, o in un formato che il
// modello non legge, si ridisegna come nell'Aiuto (#1623). In fila, così le anteprime tengono l'ordine del gesto.
// `prendi`: una promessa del Blob (un'immagine che si sta ancora scaricando), o di { motivo } se non è arrivata.
let immaginiInFila = Promise.resolve();
inputForm.addEventListener('paste', (e) => {
  testoIncollato = e.target === inputEl ? (e.clipboardData?.getData('text/plain') ?? null) : null;
  const immagini = window.SN_FORME.immaginiIncollate(e.clipboardData);
  if (!immagini.length) return;
  e.preventDefault();
  for (const f of immagini) handleImageFile(f);
});
// Immagini da «Incolla → cronologia» del menu Filo: Ctrl+V passa dal listener 'paste' qui
// sopra, il menu dispatcha invece questo evento custom.
inputForm.addEventListener('filo:paste-image', (e) => {
  if (e.detail?.blob) {
    e.preventDefault();
    handleImageFile(e.detail.blob);
  }
});
// #2085 — una scheda lasciata sul campo diventa un gettone in linea col testo.
const Gettoni = window.SN_SCHEDE_IN_CHAT ? window.SN_SCHEDE_IN_CHAT.campo(inputEl, azioniGettone) : null;
if (Gettoni && window.SN_SCHEDA_TRASCINATA) {
  window.SN_SCHEDA_TRASCINATA.registraChat(inputForm, (s) => {
    if (Accoglienza.isActive()) return false;
    const ok = Gettoni.aggiungi(s);
    if (ok) autoGrowInput();
    return ok;
  });
}
// Un file lasciato sul campo o in qualunque altro punto della home: un file trovato da Filo in chat entra come quelli
// dal disco. Torna se c'erano file.
// I content script delle pagine di Filo arrivano dopo questo file: il modulo si chiede al momento.
const daChat = (dt) => !!self.SN_TRASCINO_INTERNO?.porta(dt, 'file');
// Da dove veniva e se è servito, per i contatori (#1471): mai cosa porta. Sul campo e fuori conta uguale.
const contaNellaChat = (dt, usato) => {
  const ev = self.SN_GESTI && self.SN_GESTI.rilascio(dt, 'chat_home', usato);
  if (ev) send({ type: MSG.CONTATORI_EVENTO, ...ev });
};
// Fuori dal campo il rilascio va alla chat se nessun altro lo vuole (#1623), e finché si trascina il campo si accende:
// si vede dove andrà a finire.
const portaFile = (dt) => Array.from(dt?.types || []).includes('Files') || daChat(dt);
// Un indirizzo può essere un'immagine presa da una pagina (#1623.1) o un collegamento: lo dice solo il rilascio, e
// per un collegamento il campo non si accende.
const forseDaPagina = (dt) => !!self.SN_INDIRIZZI_TRASCINATI?.forseImmagine(dt);
const spegniBersaglio = () => inputForm.classList.remove('dash-input-bersaglio');
// Un riferimento lasciato sulla conversazione (il gomitolo di un'altra chat, #1394) va nel campo come lasciato lì; quello
// partito da questa chat no: porterebbe la chat dentro sé stessa.
const rifSullaChat = (e) => !!self.SN_TRASCINO_INTERNO?.porta(e.dataTransfer, 'riferimento') && !Gomitolo.inMano()
  && !!(e.target && e.target.closest && e.target.closest('.dash-bubbles'));
// Sulla home a riposo un video si apre nel suo lettore (#3491); sul campo e in una conversazione resta un allegato.
const videoAlLettore = (e) => !e.target?.closest?.('#inputForm') && !document.documentElement.classList.contains('dash-accanto')
  && !document.querySelector('.dash-bubbles .dash-bubble');
// Un audio diventa un allegato solo sulla casella; altrove la home non lo accetta, e il preload lo apre nel lettore (#3492).
const perIlLettore = (e) => !inputForm.contains(e.target) && !!self.SN_TIPI_IMMAGINE?.soloAudio(e.dataTransfer);
document.addEventListener('dragover', (e) => {
  if (perIlLettore(e)) { spegniBersaglio(); return; }
  const file = portaFile(e.dataTransfer) || rifSullaChat(e);
  if (!file && !forseDaPagina(e.dataTransfer)) return;
  if (self.SN_LETTORE_VIDEO?.inArrivo(e.dataTransfer) && videoAlLettore(e)) spegniBersaglio();
  else if (file) inputForm.classList.add('dash-input-bersaglio');
  if (e.defaultPrevented) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) spegniBersaglio(); });
document.addEventListener('dragend', spegniBersaglio);
document.addEventListener('drop', (e) => {
  spegniBersaglio();
  if (e.defaultPrevented) return;
  if (rifSullaChat(e)) { e.preventDefault(); contaNellaChat(e.dataTransfer, riferimentoNelCampo(e.dataTransfer)); return; }
  if (!portaFile(e.dataTransfer)) {
    if (forseDaPagina(e.dataTransfer) && immagineDaPagina(e.dataTransfer)) { e.preventDefault(); contaNellaChat(e.dataTransfer, true); }
    return;
  }
  e.preventDefault();
  // Una cartella fuori dal campo si apre; sul campo entra nel messaggio.
  if (!inputForm.contains(e.target) && AppFile.lasciata(e.dataTransfer)) return;
  if (videoAlLettore(e)) {
    const files = Array.from(e.dataTransfer.files || []);
    const percorsi = files.filter((f) => self.SN_LETTORE_VIDEO?.eVideo(f.name)).map(percorsoDelFile).filter(Boolean);
    if (percorsi.length && percorsi.length === files.length) { send({ type: MSG.LETTORE_VIDEO_APRI_FILE, percorsi }).catch(() => {}); return; }
  }
  if (fileNelCampo(e.dataTransfer)) contaNellaChat(e.dataTransfer, true);
});
inputForm.addEventListener('dragover', (e) => { e.preventDefault(); });
// Un file diventa un allegato; un testo trascinato (una voce della colonna destra, una frase da
// un'altra scheda) entra nel campo dove sta il cursore. Il dragover qui sopra dice a Chromium che il
// trascinamento lo gestisce la pagina, e allora il campo non inserisce più niente da sé.
inputForm.addEventListener('drop', (e) => {
  e.preventDefault();
  if (riferimentoNelCampo(e.dataTransfer) || fileNelCampo(e.dataTransfer)) { contaNellaChat(e.dataTransfer, true); return; }
  const testo = e.dataTransfer?.getData('text/plain') || '';
  contaNellaChat(e.dataTransfer, !!testo);
  testoNelCampo(testo);
});

// Lightbox: click su un'immagine per ingrandirla
let lightboxEl = null;
// `fila`: le foto dello stesso carosello (#2272), che le frecce della tastiera scorrono restando ingrandite.
let filaLightbox = [];
// Esc e frecce li gestisce il lettore finché la foto si legge; una foto che non si apre deve chiudersi lo stesso.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || !lightboxEl?.classList.contains('open')) return;
  e.preventDefault();
  closeLightbox();
});
// «Modifica la foto» dal tasto destro su una foto della chat o su quella ingrandita (#2347): ingrandita qui, con gli strumenti.
document.addEventListener('filo-ritocca', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG' || !img.closest('.dash-bubble, #lightbox')) return;
  e.preventDefault();
  if (!img.closest('#lightbox')) openLightbox(img.currentSrc || img.src);
});
// Chiesta in chat, la modifica va alla foto ingrandita o all'ultima della conversazione. Le icone dei siti non sono foto.
self.SN_FOTO_PROPOSTE?.daChat(() => {
  if (!lightboxEl?.classList.contains('open')) {
    const ultima = [...document.querySelectorAll('.dash-bubble img')].filter((i) => i.naturalWidth >= 96 && i.naturalHeight >= 96).pop();
    if (!ultima) return null;
    openLightbox(ultima.currentSrc || ultima.src);
  }
  return fotoLightbox.proposte;
});
// «Altro: chiedi a Filo» dal menu di un'icona (#2556): qui la chat è già aperta, e l'azione ci entra come riferimento.
document.addEventListener('filo-riferimento', (e) => {
  if (aggiungiRiferimento(e.detail)) e.preventDefault();
});

// Il tasto che aspetta le immagini (#1623.4): un clic annulla l'invio chiesto, e il messaggio resta nel campo.
sendBtn.addEventListener('click', (e) => {
  if (sendBtn.dataset.modo !== 'aspetta') return;
  e.preventDefault();
  aspettaInvio = false;
  aggiornaTasto();
  inputEl.focus();
});
inputForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  // Mentre Filo lavora l'invio non ha tasto (c'è il quadrato): arriva qui solo dal microfono, e fa quello di Invio.
  if (sending) {
    if (inArrivo.length) { aspettaInvio = true; return; }
    if (inputEl.value.trim() || pendingImages.length || pendingFiles.length || riferimenti.length || Rispondi.commenti()) accodaSeguito();
    return;
  }
  const text = inputEl.value.trim();
  // Con immagini ancora in preparazione la domanda aspetta e parte con tutte (#1623.4): mai una parte sì e una no.
  if (inArrivo.length) { aspettaInvio = true; aggiornaTasto(); return; }
  // Il secondo colpo di chi ha appena fermato (clic o Invio) non riprende: il menu, scelta deliberata, sì.
  if (!text && pendingImages.length === 0 && pendingFiles.length === 0 && !riferimenti.length && !Rispondi.commenti()) { if (!appenaFermato()) riprendi(); return; }
  const bolle = bubblesEl.childElementCount;
  if (!testoDelModello && await comandoLocale(text, { incollato: testoDaFuori })) { if (!inputEl.value) testoDaFuori = false; barra?.localeFatto(bolle); return; }
  submitMessage(text);
});

// Invio manda, Shift+Invio va a capo: il campo è una textarea, quindi Invio di suo andrebbe a
// capo. `isComposing` evita di mandare a metà di una composizione IME.
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    // Invio tenuto premuto è un colpo solo: la ripetizione non ferma e poi riprende, né rimanda.
    // Nella barra (#4303) la chat non si vede: a casella vuota non ferma e non riprende niente.
    if (e.repeat || barra?.vuota()) return;
    // Mentre Filo lavora, con qualcosa nella casella Invio manda un seguito (#1296); a casella vuota è il quadrato.
    if (sending) {
      if (inArrivo.length) aspettaInvio = true;
      else if (inputEl.value.trim() || pendingImages.length || pendingFiles.length || riferimenti.length || Rispondi.commenti()) accodaSeguito();
      else if (!quadratoAppena()) fermaTurno();
      return;
    }
    inputForm.requestSubmit ? inputForm.requestSubmit() : inputForm.dispatchEvent(new Event('submit'));
  }
});
// Il campo cambia larghezza anche senza che si scriva (finestra, pila degli avvisi accanto): le righe vanno ricontate.
let larghezzaCampo = 0;
new ResizeObserver(() => {
  const w = inputEl.clientWidth;
  if (w === larghezzaCampo) return;
  larghezzaCampo = w;
  if (inputEl.value) autoGrowInput();
}).observe(inputEl);
inputEl.addEventListener('focus', () => { Sistema.scrive({ entra: true }); });

// Evidenziazione live mentre si scrive: arancione = comando Filo (o sito),
// azzurro = comando shell (solo in modalità terminale).
inputEl.addEventListener('input', (e) => {
  testoDaFuori = testiDiAltri.dopoInput(e.inputType, inputEl.value, testoDaFuori);
  testoDelModello = richiesteDelModello.dopoInput(e.inputType, inputEl.value, testoDelModello);
  Comandi.updateInputClass(); autoGrowInput(); Sistema.scrive(); aggiornaTasto();
  // Ctrl+V porta il testo nell'evento `paste`, l'Incolla del menu di Filo in `data`.
  if (e.inputType === 'insertFromPaste') {
    const incollato = typeof e.data === 'string' ? e.data : testoIncollato;
    testoIncollato = null;
    if (incollato) pezziDaFuori.push(incollato);
    Term.virgoletteSuInserito(incollato, inputEl.selectionEnd);
  } else if (e.inputType === 'insertFromDrop' && typeof e.data === 'string') pezziDaFuori.push(e.data);
});

// Il tasto microfono: si parla, e la richiesta parte come col tasto d'invio (o resta da correggere).
// La scorciatoia vale in tutta la home, che è la sua chat. Mentre Filo lavora parte come seguito (#1296): non aspetta.
window.SN_VOCE_CHAT?.collega({
  campo: inputEl, contenitore: inputForm, prima: sendBtn, ambito: document,
  invia: () => (inputForm.requestSubmit ? inputForm.requestSubmit() : inputForm.dispatchEvent(new Event('submit'))),
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === MSG.CHAT_ALLEGA && msg.dove === 'casa') {
    // Le immagini lasciate sulla fila delle schede o sulla barra (#1623), già lette dal main. Un lotto arriva in due
    // tempi (#1623.4): prima quante sono, che hanno subito il loro segnaposto, poi le immagini.
    const lotto = typeof msg.lotto === 'string' ? msg.lotto.slice(0, 64) : '';
    const attese = Math.min(200, Math.max(0, Math.floor(Number(msg.attese) || 0)));
    if (lotto && attese && !msg.fine) {
      if (!inArrivo.some((x) => x.lotto === lotto)) for (let i = 0; i < attese; i++) nuovoPosto('', lotto);
      renderImagePreviews();
      return;
    }
    const posto = (nome) => {
      const s = lotto && inArrivo.find((x) => x.lotto === lotto && !x.preso);
      if (s) { s.preso = true; s.nome = nome; return s; }
      return null;
    };
    for (const im of Array.isArray(msg.immagini) ? msg.immagini : []) {
      if (im && /^data:image\//i.test(String(im.dataUrl || ''))) {
        const nome = typeof im.nome === 'string' ? im.nome.slice(0, 260) : '';
        handleImageFile(window.SN_IMMAGINI_CHAT?.blobDa(im.dataUrl), typeof im.percorso === 'string' ? im.percorso : '', { posto: posto(nome) });
      }
    }
    if (lotto) {
      const resto = inArrivo.filter((x) => x.lotto === lotto && !x.preso);
      if (resto.length) { inArrivo = inArrivo.filter((x) => !resto.includes(x)); renderImagePreviews(); }
      if (aspettaInvio && !inArrivo.length) inviaAspettato();
    }
    for (const p of Array.isArray(msg.file) ? msg.file : []) if (typeof p === 'string') addPendingFile(p);
    if (Number(msg.grandi) > 0) avvisaNonEntrate('grandi', Math.floor(Number(msg.grandi)));
    if (Number(msg.nonScaricate) > 0) avvisaNonEntrate('nonScaricate', Math.floor(Number(msg.nonScaricate)), typeof msg.motivo === 'string' ? msg.motivo : '');
    inputEl.focus();
  } else if (msg?.type === MSG.USCITA_FERMATA && msg.frase) {
    const vicino = ultimoTastoDestro && ultimoTastoDestro.isConnected ? ultimoTastoDestro : null;
    notaFermata(String(msg.frase), vicino);
  } else if (msg?.type === MSG.FILO_CONFERMA_RISPOSTA) {
    Conferme.annuncio(msg, PAGINA);
  } else if (msg?.type === MSG.FILO_TURNO_LASCIATO) {
    if (msg.chat === chatId) riagganciaTurno().catch(() => {});
    Term.righeDisegnate();
  } else if (msg?.type === MSG.TAB_IN_VISTA && msg.inVista) {
    if (turnoLasciato) riagganciaTurno().catch(() => {});
    Conferme.riprendiLasciate();
    Term.righeDisegnate();
  } else if (msg?.type === MSG.FILO_LIVE_UPDATED) {
    refreshLive().catch(() => {});
  } else if (msg?.type === MSG.ICONA_SCHEDA) {
    Att.iconaDellaScheda(msg.sito, msg.dato);
  } else if (msg?.type === MSG.SISTEMA_AGGIORNATO) {
    Sistema.aggiornato(msg.stato);
  } else if (msg?.type === MSG.SISTEMA_ELENCO) {
    Sistema.elencoArrivato(msg);
  } else if (msg?.type === MSG.SISTEMA_WIFI_CHIEDE &&typeof msg.rete === 'string') {
    Wifi.chiediPasswordDi(msg.rete);
  } else if (msg?.type === MSG.SISTEMA_ABBINA) {
    Bluetooth.codice(msg);
  } else if (msg?.type === MSG.FILO_PARLA && msg.chat) {
    filoParla(msg);
  } else if (msg?.type === MSG.FILO_LEZIONI_IMPARATE && msg.chat) {
    lezioniImparate(msg);
  } else if (msg?.type === MSG.FILO_VAI_A && typeof msg.chat === 'string' && msg.chat) {
    vaiAlPunto(msg).catch(() => {});
  } else if (msg?.type === MSG.FILO_CHATS_UPDATED && msg.rimessa) {
    Coda.rimettiChat(msg.rimessa).catch(() => {});
  } else if (msg?.type === MSG.FILO_CHATS_UPDATED && msg.nascosta) {
    // #1295 — nascosta da qui, da un'altra scheda o a parole: esce dalla vista, e se è quella in corso il messaggio dopo ne apre una nuova.
    Coda.nascostaAltrove(msg.nascosta);
    if (msg.nascosta === chatId) {
      lasciaLaChat();
      if (body.dataset.state === 'thread') {
        const nota = document.createElement('div');
        nota.className = 'dash-bubble-note';
        const riga = [...bubblesEl.querySelectorAll('.dash-nascosta')].some((n) => n.dataset.nascosta === msg.nascosta);
        nota.textContent = `Questa conversazione è nascosta: la rimetti ${riga ? 'da «Rimetti» qui sopra' : 'cercandola nel filo'}. Quello che scrivi da adesso apre una chat nuova.`;
        bubblesEl.appendChild(nota);
        bubblesEl.scrollTop = bubblesEl.scrollHeight;
      }
    }
  } else if (msg?.type === MSG.FILO_CHATS_UPDATED && msg.finita) {
    // #1443.2 — chiusa apposta in un'altra home: qui non si continua, il messaggio dopo ne apre una nuova.
    if (msg.finita === chatId) {
      lasciaLaChat();
      if (body.dataset.state === 'thread') {
        const nota = document.createElement('div');
        nota.className = 'dash-bubble-note';
        nota.textContent = 'Questa conversazione è stata chiusa in un\'altra scheda. Quello che scrivi da adesso apre una chat nuova.';
        bubblesEl.appendChild(nota);
        bubblesEl.scrollTop = bubblesEl.scrollHeight;
      }
    }
  } else if (msg?.type === MSG.FILO_CHATS_UPDATED && msg.cancellata) {
    cancellate.add(msg.cancellata);
    Coda.cancellata(msg.cancellata);
    // #525 — qualcuno ha tolto dal filo (un'altra scheda, la chat) la conversazione che
    // sta ancora qui a schermo. Continuare a scriverci dentro la farebbe
    // rinascere con la stessa targa e i messaggi di prima persi: l'opposto
    // di quello che l'utente ha chiesto. Da qui in poi è una chat nuova — e
    // lo diciamo, perché una cosa cancellata altrove non deve succedere di
    // nascosto.
    if (msg.cancellata === chatId) {
      lasciaLaChat();
      if (body.dataset.state === 'thread') {
        const nota = document.createElement('div');
        nota.className = 'dash-bubble-note';
        nota.dataset.turno = ''; // resta quando se ne va il turno ancora in corso
        nota.textContent = 'Questa conversazione è stata tolta dal filo. Quello che scrivi da adesso apre una chat nuova.';
        bubblesEl.appendChild(nota);
        bubblesEl.scrollTop = bubblesEl.scrollHeight;
      }
    }
  } else if (msg?.type === MSG.FILO_ONBOARDING_UPDATED) {
    // #524 — un'altra scheda ha fatto avanzare la stessa intervista: qui la
    // conversazione si riallinea invece di restare ferma a com'era.
    Accoglienza.onboardingUpdated(msg.onboarding);
  } else if (msg?.type === MSG.FILO_ONBOARDING_DONE) {
    // #524 — intervista finita: la chat lascia il posto alla prima home
    // personale, già costruita col profilo appena imparato.
    Accoglienza.onboardingDone(msg);
  } else if (msg?.type === MSG.FILO_DASHBOARD_UPDATED) {
    // #155 — il ricalcolo in background della home è pronto: aggiorna
    // messaggio + suggerimenti senza rifare la chiamata all'LLM.
    if (Accoglienza.isActive()) return; // l'intervista è ancora a schermo
    giroDashboard++;
    spinteDashboard++;
    // La frase arriva solo senza un modello (handlers/wallet.js): con un modello se ne va.
    mostraSenzaModello(msg.message || '', msg.spiega, msg.configAssente);
    suggestions = Array.isArray(msg.suggestions) ? msg.suggestions : [];
    suggerimentiDel = msg.ts || null;
    suggerimentiDelModello = !(msg.senzaChiave || msg.message);
    renderSuggestions();
    // La home si rifà da sola anche quando arriva un modello (invito, chiave propria): l'intervista
    // che lo aspettava parte qui, non alla prossima scheda.
    Accoglienza.maybeOpenOnboardingLater().catch(() => {});
  } else if (msg?.type === MSG.SETTINGS_UPDATED) {
    if (msg.settings) { impostazioniHome = msg.settings; Comandi.impara(msg.settings.paroleBarra); }
    applySavedTheme().catch(() => {});
    if (msg.settings) Sistema.applicaImpostazioni(msg.settings);
    if (msg.settings && msg.settings.terminal) Term.applySettings(msg.settings.terminal);
    if (msg.settings && msg.settings.autonomia) Accoglienza.aggiornaSceltaAutonomia(msg.settings.autonomia.livello);
    if (msg.settings && msg.settings.contatori) Accoglienza.aggiornaSceltaContatori(msg.settings.contatori.attivi !== false);
    if (msg.settings && msg.settings.security && msg.settings.security.privacy) {
      Accoglienza.aggiornaSceltaPrivacy(msg.settings.security.privacy.livello);
    }
  } else if (msg?.type === MSG.AUTH_CHANGED) {
    // Login/logout fatto altrove (es. dal menu profilo): aggiorna l'avatar.
    Comandi.setOwner(msg.signedIn && msg.isAdmin);
    applyAccountProfile(msg.signedIn ? msg.profile : null);
    // #524 — l'accoglienza aspettava un modello: appena l'accesso lo rende
    // disponibile, Filo si presenta subito invece di rimandare alla prossima
    // scheda nuova.
    if (msg.signedIn) Accoglienza.maybeOpenOnboardingLater();
  } else if (msg?.type === MSG.USO_CAMBIATO) {
    // Un invito riscattato da fuori (#651): il link aperto da un'altra
    // applicazione, o l'invito che aspettava questa installazione al primo
    // avvio. La spinta arriva a tutte le home: lo racconta chi lo prende.
    inCodaPopup(chiediBenvenuto);
    // Con l'invito arriva anche il modo di rispondere: l'accoglienza che
    // aspettava parte adesso, come già fa all'accesso. Senza, chi entrava con
    // un invito la vedeva solo alla scheda dopo (#663).
    Accoglienza.maybeOpenOnboardingLater();
  } else if (msg?.type === MSG.FILO_READY_CHANGED) {
    // Adesso Filo ha (o non ha più) un modello da chiamare. La home aperta si
    // rifà da sé: chi aspettava la configurazione condivisa, che arriva dalla
    // rete dopo l'avvio, restava sul cartello «non posso rispondere» fino a
    // un ricaricamento (#663).
    risvegliaHome().catch(() => {});
  }
});

// Lo stesso avviso arriva da due strade (la spinta del main e la domanda
// all'apertura) e a ogni home aperta: lo racconta una scheda sola (#664),
// la prima che l'utente ha davanti. Una home dietro aspetta di tornare
// visibile, poi lo chiede al main, che lo dà a una sola.
// La home pronta per la scheda nuova (#1128) è caricata ma nessuno la guarda, e `document.hidden` in una scheda non
// cambia mai: lo sa dal main, e quello che va fatto davanti all'utente aspetta che diventi una scheda. Le home che
// sono già schede restano come prima.
let inRiserva = null;
send({ type: MSG.TAB_IN_VISTA_GET }).then((r) => !!(r && r.riserva), () => false).then((si) => {
  if (inRiserva !== null) return;
  if (si) inRiserva = true;
  else nonPiuRiserva();
});
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === MSG.TAB_IN_VISTA && msg.inVista && inRiserva !== false) nonPiuRiserva();
});
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === MSG.TAB_IN_VISTA && msg.inVista) segnaHomeVista();
});
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === MSG.CASA_RICHIESTA_PRONTA) richiestaDellAvviso(Accoglienza.isActive()).catch(() => {});
});
if (!ACCANTO) send({ type: MSG.TAB_IN_VISTA_GET }).then((r) => { if (!r || (r.inVista && !r.riserva)) segnaHomeVista(); }, () => segnaHomeVista());

// I popup dell'avvio si incatenano, mai sovrapposti: l'avviso dell'invito
// arriva quando arriva (quattro secondi dopo l'avvio), e può cadere in mezzo
// al recap di un aggiornamento.
let codaPopup = Promise.resolve();

// Si scioglie quando questa home ha avuto risposta sulle ricompense dell'avvio, o ha deciso di non chiederle:
// gli spec la aspettano invece di un tempo fisso (#1212).
let fineRicompenseAvvio = () => {};
const ricompenseAvvio = new Promise((ok) => { fineRicompenseAvvio = ok; });

// #525 — la scheda sta per sparire (chiusura della scheda o dell'app): è una
// chiusura di chat come le altre. Best-effort, perché a pagina che muore un
// messaggio può non partire: la rete di sicurezza vera è il giro di riordino
// all'avvio successivo (main.js → sweepPendingChats), che chiude e classifica
// le chat rimaste appese.
self.addEventListener('pagehide', () => {
  try { Comandi.lasciaNonRisolto(); Coda.fineRisali(); } catch (_) {}
  try {
    // Mentre l'intervista di benvenuto è in corso la scheda che sparisce non
    // chiude niente: l'intervista riprende dov'era alla prossima apertura, e
    // chiuderla qui vorrebbe dire pagare un titolo e un tipo a ogni
    // ricaricamento per una conversazione che non è finita.
    if (Accoglienza.isActive()) return;
    closeCurrentChat({ via: 'uscita' });
  } catch (_) {}
});

if (ACCANTO) avviaAccanto();

(async function init() {
  refreshAccountControl();
  await applySavedTheme();
  try {
    const settings = await self.SN_STORAGE?.getSettings?.();
    impostazioniHome = settings || null;
    Comandi.impara(settings?.paroleBarra);
    Sistema.applicaImpostazioni(settings);
    Term.setEnabled(!!settings?.terminal?.enabled);
    Term.setShell(settings?.terminal?.shell || 'powershell');
  } catch (_) {}
  if (Term.isEnabled()) await Term.initCwd();
  Term.applyTerminalMode();
  // #524 — intervista di benvenuto aperta (primo avvio, o ripresa a metà, o
  // rilanciata dalle Preferenze)? Allora la home non serve: quello che
  // l'utente deve vedere è la conversazione, dal punto in cui era rimasta. Il
  // segno "già accolto" NON si scrive qui — si scrive quando l'intervista
  // finisce, altrimenti chi chiude la finestra adesso non la rivede più.
  // Accanto a una pagina l'accoglienza non si apre: è la prima conversazione, e sta nella home.
  const onbState = ACCANTO ? null : await Accoglienza.fetchOnboarding();
  // #525 — una chat archiviata da riaprire (?chat=<id>). L'intervista di
  // benvenuto ha comunque la precedenza: è la PRIMA conversazione e va
  // finita, e durante l'intervista in archivio non c'è ancora niente.
  const reopenId = onbState ? null : chatIdFromUrl();
  const eventoId = onbState ? null : eventoFromUrl();
  if (!onbState && !ACCANTO) contaQuandoVista();
  // Suggerimenti, stato vivo e coda del filo insieme: niente di questo chiama il modello (#869).
  await Promise.all([
    onbState ? Promise.resolve() : loadDashboard().catch((e) => console.warn('[Filo] dashboard load', e)),
    refreshLive().catch((e) => console.warn('[Filo] live', e)),
    onbState ? Promise.resolve() : caricaFilo().catch((e) => console.warn('[Filo] coda del filo', e)),
  ]);
  // Una chat che non c'è più (cancellata da un'altra scheda) lascia il filo com'è.
  if (reopenId) await reopenChat(reopenId).catch((e) => { console.warn('[Filo] riapertura chat', e); return false; });
  if (eventoId) await vaiAlEvento(eventoId).catch((e) => { console.warn('[Filo] salto al punto del filo', e); return false; });
  if (onbState) await Accoglienza.openOnboarding(onbState);
  // Nessuna intervista aperta: se l'ultima si era chiusa a metà, la home lo
  // dice — finché l'utente non risponde a quella riga.
  else if (!ACCANTO) Accoglienza.refreshOnboardingNotice().catch(() => {});
  // Prima dei seguiti e di chi aspetta l'avvio: da qui in poi la home sa se Filo sta ancora lavorando.
  if (!onbState) await riagganciaTurno().catch((e) => console.warn('[Filo] turno della pagina di prima', e));
  await riprendiCasella().catch((e) => console.warn('[Filo] frase a metà', e));
  fineAvvio();
  if (ACCANTO) { fineRicompenseAvvio(); return; }
  richiestaDellAvviso(!!onbState).catch((e) => console.warn('[Filo] richiesta dall\'avviso', e));
  riprendiSeguitiOrfani().catch((e) => console.warn('[Filo] seguiti della pagina di prima', e));
  // Popup all'avvio, in fila (`raccontaAvvio`), dalla stessa coda del benvenuto
  // di un invito (#651), che arriva quando arriva. Con l'intervista di
  // benvenuto a schermo (#524) non parte niente: un popup sopra l'accoglienza
  // è la prima cosa che l'utente vedrebbe di Filo.
  // Il benvenuto di un invito può essere arrivato PRIMA che questa pagina
  // fosse in ascolto: al primo avvio il riscatto si chiude in pochi secondi,
  // mentre la home si sta ancora aprendo, e la spinta del main non trova
  // nessuno. Chiederlo all'apertura non costa un giro dal server (l'avviso
  // è scritto in locale) e non dipende più da chi arriva prima.
  inCodaPopup(chiediBenvenuto);
  if (onbState) { fineRicompenseAvvio(); return; }
  inCodaPopup(async () => {
    // Recap e ringraziamento non li prende la home pronta per la scheda nuova: si consumerebbero dove nessuno li guarda.
    await quandoVisibile();
    await raccontaAvvio();
  });
})();

// Hook per i test Playwright: rende azioni come farebbe una bolla di chat, senza l'LLM.
window.__filoDashActions = {
  renderActions: Att.renderActions,
  // Le parole dell'utente che una conferma rimanda al main: un segreto che ha scritto lui può uscire (#810).
  scriveUtente: (testo) => { threadHistory.push({ role: 'user', text: String(testo || '') }); },
  applyCommandCwd: Term.applyCommandCwd,
  getCwd: Term.getCwd,
  refreshAccountControl,
  ricompenseAvvio: () => ricompenseAvvio,
};
