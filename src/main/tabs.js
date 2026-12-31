// Le schede: ogni scheda è una WebContentsView attaccata alla finestra, sotto la barra della shell. Qui nascono
// il gestore e i suoi agganci; i metodi stanno per compito in src/main/tabs/ (una classe per file, agganciata sotto),
// ognuno sotto le 1.000 righe: un metodo nuovo va nel modulo del suo compito, o in uno nuovo.

const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const Cookies = require('./services/cookies');
const { testoDellaRichiesta, corpoDa, LIMITE_CORPO } = require('./services/testoInviato');
const TestoPartito = require('./services/testoPartito');
const TestoDeiCampi = require('./services/testoDeiCampi');
const { installSafebrowse, avviataDa } = require('./tabs/tabSafebrowse');
const { installCategorie } = require('./tabs/tabCategorie');
const { installGeoBlock } = require('./tabs/tabGeoBlock');
const { installCookies } = require('./tabs/tabCookies');
const { installRestaConnesso } = require('./tabs/tabRestaConnesso');
const Permessi = require('./services/permessiPagine');
const Sessioni = require('./services/sessioni');
const Strade = require('./services/contatoriStrade');
require('../shared/audioState');
require('../shared/authPopup');
require('../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
require('../shared/downloadTabs'); // #412/#441 — schede usa e getta dei download (logica pura)
require('../shared/tabColor');
require('../shared/tasti'); // nome E comportamento delle scorciatoie, per il sistema su cui gira
const { AvvisiSopraPagina } = require('./avvisiSopraPagina');
const { ConfermeSopraPagina, registraFinestraDelSito } = require('./confermeSopraPagina');
const { BarraLaterale } = require('./barraLaterale');
const { ChatAccanto } = require('./chatAccanto');
const { SchedeInAlto } = require('./schedeInAlto');
const { FilaSchermoIntero } = require('./filaSchermoIntero');
const { AnteprimeSchede } = require('./tabs/anteprime');
const { RiservaNuovaScheda, vistePerAnnunci, riserveDi } = require('./tabs/riservaNuovaScheda');
const PaginaPrecostruita = require('./tabs/paginaPrecostruita');
const VociMenuUsate = require('./services/vociMenuUsate');
const { VisiteSchede } = require('./tabs/visite');
const VisiteInAttesa = require('./tabs/visiteInAttesa');
const { CodaRiapertura, perVicinanza } = require('./tabs/codaRiapertura');
const CartaAnteprima = require('./popup-anteprima');
const { AvvisoSito } = require('./avvisoSito');
const { AvvisoSchermoPieno, partiDellAvviso } = require('./avvisoSchermoPieno');
const { PropostaEmail } = require('./propostaEmail');
const { StratoDeiRiquadri } = require('./stratoDeiRiquadri');
const { StratoDelMenu } = require('./stratoDelMenu');
const { PagineNelleBolle } = require('./pagineNelleBolle');
const { BarraIndirizzo } = require('./barraIndirizzo');
const SchedeRecenti = require('./tabs/schedeRecenti');
const ZoomPerSito = require('./tabs/zoomPerSito');
const {
  accodaRicevuta, appDallaPagina, isOsDelegatedScheme, isWebUnsafeNav, permessiApriComunque, siteBlockSiteOf
} = require('./tabs/comuni');
const { CorniceSchede } = require('./tabs/cornice');
const { AperturaSchede } = require('./tabs/apertura');
const { ChiusuraSchede } = require('./tabs/chiusura');
const { RiaperturaSchede } = require('./tabs/riapertura');
const { ProxySchede } = require('./tabs/proxy');
const { RiordinoSchede } = require('./tabs/riordino');
const { AttivazioneSchede } = require('./tabs/attivazione');
const { NavigazioneSchede } = require('./tabs/navigazione');
const { EventiSchede } = require('./tabs/eventi');
const { FinestreDellaPagina } = require('./tabs/finestreDellaPagina');
const { GuardieSchede } = require('./tabs/guardie');
const { SessioneSchede } = require('./tabs/sessione');
const { SchedeInGiudizio } = require('./tabs/schedeInGiudizio');
const { SospensioneSchede } = require('./tabs/sospensione');

// #514 — la sessione è condivisa fra finestre e schede, ma "l'ultimo tasto era
// l'Esc" è della singola scheda: il gestore dei permessi deve poter risalire.
function tabDiWebContents(wc) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || !Array.isArray(tm.tabs)) continue;
      const t = tm.tabs.find((x) => {
        const c = x && x.view && x.view.webContents;
        return c && !c.isDestroyed() && c.id === wc.id;
      });
      if (t) return t;
    }
  } catch (_) {}
  return null;
}

// #514 — l'Esc NON è un gesto con cui una pagina può prendersi lo schermo: chi chiede lo schermo pieno dentro il
// proprio gestore dell'Esc lo otteneva senza un clic, e un evento di uscita non può essere il permesso per entrare.
// Microfono, fotocamera, appunti e posizione li decide l'utente (#591.1): regole in services/permessiPagine.js.
// Nasce con la sessione (#753): Electron tiene un gestore solo per sessione, e uno solo lo installa. Quelle di servizio
// e quella delle pagine nelle bolle le prende permessiPagine (no a tutto).
function installaPermessi(ses) {
  if (Sessioni.eDiServizio(ses) || Sessioni.eDiPagineBolle(ses)) return;
  Permessi.installa(ses, {
    prima: (wc, permission, callback, details) => {
      if (permission !== 'fullscreen') return false;
      // A schermo intero la finestrella di accesso perderebbe la barra col sito (#1066).
      if (wc && wc._filoFinestrella) { callback(false); return true; }
      const t = tabDiWebContents(wc);
      if (t && t._ultimoInputEsc) { callback(false); return true; }
      // #1526 — il frame che chiede (anche un riquadro di un altro sito): la pillola dello schermo pieno lo nomina.
      if (t) t._schermoPienoDa = { url: String((details && details.requestingUrl) || ''), alle: Date.now() };
      return false;
    },
    schedaDi: schedaPerPermessi,
    esterno: isOsDelegatedScheme,
    app: (wc, url, gesto, riquadro) => appDallaPagina(wc, url, gesto, finestraDellaPagina(wc), riquadro),
    aggiorna: (wc) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs;
        if (tm && Array.isArray(tm.tabs) && tm.tabs.some((x) => x && x.view && x.view.webContents === wc)) { tm._broadcast(); return; }
      }
    },
  });
}
Sessioni.allaNascita('permessi', installaPermessi);

// La domanda va alla cornice della finestra che mostra la pagina: lì la pagina non la copre e non la imita.
function schedaPerPermessi(wc) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      const t = tm && Array.isArray(tm.tabs) && tm.tabs.find((x) => {
        const c = x && x.view && x.view.webContents;
        return c && !c.isDestroyed() && c.id === wc.id;
      });
      if (!t) continue;
      return {
        tabId: t.id,
        avvisa: (evento, dati) => {
          if (w.isDestroyed() || w.webContents.isDestroyed()) return;
          w.webContents.send(evento === 'chiedi' ? 'tabs:permesso' : 'tabs:permesso-fine', dati);
        },
      };
    }
  } catch (_) {}
  return null;
}
function finestraDellaPagina(wc) {
  const sua = require('./schedaDellaPagina').trova(wc);
  return sua ? sua.win : null;
}
const GESTI_DELLA_BARRA = new Set(['mouseDown', 'rawKeyDown', 'keyDown', 'mouseWheel', 'touchStart']);
require('../shared/accessoFisso');
Cookies.permettiRichieste((d) => {
  const sito = d && d.webContentsId != null ? permessiApriComunque.get(d.webContentsId) : null;
  return !!sito && siteBlockSiteOf(d.url) === sito;
});

// Altezza della sola fila di tab (tab + nuova scheda + controlli finestra),
// senza la barra indirizzi. In sync con `.tab-row { flex: 0 0 40px }` in
// src/renderer/shell.css. Quando la shell è in "chrome compatto" (fuori dalla
// home) la WebContentsView attiva parte da qui invece che da SHELL_HEIGHT.
const TAB_ROW_HEIGHT = 40;

// Pagine senza content script: qui il tasto destro apre un menu nativo, o
// resterebbe inerte (niente taglia/copia/incolla).
const NATIVE_MENU_PAGES = [
  'filo://options/', 'filo://preferences/', 'filo://security/', 'filo://history/',
  'filo://spellcheck/', 'filo://editor/',
  'filo://manage/', 'filo://password/',
];

function buildNativeContextMenu(wc, params) {
  const { editFlags = {}, isEditable, selectionText, misspelledWord, dictionarySuggestions } = params;
  const menu = new Menu();
  if (misspelledWord && Array.isArray(dictionarySuggestions) && dictionarySuggestions.length) {
    for (const s of dictionarySuggestions.slice(0, 5)) {
      menu.append(new MenuItem({ label: s, click: () => wc.replaceMisspelling(s) }));
    }
    menu.append(new MenuItem({ type: 'separator' }));
  }
  const hasSel = !!(selectionText && selectionText.trim());
  if (isEditable) menu.append(new MenuItem({ label: 'Taglia', role: 'cut', enabled: !!editFlags.canCut }));
  if (isEditable || hasSel) menu.append(new MenuItem({ label: 'Copia', role: 'copy', enabled: !!editFlags.canCopy }));
  if (isEditable) menu.append(new MenuItem({ label: 'Incolla', role: 'paste', enabled: !!editFlags.canPaste }));
  if (isEditable || hasSel) {
    menu.append(new MenuItem({ type: 'separator' }));
    menu.append(new MenuItem({ label: 'Seleziona tutto', role: 'selectAll' }));
  }
  return menu.items.length ? menu : null;
}

class TabManager {
  constructor(window, shellView, { shellHeight = 88, incognito = false, partition = null } = {}) {
    this.win = window;
    this.shellView = shellView; // WebContentsView della shell — per il broadcast tabs:updated
    this.shellHeight = shellHeight;
    // Incognito: sessione effimera e nessun ripristino su disco. Lo storage
    // filo:// è già coperto a monte dall'overlay in RAM dello shim.
    this.incognito = !!incognito;
    // Finché non ha letto la sessione salvata non la scrive: chiuso Filo all'avvio, le schede di ieri si perdevano.
    this._sessioneDaLeggere = !this.incognito;
    this.partition = partition || null;
    this._zoomPerSito = this.incognito ? ZoomPerSito.crea() : ZoomPerSito.normale;
    this.tabs = []; // [{ id, view, title, url, favicon, loading, canBack, canFwd }]
    this.inGiudizio = []; // aperte da una pagina e ancora nascoste (tabs/schedeInGiudizio.js, #3254)
    this.activeId = null;
    const schedaDavanti = () => this.tabs.find((x) => x.id === this.activeId) || null;
    this.conferme = new ConfermeSopraPagina(window, {
      sotto: () => { const t = schedaDavanti(); return (t && t.view && t.view.webContents) || null; },
      area: () => { const t = schedaDavanti(); return t && t.view ? t.view.getBounds() : null; },
      dopoInCima: () => { if (this.barraIndirizzo) this.barraIndirizzo.inCima(); if (this.barra) this.barra._inCima(); },
    });
    // La barra dell'indirizzo di Ctrl/Cmd+L (#1476.1): sopra la scheda e ciò che la copre, sotto barra laterale e menu, e
    // sotto le schede scese a schermo intero.
    this.barraIndirizzo = new BarraIndirizzo(window, this, {
      area: () => {
        const t = schedaDavanti();
        if (!t || !t.view || this._attivaNascosta) return null;
        const b = t.view.getBounds();
        const fila = this.filaSchermoIntero ? this.filaSchermoIntero.altezza() : 0;
        return { ...b, y: b.y + fila, height: b.height - fila };
      },
      dopoInCima: () => { if (this.barra) this.barra._inCima(); if (this.strato) this.strato.inCima(); },
    });
    this.visite = new VisiteSchede({ incognito: this.incognito, diario: this.incognito ? null : VisiteInAttesa });
    if (!this.incognito) VisiteInAttesa.recupera();
    this.anteprime = new AnteprimeSchede(this, {
      suNuova: (id, dato) => CartaAnteprima.precarica(window, id, dato),
      suTolte: (ids) => CartaAnteprima.dimentica(window, ids),
      suSvuotate: () => CartaAnteprima.svuota(window),
    });
    // Spenta vuol dire niente foto fin dall'avvio: la sessione riaperta aspetta di sapere com'è (#430.2).
    this._preferenzaAnteprime = this._readSettings().then((s) => this.anteprime.impostazioni(s && s.tabPreview)).catch(() => {});
    // Ctrl+Tab per uso recente (#2376): il giro fatto tenendo Ctrl, e come lo vuole l'utente.
    this._giroRecenti = SchedeRecenti.giro();
    this._ctrlTab = null;
    this._readSettings().then((s) => this.impostaCtrlTab(s && s.ctrlTab)).catch(() => {});
    // Ctrl lasciato fuori da Filo non arriva mai: il giro finisce dove era arrivato, come Alt+Tab. Un clic nella fila
    // delle schede o nella pagina durante il giro è una scelta fatta col puntatore: il giro si chiude senza cambiare.
    try {
      window.on('blur', () => this._fineGiro());
      window.webContents.on('input-event', (_e, input) => { if (input.type === 'mouseDown') this._fineGiro({ annulla: true }); });
    } catch (_) {}
    this.riserva = new RiservaNuovaScheda(this);
    // La voce più usata del menu Impostazioni, pronta solo finché il menu è aperto (#1129, preparaDalMenu).
    this.preparata = new RiservaNuovaScheda(this, { url: null, rinasce: false, variabile: 'FILO_PREPARA_IMPOSTAZIONI' });
    this._giroPreparata = 0;
    VociMenuUsate.servizio().carica().catch(() => {});
    this.codaRiapertura = new CodaRiapertura({ carica: (tab) => this._caricaRinviata(tab) });
    if (window && typeof window.once === 'function') {
      window.once('closed', () => {
        this.visite.scriviTutte();
        PaginaPrecostruita.finestraChiusa(this);
        this.chiudiSessione(); this.anteprime.chiudi(); for (const r of riserveDi(this)) r.spegni(); this.codaRiapertura.chiudi();
        for (const t of [...this.inGiudizio]) this._buttaInGiudizio(t);
      });
    }
    this.avvisi = new AvvisiSopraPagina(window, {
      dopoInCima: () => { if (this.propostaEmail) this.propostaEmail.inCima(); this.conferme.inCima(); this.barraIndirizzo.inCima(); if (this.strato) this.strato.inCima(); },
      alto: () => this._altezzaCornice(),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      schedaAttiva: () => {
        const t = this.tabs.find((x) => x.id === this.activeId);
        return (t && t.view) || null;
      },
      sottoIlVuoto: () => this.vistaSottoIlVuoto(),
      zoneSopra: () => (this.strato ? this.strato.zone() : []),
    });
    // A schermo intero, con le schede scese sopra la pagina, la barra laterale si apre sotto di loro (#1343, #2097).
    this.barra = new BarraLaterale(window, this, {
      alto: () => this._altezzaCornice() + (this.filaSchermoIntero ? this.filaSchermoIntero.altezza() : 0),
    });
    this.chatAccanto = new ChatAccanto(window, this);
    this.schedeInAlto = new SchedeInAlto(window, this);
    // #2097 — scese dal bordo alto a schermo intero, le schede stanno sopra la pagina: sotto conferme, barra e menu.
    this.filaSchermoIntero = new FilaSchermoIntero(window, this, {
      dopoInCima: () => {
        if (this.propostaEmail) this.propostaEmail.inCima();
        this.conferme.inCima();
        this.barraIndirizzo.inCima();
        this.barra._inCima();
        if (this.strato) this.strato.inCima();
      },
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      suInput: (input) => {
        if (input && input.type === 'mouseDown') this.barraIndirizzo.clicFuori();
        this.schedeInAlto._dallaShell(input);
      },
    });
    // L'email dell'account sotto il campo di accesso della scheda davanti (#1124): sopra gli avvisi, sotto la conferma.
    this.propostaEmail = new PropostaEmail(window, {
      area: (wc) => {
        const t = schedaDavanti();
        if (!t || !t.view || t.view.webContents !== wc || this._attivaNascosta) return null;
        if (this.avvisoSito.coperta() === t || (this.conferme && this.conferme.mostrata)) return null;
        const b = t.view.getBounds();
        return b.width > 0 && b.height > 0 ? b : null;
      },
      restituisci: () => this._tastieraAllaSchedaAttiva(),
      sotto: () => [...this.tabs.map((t) => t.view), this.avvisoSito.vista, this.avvisi.vista].filter(Boolean),
      dopoInCima: () => { this.conferme.inCima(); this.barraIndirizzo.inCima(); this.barra._inCima(); },
    });
    // Lo strato del menu del tasto destro (#1053): sopra tutto, grande quanto la scheda davanti.
    this.strato = new StratoDelMenu(window, {
      schedaAttiva: () => { const t = schedaDavanti(); return (t && t.view && t.view.webContents) || null; },
      area: () => {
        const t = schedaDavanti();
        return t && t.view && !this._attivaNascosta ? t.view.getBounds() : null;
      },
      scheda: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return t ? { id: t.id, url: t.url } : null; },
      barra: () => this.barra || null,
      zoneCambiate: () => { if (this.avvisi) this.avvisi.posa(); },
      copre: (wc) => this.chiediEscSopraLoSchermoPieno(wc),
    });
    // Le pagine nelle bolle della chat (#2385): subito sopra la home che le contiene, in una scheda o accanto a un sito,
    // solo quando è lei davanti.
    this.pagineBolle = new PagineNelleBolle(window, {
      vistaDi: (wc) => {
        if (this.chatAccanto.possiede(wc)) return this.chatAccanto.vista;
        const t = this.tabs.find((x) => x.view && x.view.webContents === wc);
        return (t && t.view) || null;
      },
      davanti: (wc) => {
        if (this._attivaNascosta) return false;
        if (this.chatAccanto.possiede(wc)) return this.chatAccanto.visibile();
        const t = schedaDavanti();
        return !!t && !!t.view && t.view.webContents === wc;
      },
    });
    // I riquadri di Filo sopra un sito (#1509.1): subito sopra la loro scheda, sotto avvisi, conferme, barra e menu.
    this.riquadri = new StratoDeiRiquadri(window, {
      area: (wc) => {
        const t = schedaDavanti();
        if (!t || !t.view || t.view.webContents !== wc || this._attivaNascosta) return null;
        if (this.avvisoSito && this.avvisoSito.coperta() === t) return null;
        return t.view.getBounds();
      },
      sopraA: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return (t && t.view) || null; },
      scheda: (wc) => { const t = this.tabs.find((x) => x.view && x.view.webContents === wc); return t ? { id: t.id, url: t.url, title: t.title } : null; },
      tastoDellaScheda: (wc, input) => {
        const t = this.tabs.find((x) => x.view && x.view.webContents === wc);
        return !!t && (this.barra.tasto(input) || this.tastoDelBrowser(input, t));
      },
      // L'Aiuto nello strato (#1509.3) sale sopra la pila degli avvisi della barra come nella pagina.
      pronta: (v, wc) => this.avvisi.nelloStrato(v, wc),
      input: (wc, input) => {
        if (input && input.type === 'mouseDown') this.barraIndirizzo.clicFuori();
        if (this.barra) this.barra.inputDa(wc, input);
      },
    });
    this.avvisoSito = new AvvisoSito(window, {
      schedaAttiva: () => this.tabs.find((x) => x.id === this.activeId) || null,
      scegli: (tab, scelta, dati) => {
        // «Chiedi a Filo» sull'avviso apre l'Aiuto dall'avviso (#1468).
        if (scelta === 'chiedi') Strade.misura('aiuto', 'avviso_sito', { incognito: this.incognito });
        return this._sbScelta(tab, scelta, dati);
      },
      menu: (tab) => this._sbVociMenu(tab),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      inCima: () => { this.barraIndirizzo.inCima(); if (this.barra) this.barra._inCima(); },
      cambiata: () => { if (this.barra) this.barra.aggiornaNav(); },
      input: (wc, input) => {
        if (input && input.type === 'mouseDown') this.barraIndirizzo.clicFuori();
        if (this.barra) this.barra.inputDa(wc, input);
        if (this.schedeInAlto) this.schedeInAlto.dallaPagina(wc, input);
      },
    });
    // #1526 — chi si è preso lo schermo pieno: sopra la scheda e l'avviso del sito, sotto conferme, barra e menu.
    this.schermoPieno = new AvvisoSchermoPieno(window, {
      area: () => {
        const t = schedaDavanti();
        return t && t.view && this.contentFullscreen && !this._attivaNascosta ? t.view.getBounds() : null;
      },
      sotto: () => this.vistaSottoIlVuoto(),
      restituisciTastiera: () => this._tastieraAllaSchedaAttiva(),
      dopoInCima: () => {
        if (this.propostaEmail) this.propostaEmail.inCima();
        this.conferme.inCima();
        this.barraIndirizzo.inCima();
        if (this.barra) this.barra._inCima();
        if (this.strato) this.strato.inCima();
      },
      esci: () => this.setContentFullscreen(false),
      regola: () => {
        this.setContentFullscreen(false);
        this.openTab('filo://preferences/preferences.html#sec-schermo-pieno');
      },
    });
    // §1.2 — cache del colore identità per dominio (host → 'rgb(r,g,b)'). Così
    // una nuova tab su un dominio già visto mostra subito la sua tinta, senza
    // aspettare che il content script ricalcoli.
    this._identityColorCache = new Map();
    this._attesaColori = [];
    // §2.1 — l'auto-archiviazione misura l'inattività dell'APP INTERA da qui: gesti nelle schede, scheda attivata, barra.
    this._lastAppInteractionAt = Date.now();
    try {
      this.win.webContents.on('input-event', (_e, input) => {
        const tipo = input && input.type;
        if (GESTI_DELLA_BARRA.has(tipo)) this._lastAppInteractionAt = Date.now();
        if (tipo !== 'mouseWheel' && GESTI_DELLA_BARRA.has(tipo)) this._gestoBarraAlle = Date.now();
      });
    } catch (_) {}
    this._triageRunning = false;
    if (!this.incognito) {
      // Soglia e interruttore stanno nelle preferenze e si rileggono a ogni
      // giro: un cambio deve valere senza riavviare.
      this._autoArchiveTimer = setInterval(() => {
        this._autoArchiveTick().catch(() => {});
      }, 5 * 60 * 1000);
      if (this._autoArchiveTimer.unref) this._autoArchiveTimer.unref();
    }
    // Spazio riservato in alto perché un pannello della shell resti visibile:
    // si ABBASSA la vista invece di nasconderla, o resta un'area bianca.
    this.topInset = 0;
    // Contenuto a tutto schermo: la vista attiva copre la finestra e la barra
    // resta sotto. Si esce con Esc.
    this.contentFullscreen = false;
    // Schermo pieno chiesto DALLA pagina (il pulsante di un lettore video): lì
    // l'Esc deve arrivarle, o resta convinta di essere a tutto schermo.
    this.pageFullscreen = false;
    // #514 — la deroga vale SOLO per quella scheda: un Esc da un'altra, o dalla barra, alla
    // pagina non arriverebbe mai e chiuderebbe l'utente dentro senza uscite.
    this.pageFullscreenTabId = null;
    // #514 — l'uscita in attesa: l'Esc sulla pagina è prima suo, si esce solo
    // se nessuno se l'è preso (vedi handleFullscreenEscape).
    this._escUscitaTimer = null;
    this._escRivendicazioni = 0;
    // Chrome compatto: la shell decide quando (setChromeCompact), qui se ne
    // tiene solo l'altezza per il layout.
    this.chromeCompact = false;
    this.tabRowHeight = TAB_ROW_HEIGHT;
    // I default qui ricalcano DEFAULT_SETTINGS.security: se setSecurity non
    // viene mai chiamata la protezione dev'essere comunque accesa.
    this.security = { protectIpLeak: true, blockPopups: true };
    // In 'privacy' ogni sito ha una partizione effimera; i siti fidati ne hanno
    // una isolata ma PERSISTENTE, così si resta connessi.
    this.cookieMode = Cookies.MODES.DEFAULT;
    this.trustedSites = [];
    // #151 — l'avviso sul consumo dati si dà una volta per sessione, non a ogni
    // video: ripeterlo sarebbe rumore.
    this._proxyVideoNoted = false;
    // #152 — in navigazione la decisione è SINCRONA e non può attendere lo storage: qui una
    // copia in memoria. La verità sta in SN_FILO_MEMORY.listProxyRules.
    this._proxyRules = {};
    this.loadProxyRules().catch(() => {});
    this._wireShellZoomKeys();
    for (const ev of ['minimize', 'restore', 'hide', 'show']) {
      try { this.win.on?.(ev, () => this._annunciaVista()); } catch (_) {}
    }
    // La finestra torna a disegnare: le anteprime rimaste da scattare ripartono (#430). Il fuoco copre la finestra
    // che era solo coperta da un'altra, che non avvisa quando smette di disegnare.
    for (const ev of ['restore', 'show', 'focus']) {
      try { this.win.on?.(ev, () => this.anteprime.riprendi()); } catch (_) {}
    }
  }
}

// I metodi dei moduli di src/main/tabs/ come se fossero scritti nella classe: non enumerabili, e un nome
// definito due volte ferma l'avvio invece di sovrascriversi in silenzio.
function aggancia(Classe, ...moduli) {
  for (const M of moduli) {
    for (const nome of Object.getOwnPropertyNames(M.prototype)) {
      if (nome === 'constructor') continue;
      if (Object.prototype.hasOwnProperty.call(Classe.prototype, nome)) throw new Error(`TabManager.${nome} è definito due volte`);
      Object.defineProperty(Classe.prototype, nome, Object.getOwnPropertyDescriptor(M.prototype, nome));
    }
  }
}
aggancia(TabManager, CorniceSchede, AperturaSchede, ChiusuraSchede, RiaperturaSchede, ProxySchede, RiordinoSchede, AttivazioneSchede, NavigazioneSchede, EventiSchede, FinestreDellaPagina, GuardieSchede, SessioneSchede, SchedeInGiudizio, SospensioneSchede);

// Installa i blocchi estratti come metodi di TabManager (mixin). Le definizioni
// vivono in moduli separati per leggibilità; qui li agganciamo al prototype così
// `this._sbMostra(...)`, `this._geoTextCheck(...)`, ecc. restano metodi
// d'istanza identici a prima del refactor.
installSafebrowse(TabManager);
installCategorie(TabManager);
installGeoBlock(TabManager);
installCookies(TabManager);
installRestaConnesso(TabManager);

// Il sito ha ricevuto il testo dell'utente quando una richiesta che lo porta ha risposta senza errore
// (#824); lo si dice ai frame di quel sito. Un altro sito (le registrazioni delle sessioni) non conta.
const RICHIESTE_CON_TESTO = new Set(['xhr', 'ping', 'mainFrame', 'subFrame', 'other']);
// La richiesta del service worker del sito non ha scheda: vale per le schede di quel sito, e
// ciascuna ci cerca solo il suo testo.
function schedeConTestoDi(d) {
  const out = [];
  const sitoPagina = d.webContentsId ? '' : Cookies.registrableOf(d.referrer || '');
  if (!d.webContentsId && !sitoPagina) return out;
  for (const w of BrowserWindow.getAllWindows()) {
    const schede = (w._filoTabs && w._filoTabs.tabs) || [];
    for (const t of schede) {
      try {
        const conTesto = () => t.formDirty || TestoDeiCampi.tiene(t.view.webContents.id);
        if (!d.webContentsId) { if (Cookies.registrableOf(t.url) === sitoPagina && conTesto()) out.push({ tab: t, w }); continue; }
        if (t.view.webContents.id !== d.webContentsId) continue;
        if (conTesto()) out.push({ tab: t, w });
        // Il modulo che apre il risultato in una scheda nuova: la sua prima pagina risponde a quella di partenza (#824.6).
        const da = d.resourceType === 'mainFrame' && t._apertaDa;
        const partenza = da && !/^https?:/i.test(t.view.webContents.getURL() || '') ? schede.find((x) => x.id === da) : null;
        if (partenza && partenza.formDirty) out.push({ tab: partenza, w, apertura: true });
      } catch (_) {}
    }
  }
  return out;
}
const inViaggio = new Map();
const chiaveRichiesta = (d) => `${d.webContentsId || 'sw'}:${d.id}`;
Cookies.osservaRichieste((d) => {
  if (!d || !RICHIESTE_CON_TESTO.has(d.resourceType)) return;
  const sito = Cookies.registrableOf(d.url);
  if (!sito) return;
  let da = '';
  try { da = (d.frame && d.frame.url) || ''; } catch (_) {}
  const tutte = schedeConTestoDi(d);
  const delSito = tutte.filter((s) => Cookies.registrableOf(s.apertura ? s.tab.url : (da || d.referrer || s.tab.url)) === sito);
  // Una richiesta che legge soltanto (una ricerca senza modulo) non tiene niente: la pagina lo sa dal gesto (#824.1).
  const lettura = /^(GET|HEAD)$/i.test(String(d.method || 'GET'));
  // I commenti di molti siti li tiene il servizio di un altro: la scheda non lo sa, il testo conservato sì (#3727).
  const altrove = !delSito.length && !lettura && !!d.webContentsId && d.resourceType !== 'mainFrame';
  const schede = altrove ? tutte : delSito;
  if (!schede.length) return;
  if (inViaggio.size >= 200) inViaggio.delete(inViaggio.keys().next().value);
  inViaggio.set(chiaveRichiesta(d), { schede, sito, url: d.url, corpo: corpoDa(d.uploadData), lettura, altrove, partita: Date.now() });
}, (d, riuscita) => {
  const k = d ? chiaveRichiesta(d) : '';
  const r = inViaggio.get(k);
  if (!r) return;
  inViaggio.delete(k);
  const { schede, altrove, ...com } = r;
  // Respinta: il testo che la pagina ha già tolto dalla casella torna da proteggere (#1808). Le pagine e i riquadri
  // li segue già la navigazione; una richiesta annullata dalla pagina non è un no del sito.
  const arrivata = riuscita && d.statusCode >= 200 && d.statusCode < 400;
  if (!arrivata && (d.resourceType === 'mainFrame' || d.resourceType === 'subFrame' || d.error === 'net::ERR_ABORTED')) return;
  for (const s of schede) {
    if (altrove) TestoPartito.richiesta(s.tab.view.webContents.id, { ...com, altrove, respinto: !arrivata });
    else accodaRicevuta({ ...s, ...com, respinto: !arrivata });
  }
});

// #398 — normalizeUrl e isLocalHost stanno in src/shared/urlNav.js: la stessa
// logica serve al campo "nuova scheda" della dashboard, e una sola ne esiste.

module.exports = { TabManager, normalizeUrl, isWebUnsafeNav };
