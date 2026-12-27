// Finestra principale e finestra incognito: la BrowserWindow che ospita la
// shell (barra in alto) e una WebContentsView per ogni scheda.

const { BrowserWindow, session } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { TabManager } = require('./tabs');
const { collegaScorciatoie } = require('./shortcuts');
const { registerFiloProtocolForSession } = require('./protocol');
const SfondoDelTema = require('./sfondoDelTema');
const ProcessoDellaBarra = require('./processoDellaBarra');

const SHELL_HEIGHT = 88;

// Finestre invisibili nei test: il perché sta in `test-window-mode.js`.
const { HIDDEN, posizioneFuoriSchermo, hideForTests } = require('./test-window-mode');

// Serve al primo disegno: in certe configurazioni la WebContentsView resta un quadrato
// vuoto finché non riceve attenzione. Nei test si mostra invisibile e senza fuoco.
function revealWindow(win) {
  try {
    if (HIDDEN) {
      win.showInactive();
      return;
    }
    win.show();
    win.moveTop();
    win.focus();
  } catch (_) {}
}

// Chi deve sapere che è nata una finestra normale fuori dall'avvio (il main ci
// tiene il suo riferimento): senza, resterebbe puntato a una finestra chiusa.
const osservatoriFinestraNormale = [];
function onFinestraNormale(cb) { if (typeof cb === 'function') osservatoriFinestraNormale.push(cb); }

// Durante la chiusura di Filo una finestra nuova annullerebbe l'uscita: chi ha
// chiesto di uscire se lo vedrebbe riaprire da solo.
let inChiusura = false;
try { require('electron').app.on('before-quit', () => { inChiusura = true; }); } catch (_) {}

function finestraNormaleViva() {
  return BrowserWindow.getAllWindows().find((w) => {
    try { return !w.isDestroyed() && !!w._filoTabs && !w._filoIncognito; } catch (_) { return false; }
  }) || null;
}

// Suono e pulsante che ferma vivono in una finestra che la scadenza la vede, e
// non è detto che ce ne sia una: senza garanzia il timer resta vivo e muto.
function assicuraFinestraNormale() {
  const esistente = finestraNormaleViva();
  if (esistente) return esistente;
  if (inChiusura) return null;
  const win = createMainWindow();
  for (const cb of osservatoriFinestraNormale) { try { cb(win); } catch (_) {} }
  return win;
}

// Chi vuole vedere Filo (seconda apertura, invito da fuori, clic sulla notifica) la finestra la chiede qui, mai a un
// riferimento tenuto da parte: chiusa la principale con un'altra aperta, quello punta a una distrutta (#1606).
function mostraFinestraNormale() {
  const win = assicuraFinestraNormale();
  if (!win || win.isDestroyed()) return null;
  portaDavanti(win);
  return win;
}

// Come torna davanti una finestra ridotta a icona o finita dietro, per Dock, seconda apertura, invito e voci della barra
// dei menu (#2031): prima la si ripristina, poi la si mostra.
function portaDavanti(win) {
  try { if (win.isMinimized()) win.restore(); } catch (_) {}
  revealWindow(win);
}

// Su Mac riaprire Filo acceso (Dock, Launchpad, Finder) arriva come `activate`, non come seconda copia: chi clicca
// l'icona vuole le sue schede anche con la finestrella di accesso aperta (#1606.1). Con la normale viva e qualcosa a
// schermo il sistema porta davanti da sé.
function riaperturaDaSistema(visibili) {
  if (visibili && finestraNormaleViva()) return null;
  return mostraFinestraNormale();
}

// Su Mac la barra dei menu c'è prima della finestra dell'avvio: una voce premuta lì non ne fa una seconda.
let finestraDellAvvio = false;

// Chi chiede la finestra da fuori (seconda apertura, invito, voci della barra su Mac, #2031) passa da qui: prima che sia
// nata quella dell'avvio non si crea niente, la fa l'avvio.
function ridaiFinestraNormale() {
  return finestraDellAvvio ? mostraFinestraNormale() : null;
}

// Chi agisce su una finestra appena nata aspetta le sue schede: aperta prima, la sua scheda finirebbe dietro quelle
// riaperte. Risolve `{ ripristinata }`, o null se la finestra si chiude prima.
function quandoPronta(win) {
  return (win && win._filoPronta) || Promise.resolve(win && !win.isDestroyed() ? { ripristinata: false } : null);
}

// Gli init che la prima scheda deve trovare fatti (ad-blocker, impronta, permessi…) li aspetta qualunque finestra
// normale nata durante l'avvio, prima di riaprire le schede: la finestra intanto si apre e la barra si carica (#1092).
let avvioPronto = Promise.resolve();
function attendiAvvio(pronti) { avvioPronto = Promise.resolve(pronti).catch(() => {}); }

// Wiring comune a finestra normale e incognito: carica le impostazioni di
// sicurezza e collega i listener di resize/fullscreen al layout dei tab.
// Una finestra in incognito con scaricamenti in corso chiede prima cosa farne (#1287, downloads.js).
function scaricamentiTrattengono(win) {
  try { return require('./services/downloads').trattieniChiusura(win) === true; } catch (_) { return false; }
}

function wireWindowCommon(win, tabs) {
  ProcessoDellaBarra.rinasce(win);
  // Le impostazioni di sicurezza vanno applicate PRIMA del primo tab: policy
  // WebRTC e blocco dei popup devono valere già sul newtab.
  try {
    const Storage = globalThis.SN_STORAGE;
    if (Storage && typeof Storage.getSettings === 'function') {
      Storage.getSettings().then((s) => {
        try { tabs.setSecurity(s?.security || {}); } catch (_) {}
      }).catch(() => {});
    }
  } catch (_) {}

  // Chiudere la finestra distrugge le schede senza chiudere le loro pagine, e prima di `before-quit`: chi aveva
  // caselle da spedire perdeva l'ultima modifica. Si aspetta come alla chiusura di una scheda (chiusuraConCaselle).
  let congedoChiusuraFatto = false;
  win.on('close', (e) => {
    // Prima del congedo: chi sceglie di non chiudere trova le schede come le aveva.
    if (scaricamentiTrattengono(win)) { e.preventDefault(); return; }
    if (!congedoChiusuraFatto) {
      congedoChiusuraFatto = true;
      const attesa = require('./tabs/chiusuraConCaselle').congedaSchede(tabs);
      if (attesa) {
        e.preventDefault();
        const chiudi = () => { try { if (!win.isDestroyed()) win.close(); } catch (_) {} };
        attesa.then(chiudi, chiudi);
        return;
      }
    }
    // Da qui la chiusura va avanti: la sessione resta quella di adesso, prima che le schede si smontino (#2191).
    tabs.chiudiSessione();
  });

  // Su Linux l'avviso arriva coi numeri vecchi e la finestra cambia un attimo dopo: la pagina resterebbe alla misura di prima.
  let disposta = '';
  let ricontrollo = null;
  const disponi = () => { disposta = win.getContentSize().join(); tabs.layout(); };
  const seCambiata = () => { if (!win.isDestroyed() && win.getContentSize().join() !== disposta) disponi(); };
  win.on('resize', () => { disponi(); clearTimeout(ricontrollo); ricontrollo = setTimeout(seCambiata, 150); });
  win.on('move', () => { if (disposta) seCambiata(); });
  // Se si chiude la finestra che stava suonando, il turno passa a un'altra:
  // senza questo avviso il rumore morirebbe con la finestra, scadenza viva.
  win.on('closed', () => {
    try { require('./services/handlers').broadcastLiveUpdate(); } catch (_) {}
  });
  // Uno schermo intero preso per una strada che non è quella di Filo (gesto del sistema, gestore finestre) si adotta,
  // nei due versi: altrimenti l'Esc non avrebbe niente da spegnere. L'eco di una richiesta di Filo no (tabs.js).
  win.on('enter-full-screen', () => tabs.finestraCambiata(true));
  win.on('leave-full-screen', () => tabs.finestraCambiata(false));
  // Massimizzata o a schermo intero la fila tocca il bordo alto dello schermo: lì la fascia sopra le schede non
  // sposta la finestra, è delle schede (#2382.1). `massimizzata` da sola: il quadrato dei controlli dice «Ripristina».
  const diBordo = () => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    const type = globalThis.SN_MSG?.MSG?.WINDOW_AT_SCREEN_EDGE || 'window_at_screen_edge';
    try {
      const massimizzata = win.isMaximized();
      win.webContents.send('filo:broadcast', { type, alBordo: massimizzata || win.isFullScreen(), massimizzata });
    } catch (_) {}
  };
  for (const ev of ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, diBordo);
  win.webContents.on('did-finish-load', diBordo);
  // Un clic sulla fila che il sistema prende per un trascinamento della finestra (#3059).
  try { require('./clicNellaCornice').collega(win); } catch (_) {}

  // #514 — a tutto schermo la barra è nascosta ma può tenere il fuoco, e da lì l'Esc non passa
  // dal before-input-event di nessuna scheda. La regola sta in tabs.js, qui non si decide.
  win.webContents.on('before-input-event', (event, input) => {
    // La barra laterale prima: il suo tasto, e l'Esc che la chiude prima di uscire dalla modalità.
    if (tabs.barra && tabs.barra.tasto(input)) { event.preventDefault(); return; }
    if (input.type !== 'keyDown' || input.key !== 'Escape') return;
    if (tabs.handleFullscreenEscape(null)) event.preventDefault();
  });
  // Spiega, Traduci, Salva per dopo e Aiuto anche col fuoco sulla barra.
  collegaScorciatoie(win.webContents, win);

  // Il menu a comparsa nasce subito dopo la prima scheda: il primo clic lo trova carico (#1090).
  win.webContents.once('did-finish-load', () => {
    // I valori di Chromium per gli hint dettagliati (#1616.3), prima che una pagina di accesso li chieda.
    try { require('./services/clientHints').leggiValoriNativi(win.webContents); } catch (_) {}
    require('./tabs/primaScheda').dopoLaPrimaScheda(win).then(() => {
      if (win.isDestroyed()) return;
      try { require('./popup-menu').preparaMenu(win); } catch (_) {}
      // Il fumetto, uno per l'app, nasce con la prima barra pronta: il primo suggerimento è come i successivi (#871.4).
      // Poi la carta delle schede: nata al primo passaggio sulla barra, rubava 5 ms al clic che lo seguiva.
      try { require('./popup-tooltip').preparaSuggerimento(win).then(() => require('./popup-anteprima').preparaPrima(win)).catch(() => {}); } catch (_) {}
    });
  });

  // Indietro e avanti senza tastiera (#685). Le due strade non si sovrappongono
  // mai — Electron manda gli app-command su Windows e Linux, lo swipe su Mac —
  // quindi si ascoltano tutte e due senza ramo di piattaforma: una `if` su
  // win32 qui lascerebbe scoperto uno dei due sistemi.
  //   · tasti laterali del mouse → app-command browser-backward/forward;
  //   · scorrimento orizzontale a due dita su Mac → swipe (l'utente lo accende
  //     nelle impostazioni di sistema; se è spento l'evento non arriva e basta).
  // Dove andare lo decide tabs.navigaCronologia: senza cronologia è un no-op.
  // Indietro e avanti da qui sono la stessa azione contata della barra e dei tasti (#1461).
  const naviga = (verso) => require('./services/azioniContate').azione('navigate-back-forward', () => tabs.navigaCronologia(verso), { incognito: !!win._filoIncognito });
  // Da quale strada (#1468): accanto alla porta unica, i tasti laterali del mouse e lo scorrimento.
  const strada = (verso, via) => require('./services/contatoriStrade').misura('cronologia', verso, via, { incognito: !!win._filoIncognito });
  win.on('app-command', (_e, comando) => {
    if (comando === 'browser-backward' || comando === 'browser-forward') strada(comando === 'browser-backward' ? 'indietro' : 'avanti', 'tasto_mouse');
  });
  win.on('swipe', (_e, direzione) => {
    if (direzione === 'right' || direzione === 'left') strada(direzione === 'right' ? 'indietro' : 'avanti', 'swipe');
  });
  win.on('app-command', (event, comando) => {
    if (comando === 'browser-backward') naviga('indietro');
    else if (comando === 'browser-forward') naviga('avanti');
    else return;
    // Senza questo Windows lascia agire anche il comportamento di serie.
    try { event.preventDefault(); } catch (_) {}
  });
  // La direzione è quella delle dita: si spinge la pagina a destra per tornare
  // indietro, come in ogni browser su Mac.
  win.on('swipe', (event, direzione) => {
    if (direzione === 'right') naviga('indietro');
    else if (direzione === 'left') naviga('avanti');
  });
}

// Il tempo di avvio di Filo (#1461): dall'inizio del processo alla finestra visibile, e alla prima scheda caricata.
// Solo la prima finestra del processo: le altre si aprono a Filo già avviato.
let avvioContato = false;
function misuraAvvio() {
  if (avvioContato) return null;
  avvioContato = true;
  try {
    const C = globalThis.SN_CONTATORI_MAIN;
    return C ? C.azione('avvio', { t0: Date.now() - process.uptime() * 1000, incognito: false }) : null;
  } catch (_) { return null; }
}

function createMainWindow() {
  const avvio = misuraAvvio();
  const tCrea = Date.now();
  const contatori = () => globalThis.SN_CONTATORI_MAIN || null;
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 500,
    backgroundColor: SfondoDelTema.colore(),
    title: 'Filo',
    icon: path.join(__dirname, '..', '..', 'assets', 'icons', 'icon-128.png'),
    ...(HIDDEN ? { ...posizioneFuoriSchermo(), show: false, skipTaskbar: true } : {}),
    // Niente title bar nativa: i pulsanti della finestra stanno nella shell.
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell-preload.js'),
      contextIsolation: true,
      // shell-preload.js chiede solo electron: la shell non ha bisogno di Node (#834).
      sandbox: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true,
  });

  // Invisibile dalla nascita: fra questa e il primo disegno passano centinaia
  // di millisecondi in cui la finestra esiste già.
  hideForTests(win, { main: true });

  ProcessoDellaBarra.insieme(win.webContents);
  win.loadURL('filo://shell/shell.html');

  const tabs = new TabManager(win, null, { shellHeight: SHELL_HEIGHT });
  win._filoTabs = tabs;
  finestraDellAvvio = true;
  let pronta = () => {};
  win._filoPronta = new Promise((r) => { pronta = r; });
  win.once('closed', () => pronta(null));

  wireWindowCommon(win, tabs);
  // Quando non risponde, e lo spegnimento del sistema su Windows, che non passa dall'uscita (#1466).
  try { contatori()?.seguiFinestra(win); } catch (_) {}
  win.on('session-end', () => { try { contatori()?.fineChiusura({ sistema: true }); } catch (_) {} });

  // I passi dell'avvio (#1466) solo per la prima finestra del processo, come il tempo di avvio.
  const passo = (nome, t0) => { if (avvio) { try { contatori()?.passoAvvio(nome, Date.now() - t0); } catch (_) {} } };
  const barra = new Promise((r) => { win.webContents.once('did-finish-load', () => { passo('finestra_creata', tCrea); r(); }); });
  // Le schede nascono mentre la barra si carica: lei, pronta, chiede l'elenco com'è (tabs:snapshot).
  tabs.codaRiapertura.aspetta(barra);
  (async () => {
    await avvioPronto;
    if (win.isDestroyed()) return;
    const tSessione = Date.now();
    let restored = false;
    try { restored = await tabs.restoreSession(); } catch (_) { restored = false; }
    if (!restored) tabs.openTab('filo://newtab/');
    passo('sessione_ripristinata', tSessione);
    // Non prima della barra: senza, la finestra comparirebbe con la fila delle schede vuota.
    await barra;
    if (win.isDestroyed()) return;
    pronta({ ripristinata: restored });
    revealWindow(win);
    if (avvio) {
      avvio.visto();
      const davanti = tabs.tabs.find((t) => t.id === tabs.activeId);
      const wc = davanti && davanti.view && davanti.view.webContents;
      try { contatori()?.passoAvvioFino('prima_scheda_visibile', Date.now(), wc); } catch (_) {}
      if (wc && !wc.isDestroyed() && wc.isLoading()) avvio.scheda(wc);
      else avvio.fine();
    }
  })().catch((e) => console.warn('[Filo] schede dell\'avvio:', e?.message || e));

  return win;
}

// Incognito: niente deve sopravvivere alla chiusura. Sessione web effimera più storage
// filo:// sull'overlay in RAM; `_filoIncognito` fa avvolgere i messaggi in runIncognito().
function createIncognitoWindow() {
  // SENZA prefisso 'persist:': è quello che la rende una sessione in memoria.
  const partition = 'filo-incognito-' + randomUUID();
  const ses = require('./services/sessioni').diIncognito(() => session.fromPartition(partition), partition);
  registerFiloProtocolForSession(ses);

  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 720,
    minHeight: 500,
    backgroundColor: SfondoDelTema.SFONDO_FINESTRA_INCOGNITO,
    title: 'Filo — Incognito',
    icon: path.join(__dirname, '..', '..', 'assets', 'icons', 'icon-128.png'),
    ...(HIDDEN ? { ...posizioneFuoriSchermo(), show: false, skipTaskbar: true } : {}),
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell-preload.js'),
      contextIsolation: true,
      // shell-preload.js chiede solo electron: la shell non ha bisogno di Node (#834).
      sandbox: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true,
  });
  win._filoIncognito = true;
  hideForTests(win, { main: true });

  win.loadURL('filo://shell/shell.html?incognito=1');

  const tabs = new TabManager(win, null, { shellHeight: SHELL_HEIGHT, incognito: true, partition });
  win._filoTabs = tabs;

  wireWindowCommon(win, tabs);

  win.webContents.once('did-finish-load', async () => {
    await avvioPronto;
    if (win.isDestroyed()) return;
    // Niente restore in incognito. Una scheda aperta qui prima che la barra finisse di caricarsi resta davanti.
    if (!tabs.tabs.length) tabs.openTab('filo://newtab/');
    revealWindow(win);
  });

  // Solo alla chiusura dell'ULTIMA incognito: le altre stanno ancora leggendo
  // lo stesso overlay in RAM.
  win.on('closed', () => {
    try { require('./services/downloads').forgetScope(partition); } catch (_) {}
    try { require('./services/cookies').chiudiIncognito(partition); } catch (_) {}
    const stillOpen = BrowserWindow.getAllWindows().some((w) => w !== win && w._filoIncognito && w._filoTabs);
    if (!stillOpen) {
      try { require('./shim/storage').resetIncognito(); } catch (_) {}
      try { require('./services/ilFilo').resetIncognito(); } catch (_) {}
      try { require('./services/contestoFilo').dimenticaIncognito(); } catch (_) {}
      try { globalThis.SN_HISTORY.resetIncognito(); } catch (_) {}
      try { require('./services/cronologiaAppunti').resetIncognito(); } catch (_) {}
      try { globalThis.SN_AI_CACHE.resetIncognito(); } catch (_) {}
      try { require('./services/cookies').resetIncognito(); } catch (_) {}
      try { require('./services/fingerprint').resetIncognito(); } catch (_) {}
    }
  });

  return win;
}

module.exports = {
  createMainWindow, createIncognitoWindow, revealWindow, SHELL_HEIGHT,
  assicuraFinestraNormale, mostraFinestraNormale, onFinestraNormale, riaperturaDaSistema, attendiAvvio,
  ridaiFinestraNormale, quandoPronta, portaDavanti,
};
