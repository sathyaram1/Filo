// Gli ascoltatori di ogni scheda, agganciati una volta alla nascita della vista: un metodo solo, che non si spezza.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const {
  CHIAVE_PAGINA_JS, chiavePagina, fermaInvitoNelRiquadro, fermaNavigazione, hostOf, indirizzoCanonico, isWebUnsafeNav,
  origineDi, segnaTastoDestro, sullaPaginaNata
} = require('./comuni');
const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const path = require('node:path');
const TrascrizioneYoutube = require('../services/trascrizioneYoutube');
const GeoBlock = require('../services/geoBlock');
const GeoBlockRules = require('../services/geoBlockRules');
const { installZoom, zoomDaTasto } = require('./tabZoom');
const Permessi = require('../services/permessiPagine');
const { MONDO: MONDO_CONTENT_SCRIPT } = require('../../preload/mondo-esente.js');
const FileDelComputer = require('../services/fileDelComputer');
const LettorePdf = require('../services/lettorePdf');
const GuardiaAppunti = require('../services/guardiaAppunti');
const ErroreSenzaRete = require('./erroreSenzaRete');
const MenuDiRiserva = require('../menuDiRiserva');
const TestoPagina = require('./testoPagina');
const AzioniContate = require('../services/azioniContate');
const ContatoriHomePagina = require('../services/contatoriHomePagina');
const ContatoriSicurezza = require('../services/contatoriSicurezza');
const Strade = require('../services/contatoriStrade');
const AscoltoAudio = require('../services/lettoreAudioAscolto');
require('../../shared/audioState');
const Audio = globalThis.SN_AUDIO_STATE;
const Lettori = require('./lettoriDellaPagina');
require('../../shared/authPopup');
const { isAuthPopup } = globalThis.SN_AUTH_POPUP;
require('../../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
require('../../shared/tasti');
const { indiceSaltoScheda, comandoNavigazione, comandoNavigazioneFuoriDalCampo } = globalThis.SN_TASTI;
const { collegaScorciatoie, staRegistrandoTasti } = require('../shortcuts');
const RisposteInAttesa = require('../risposteInAttesa');
const { recuperaScheda } = require('./recuperoCrash');
const LogPagine = require('./logPagine');
const EscAiPezziDiFilo = require('../escAiPezziDiFilo');
const PaginaPrecostruita = require('./paginaPrecostruita');
const ZoomPerSito = require('./zoomPerSito');
const { ospiteDelloZoom, ospiteDelSito } = ZoomPerSito;

// Colore di selezione del testo coerente con la palette Filo, da iniettare sui
// siti esterni. Il <link filo://style/theme.css> iniettato dal content script
// viene bloccato dalla CSP di molti siti (repubblica, reddit, youtube…), quindi
// la regola ::selection del tema non arriva mai e la selezione resta del blu di
// sistema. insertCSS() inietta a livello di user-agent e ignora la CSL della
// pagina, garantendo l'arancione Filo ovunque. Niente var() qui: i custom
// properties non si risolvono in modo affidabile dentro ::selection.
// CSS dei content script (menu tasto destro, popup, sidebar, ecc.). Sui siti
// con CSP restrittiva (YouTube, Reddit, ...) il <link filo://style/...> iniettato
// dal content script viene BLOCCATO dalla CSP della pagina: il menu Filo veniva
// creato nel DOM ma senza stile (position:static, niente sfondo/z-index) →
// invisibile, e l'utente percepiva "il tasto destro non funziona". Lo iniettiamo
// quindi anche via wc.insertCSS dal main, che ignora la CSP (come già facciamo
// per il colore della selezione). Stessa lista di page-preload.js (sentinella: contentScriptPreload.test.mjs).
const fs = require('node:fs');
const WEB = /^(?:https?|wss?):/i;

// #441 — il cursore che attraversa la pagina non è un'interazione con quella
// scheda. Tutto il resto (clic, tasti, rotella, tocco, gesti) lo è.
const HOVER_INPUT_TYPES = new Set([
  'mouseMove', 'mouseEnter', 'mouseLeave', 'pointerMove', 'pointerRawUpdate',
]);

// Per le pagine visitate (#1525) vale come gesto un input vero sulla scheda o una navigazione chiesta a Filo.
const gestoPerIlFilo = (tab) => Math.max(tab._userInputAt || 0, tab._gestoFiloAt || 0);
// Quando il main sa dell'ingresso il documento può non esserci ancora: un'uscita chiesta in quell'istante cade.
function spegniSchermoPieno(wc) {
  const code = `{ let giri = 0, visto = false; const t = setInterval(() => {
    if (document.fullscreenElement) { visto = true; document.exitFullscreen().catch(() => {}); }
    else if (visto || giri++ > 40) clearInterval(t);
  }, 50); }`;
  try { wc.executeJavaScriptInIsolatedWorld(MONDO_CONTENT_SCRIPT, [{ code }]).catch(() => {}); } catch (_) {}
}
// Un modulo appena inviato che la pagina prosegue da sé (un accesso che rimbalza) non si copre (#985): il dato inviato si perderebbe.
const INVIO_RECENTE_MS = 3_000;
const CONTENT_STYLE_FILES = [
  'theme.css', 'menu.css', 'popup.css', 'sidebar.css', 'voce.css',
  'highlight.css', 'spellcheck.css', 'feedback.css', 'redteam-attack.css',
];
let CONTENT_SCRIPT_CSS = null;
function getContentScriptCss() {
  if (CONTENT_SCRIPT_CSS !== null) return CONTENT_SCRIPT_CSS;
  const dir = path.join(__dirname, '..', '..', 'styles');
  const parts = [];
  for (const f of CONTENT_STYLE_FILES) {
    try { parts.push(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) {}
  }
  CONTENT_SCRIPT_CSS = parts.join('\n');
  return CONTENT_SCRIPT_CSS;
}

// #146.1 — il colore viene dal tema; il letterale è il ripiego per il primo paint. Niente
// var() nella regola nuda: dentro ::selection non si risolve in modo affidabile.
const PAGE_SELECTION_CSS = `
::selection { background-color: rgba(196, 90, 59, 0.30) !important; }
::-moz-selection { background-color: rgba(196, 90, 59, 0.30) !important; }
[data-sn-theme] ::selection { background-color: var(--sn-selection-bg, rgba(196, 90, 59, 0.30)) !important; }
[data-sn-theme] ::-moz-selection { background-color: var(--sn-selection-bg, rgba(196, 90, 59, 0.30)) !important; }
`;

// Dopo una pausa breve o un cambio di brano il motore non ridice «suona» (#1686): lo stato si ricalcola a ogni evento.
function aggiornaSuono(tab) {
  const breve = Audio.aggiorna(tab);
  AscoltoAudio.suonoCambiato(tab);
  if (!breve) return;
  Lettori.eraUnAvviso(tab.view && tab.view.webContents, breve.da).catch(() => false)
    .then((avviso) => Audio.giudicato(tab, breve, avviso));
}

// Gli eventi arrivano uno per lettore: un avviso che finisce accanto alla musica non deve farla credere ferma.
function lettori(tab, quanti) {
  tab._mediaInCorso = Math.max(0, (Number(tab._mediaInCorso) || 0) + quanti);
  aggiornaSuono(tab);
}

function nodoDi(pid, rid) {
  try { const f = webFrameMain.fromId(pid, rid); return f ? f.frameTreeNodeId : null; } catch (_) { return null; }
}

// Dal codice errore di Chromium allo stato del motore (CERT_BAD in
// services/safebrowse/engine.js).
function mapCertError(error) {
  const e = String(error || '');
  if (/ERR_CERT_DATE_INVALID/.test(e)) return 'expired';
  if (/ERR_CERT_COMMON_NAME_INVALID/.test(e)) return 'mismatch';
  if (/ERR_CERT_REVOKED/.test(e)) return 'revoked';
  return 'untrusted';
}

class EventiSchede {


  _wireEvents(tab) {
    const wc = tab.view.webContents;
    if (tab._giudizio) this._vistaInGiudizio(tab);
    // Tasti dello zoom e gesti dei riquadri: li tiene il main, non la pagina (#686.1).
    installZoom(wc);
    this._registraPermessoRichieste(tab);
    try { wc.once('destroyed', () => this.visite.chiusa(wc)); } catch (_) {}
    this._seguiPercorso(tab, wc);
    PaginaPrecostruita.seguiScheda(this, tab, wc);
    const update = (patch) => {
      Object.assign(tab, patch);
      this._broadcast();
    };
    // Una pagina di Filo che scala il proprio contenuto (l'editor scala il
    // foglio) dichiara qui a quanto sta: il livello della finestra per lei
    // resta 100%, e senza questo Filo riferirebbe in chat il numero sbagliato
    // (#686). Il canale è quello della singola scheda: muore con lei.
    try {
      wc.ipc.on('filo:zoom-proprio', (_e, perc) => {
        const n = Math.round(Number(perc));
        tab.zoomProprio = Number.isFinite(n) && n > 0 ? n : null;
      });
    } catch (_) {}
    // Una raffica di tasti o di rotella finita: un evento del filo (#867). Solo dal frame principale,
    // e solo numeri dentro i limiti dello zoom.
    try {
      wc.ipc.on('filo:zoom-registra', (e, d) => {
        if (e.senderFrame && wc.mainFrame && e.senderFrame !== wc.mainFrame) return;
        const Z = globalThis.SN_ZOOM;
        const dentro = (x) => Number.isFinite(Number(x)) && (!Z || (Number(x) >= Z.MIN_PERCENTUALE - 1 && Number(x) <= Z.MAX_PERCENTUALE + 1));
        if (!d || !dentro(d.prima) || !dentro(d.dopo)) return;
        const R = require('../services/registroCambi');
        R.con({ via: 'interfaccia', dove: 'zoom' }, () => R.registraZoom(
          { host: ospiteDelloZoom(tab.url), prima: d.prima, dopo: d.dopo },
          { incognito: !!this.incognito },
        ));
        // Una raffica di zoom è un'azione contata (#1461): dal menu, dai tasti o dalla rotella, a effetto immediato.
        AzioniContate.azione('page-zoom', () => {}, { incognito: !!this.incognito });
        this._zoomCambiato(tab, d.dopo);
      });
    } catch (_) {}
    // Il livello che il preload ha appena scritto, da qualunque strada (tasti, rotella, chat, tasto destro, annulla):
    // è quello del sito, per le altre schede e per quelle nuove. Solo dal frame principale.
    try {
      wc.ipc.on('filo:zoom-livello', (e, livello) => {
        if (e.senderFrame && wc.mainFrame && e.senderFrame !== wc.mainFrame) return;
        this._zoomDatoAlSito(wc, livello);
      });
    } catch (_) {}
    // In modalità "contenuto a tutto schermo" la pagina copre la barra, quindi
    // Esc deve riportare la shell. Intercettiamo il tasto prima che la pagina lo
    // gestisca (vale anche per i siti esterni, senza dipendere dai content script).
    // Fullscreen richiesto dalla pagina (pulsante "schermo intero" di un player
    // video, requestFullscreen()): Electron emette enter/leave-html-full-screen.
    // Senza questi handler la view restava confinata sotto la barra e il video
    // non copriva davvero lo schermo. Riusiamo la stessa modalità del menu
    // (view a tutta finestra + fullscreen OS), marcandola come page-initiated.
    // Qui la richiesta è già passata: chi non doveva ottenerla si ferma prima,
    // nel gestore dei permessi della sessione (#514, `installaPermessi`).
    // Tranne il sito che la chiede col clic dato quando era ancora vuoto: negata là resterebbe in sospeso per sempre,
    // quindi passa e si spegne qui, senza che la finestra cambi (disableHtmlFullscreenWindowResize).
    wc.on('enter-html-full-screen', () => {
      if (Permessi.soloSulVuoto(wc)) { spegniSchermoPieno(wc); return; }
      this.pageFullscreen = true;
      this.pageFullscreenTabId = tab.id;
      // Dentro lo schermo intero di Filo un video si prende tutto lo schermo: le schede scese tornano su.
      this.schedeInAlto.nascondi();
      this.setContentFullscreen(true);
      this._schermoPienoChiesto(tab);
      // Davanti può già esserci la scheda che la pagina ha aperto con lo stesso clic: la pillola è per chi si vede.
      this._avvisaSchermoPieno();
    });
    wc.on('leave-html-full-screen', () => {      // Solo la scheda che l'aveva chiesto spegne la modalità: l'uscita di una pagina appena
      // rifiutata non deve portarsi via lo schermo intero acceso dall'utente.
      if (!this.pageFullscreen || this.pageFullscreenTabId !== tab.id) return;
      this.pageFullscreen = false;
      this.pageFullscreenTabId = null;
      this.setContentFullscreen(false);
    });
    collegaScorciatoie(wc, () => this.win);
    wc.on('input-event', (_e, input) => {
      if (input.type !== 'mouseDown') return;
      this._fineGiro({ annulla: true });
      this.barraIndirizzo.clicFuori();
    });
    this._sbGuardiaTastiera(tab, wc);
    // Una scheda di dietro che si carica si prende la tastiera da sola (#871.5): torna a quella davanti.
    wc.on('focus', () => setImmediate(() => {
      if (tab.id !== this.activeId && tab.view.webContents === wc && this._viva(tab)) this._tastieraAllaSchedaAttiva();
    }));
    this._sbSeguiPuntatore(tab, wc);
    this.riquadri.segui(wc);
    wc.on('did-frame-navigate', (_e, _url, _codice, _testo, _principale, processId, routingId) => EscAiPezziDiFilo.dimentica(wc, processId, routingId));
    wc.on('before-input-event', (event, input) => {
      // #514 — si segna qui perché questo evento arriva PRIMA che il documento
      // veda il tasto, ed è dentro quel giro che la pagina chiede lo schermo.
      tab._ultimoInputEsc = String(input.key || '') === 'Escape' || String(input.code || '') === 'Escape';
      if (this.barraIndirizzo.rilascio(input)) { event.preventDefault(); return; }
      if (staRegistrandoTasti(wc)) return;
      if (this.strato.tasto(input)) {
        event.preventDefault();
        return;
      }
      // La barra laterale prima di tutto: il suo tasto, e l'Esc che la chiude prima della modalità.
      if (this.barra.tasto(input)) {
        event.preventDefault();
        return;
      }
      // Con l'email proposta sotto un campo, frecce, Invio ed Esc scelgono o la chiudono prima della pagina e della modalità.
      if (this.propostaEmail.tasto(wc, input)) {
        event.preventDefault();
        return;
      }
      // Un riquadro di Filo aperto sopra la pagina si chiude prima della modalità, come quando stava nel documento.
      if (this.riquadri.tasto(wc, input)) {
        event.preventDefault();
        return;
      }
      // Fuori dallo schermo intero solo con un menu o un riquadro di Filo aperto: senza, l'Esc resta della pagina, subito
      // e coi suoi tasti (#1715.1, #1715.2). Sullo schermo pieno del video l'Esc che Filo non usa è l'uscita, come per
      // il browser che se lo prende.
      if (EscAiPezziDiFilo.tasto(wc, input, (w, mod) => {
        if (this.schermoPienoDi(w)) this.setContentFullscreen(false);
        else EscAiPezziDiFilo.allaPagina(w, mod);
      }, { soloConPezzi: !this.contentFullscreen })) {
        event.preventDefault();
        return;
      }
      if (input.type === 'keyDown' && input.key === 'Escape') {
        if (this.handleFullscreenEscape(tab.id)) {
          event.preventDefault();
          return;
        }
      }
      if (this.tastoDelBrowser(input, tab)) { event.preventDefault(); return; }
      // Cmd+freccia resta alla pagina: se non la usa, la rimanda il suo preload (`cmdFrecciaNonUsata`).
      if (input.type === 'keyDown') {
        const fuoriDalCampo = comandoNavigazioneFuoriDalCampo(input);
        if (fuoriDalCampo) wc._filoCmdFreccia = { verso: fuoriDalCampo, t: Date.now() };
      }
    });
    // Per ultimi: ciò che si batte col puntatore accanto al «+» (#4023), poi la barra di chi scrive fuori da una casella
    // (#4303), se nessuno qui sopra l'ha preso.
    this.scrivi.segui(tab, wc);
    this.scriviOvunque.segui(tab, wc);
    // Navigazione main-frame iniziata dalla pagina (click su link,
    // window.location). Due casi richiedono di RICREARE la view invece di
    // lasciarla navigare in-place, perché preload/partizione sono fissati alla
    // creazione del WebContents:
    //   1) SICUREZZA — confine di fiducia interno↔esterno: una pagina interna
    //      che naviga verso il web (o viceversa) non deve riusare il preload
    //      privilegiato. Ricreiamo con il preload corretto per la destinazione.
    //   2) Privacy — sito diverso in modalità privacy: serve un'altra partizione.
    // Best-effort: i redirect lato server a metà caricamento possono sfuggire a
    // will-navigate; la rete di sicurezza è il gate d'origine in
    // internal-preload.js, che non espone le API se l'origine non è filo:.
    // Un invito chiesto da un riquadro della pagina (un pulsante che lo apre in un iframe nascosto) segue la regola della pagina intera (#664).
    wc.on('will-frame-navigate', (event) => fermaInvitoNelRiquadro(event, { win: this.win, wc }));
    wc.on('will-frame-navigate', (event) => this._sbRiquadro(tab, wc, event));
    // Un collegamento al web dentro la cornice di una pagina del computer: la CSP (frame-src file:) ferma il salto prima
    // di will-frame-navigate, quindi col clic il sito si apre in una scheda normale dall'inizio del salto, come dalla
    // pagina principale (#1905.12, #2886.2), e la cornice torna dov'era. Solo da una cornice che mostra già un file: una
    // che nasce col sito dentro resta chiusa, senza spendere il clic dell'utente.
    wc.on('did-start-navigation', (event) => {
      const url = String((event && event.url) || '');
      if (!event || event.isMainFrame !== false || event.isSameDocument || !WEB.test(url) || !FileDelComputer.inSessioneDiFile(wc)) return;
      let da = '';
      try { da = String((event.frame && event.frame.url) || ''); } catch (_) {}
      if (!/^file:/i.test(da)) return;
      let voci = 0;
      try { voci = wc.navigationHistory.length(); } catch (_) {}
      tab._corniceVersoIlWeb = { url, voci, alle: Date.now() };
      this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url) });
    });
    wc.on('did-fail-load', (_e, codice, _d, url, principale) => {
      const c = tab._corniceVersoIlWeb;
      if (principale || !c || c.url !== url || codice !== -30 || Date.now() - c.alle > 10000) return;
      tab._corniceVersoIlWeb = null;
      // La pagina d'errore della cornice è una voce in più della cronologia: si toglie tornando indietro di una.
      try { if (wc.navigationHistory.length() > c.voci && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); } catch (_) {}
    });
    // Un riquadro che arriva al sito passando da un rimando del server (il contatore di clic di un annuncio) si giudica a ogni tappa.
    wc.on('will-redirect', (event) => { if (event && event.isMainFrame === false) this._sbRiquadro(tab, wc, event); });
    wc.on('will-navigate', (event, url) => {
      const fraFile = this._fileDaFile(tab, url);
      // «Riprova» della pagina «File non trovato» di questa scheda torna al suo file (#1905.3).
      const riprovaFile = FileDelComputer.riprovaDellErrore(String(wc.getURL() || ''), url, wc);
      if (riprovaFile) {
        event.preventDefault();
        try { wc.loadURL(riprovaFile); } catch (_) {}
        return;
      }
      // Una pagina del computer resta senza rete: il web si apre in una scheda normale, solo col clic (#1905.12).
      if (!fraFile && FileDelComputer.inSessioneDiFile(wc) && WEB.test(String(url || ''))) {
        event.preventDefault();
        // Il clic come per le finestre (lo dice il preload, la pagina non lo finge), e una scheda per clic.
        this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url) });
        return;
      }
      // SICUREZZA: niente schemi non-web in cima. mailto/tel/sms non sono
      // pagine e vanno consegnati al sistema invece di fallire.
      if (!fraFile && (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url))) {
        event.preventDefault();
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, undefined, { navigazione: true });
        else fermaNavigazione(url, { win: this.win, wc });
        return;
      }
      // «Apri comunque» della pagina «Sito bloccato» che il main ha messo in questa scheda (#590).
      if (this._apriComunqueDallaPagina(tab, url, event)) this._concediApriComunque(tab, url);
      else if (this._riprovaDallaPagina(tab, wc, url, event)) this._segnaRiprova(tab, wc.getURL());
      // #170.3 — link o window.location verso un sito della lista: fermato.
      if (this._fermaSaltoDellaScheda(tab, url)) {
        event.preventDefault();
        return;
      }
      // #965 — un link da avviso non si apre prima dell'avviso, che compare qui, sulla pagina da cui parte.
      if (this._sbPrimaDelClic(tab, url, (segna) => { segna(tab); this._sbRifaiDallaPagina(tab, 'SN_RIFAI_INVIO', url, () => this.navigate(tab.id, url)); })) {
        event.preventDefault();
        return;
      }
      // #985 — un rinvio fatto dalla pagina da sola (senza un clic, né un modulo appena inviato) verso un sito che nessun
      // elenco conosce resta coperto finché il modello decide.
      const salto = this._catDecideIlSito(tab, wc) || !Permessi.gestoRecente(wc);
      if (this._catSaltoDaCoprire(tab, wc, url, salto && Date.now() - (tab._invioPagina || 0) > INVIO_RECENTE_MS, event)) return;
      // Un collegamento da una pagina di Filo a un'altra (#1468).
      const da = String(wc.getURL() || '');
      const paginaDi = (u) => (globalThis.SN_CONTATORI_STRADE ? globalThis.SN_CONTATORI_STRADE.paginaDi(u) : '');
      if (/^filo:/i.test(da) && /^filo:/i.test(String(url || '')) && paginaDi(url) !== paginaDi(da)) {
        Strade.misura('pagina', url, 'collegamento_interno', { finestra: this, incognito: this.incognito });
      }
      if (this._needsRecreate(tab, url)) {
        event.preventDefault();
        this._sbOrigineDelSalto(tab, wc, event);
        this._recreateView(tab, url, { nuova: true });
      } else if (PaginaPrecostruita.tentaScambio(this, tab, wc, url, event)) return;
      // #152 — niente preventDefault: la navigazione prosegue e l'instradamento
      // arriva dopo, così senza proxy configurato la pagina resta diretta.
      this._maybeApplyDomainRule(tab, url);
    });
    // SICUREZZA (#309) — will-navigate NON scatta sui redirect lato server: senza questa
    // guardia un sito potrebbe rimbalzare la scheda verso uno schema non-web.
    wc.on('will-redirect', (event, url) => {
      if (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url)) {
        event.preventDefault();
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, undefined, { navigazione: true });
        else fermaNavigazione(url, { win: this.win, wc });
        // Una scheda nata per un collegamento che rimbalza sull'invito o sulla posta resterebbe bianca (#664 giro 2).
        if (event.isMainFrame !== false && !tab._everNavigated && !tab.isInternal) {
          // Nascosta, se ne va dopo che l'app è stata chiesta: buttata prima porterebbe via anche la richiesta (#3254).
          if (wc._filoInGiudizio) wc._filoInGiudizio.aspetta(() => this._dropTab(tab), null, { senzaPagina: true });
          else setImmediate(() => this._dropTab(tab));
        }
        return;
      }
      // #590 — un redirect è un cambio d'indirizzo come gli altri: senza, un
      // accorciatore o un redirect aperto porta a un sito della lista.
      if (event.isMainFrame === false) return;
      // La home nuda, l'unica pagina di Filo concessa a un rinvio (#1506), arriva in una vista di Filo come da un collegamento.
      if (this._crossesTrustBoundary(tab, url)) {
        event.preventDefault();
        this._recreateView(tab, url, { nuova: true });
        return;
      }
      const fermata = this._fermaSaltoDellaScheda(tab, url);
      // #985 — un rinvio di una navigazione decisa dal sito verso un altro sito sconosciuto resta coperto.
      if (!fermata && !tab.isInternal && this._catRinvioDaCoprire(tab, wc, url, event)) return;
      if (!fermata) return;
      event.preventDefault();
      // Una scheda nata per quell'indirizzo resterebbe bianca e senza storia.
      if (!tab._everNavigated && !tab.isInternal) {
        setImmediate(() => this._dropTab(tab));
      } else if (tab._vistaNuova && tab._vistaNuova.wc === wc) {
        // Una vista appena ricreata (privacy fra siti, pagina di Filo → web) non ha niente dietro:
        // torna la pagina di prima, com'è quando la vista resta la stessa.
        const prima = tab._vistaNuova.prima;
        setImmediate(() => {
          if (!this._viva(tab) || tab.view.webContents !== wc) return;
          if (prima) this._recreateView(tab, prima, { ritorno: true });
          else this._mostraPaginaBloccata(tab, url, fermata);
        });
      }
    });
    LogPagine.ripeti(wc, `tab:${tab.id.slice(0, 6)}`);
    // Gli errori della pagina partono col feedback mandato da qui (#2117).
    wc.on('console-message', (d) => {
      if (d && d.level === 'error') require('../services/diagnosiFeedback').erroreDellaPagina(wc, d);
    });
    // #327 — senza questo una navigazione fallita lascia la scheda bianca su chrome-error://:
    // si carica la pagina d'errore interna. -3 (ERR_ABORTED) si ignora, è uno stop voluto.
    wc.on('did-fail-load', (_e, code, desc, failedUrl, isMainFrame, pid, rid) => {
      console.error(`[tab:${tab.id.slice(0, 6)}] did-fail-load`, code, desc, failedUrl);
      // Fallito l'invio di un modulo, non un collegamento seguito dopo dalla pagina che gli ha risposto.
      if (isMainFrame && code !== -3 && (tab._invioPagina || (tab._invioRespinto && !tab._invioRespinto.caricata))) tab._invioFallito = true;
      if (!isMainFrame && code !== -3 && (tab._inviiRiquadri || tab._respintiRiquadri)) this._rispostaDelRiquadro(tab, nodoDi(pid, rid), failedUrl, 0, true);
      const NE = globalThis.SN_NET_ERROR;
      if (!NE) return;
      const failed = failedUrl || tab.url || '';
      // Un file del computer che non si carica: collegamento a un file che non c'è, ricarica dopo averlo spostato,
      // sessione riaperta. Una pagina bianca non dice niente (#1905.3).
      if (isMainFrame && code !== -3 && /^file:/i.test(failed) && FileDelComputer.inSessioneDiFile(wc)) {
        tab.url = failed;
        const c = FileDelComputer.motivoDelFileNonCaricato(failed);
        try { if (!wc.isDestroyed()) wc.loadURL(NE.buildUrl(failed, NE.FILE_CODE, c)); } catch (_) {}
        return;
      }
      if (!NE.shouldShowErrorPage({ code, failedUrl: failed, isMainFrame })) {
        // Fermato (Esc) o diventato uno scaricamento: quel «Riprova» non ha un esito da contare.
        if (isMainFrame && tab._riprova && tab._riprova.wc === wc) tab._riprova = null;
        return;
      }
      // Per l'utente la scheda resta SUL sito fallito: la pagina d'errore è la
      // faccia del fallimento, non una destinazione.
      tab.url = failed;
      this._erroreVisto(`rete:${Math.trunc(Number(code)) || 0}`);
      this._contaNavigazione((N) => N.navFallita(code, !!tab.proxy));
      this._esitoRiprova(tab, wc, false);
      const mostra = (senzaRete) => {
        try {
          if (wc.isDestroyed()) return;
          wc.loadURL(NE.buildUrl(failed, code, desc, { altroPaese: !!tab.proxy, senzaRete }));
          if (senzaRete) ErroreSenzaRete.riapriAlRitorno(wc, failed);
        } catch (_) {}
      };
      // Un nome non trovato può essere un refuso o Internet che non arriva: prima di dire «refuso» si chiede alla rete.
      if (tab.proxy || !ErroreSenzaRete.daControllare(code)) { mostra(false); return; }
      const mio = {};
      tab._nomeNonTrovato = mio;
      ErroreSenzaRete.senzaRete(failed).then((sr) => {
        // Nel frattempo la scheda è andata altrove: la pagina d'errore la coprirebbe.
        if (tab._nomeNonTrovato !== mio) return;
        tab._nomeNonTrovato = null;
        mostra(sr);
      });
    });
    wc.on('did-start-navigation', (details) => {
      if (!tab._nomeNonTrovato || !details || details.isMainFrame === false || details.isSameDocument) return;
      if (!/^chrome-error:/i.test(String(details.url || ''))) tab._nomeNonTrovato = null;
    });
    wc.on('did-start-navigation', (details) => {
      if (!details || details.isMainFrame === false || details.isSameDocument) return;
      GuardiaAppunti.lasciata(this.win, tab);
      // L'ancora («#page=12») serve al lettore PDF, e la richiesta di rete non la porta.
      tab._verso = String(details.url || '');
      LettorePdf.lasciaPunto(tab, tab._verso);
    });
    wc.on('will-navigate', (e, url) => { if (!e.defaultPrevented) LettorePdf.prendiCreato(wc, url); });
    wc.on('did-navigate', (_e, url) => {
      LettorePdf.lasciaPunto(tab, url, { arrivata: true });
      LettorePdf.arrivata(tab, url);
      if (tab.view && tab.view.webContents === wc) this._tieneIlSito(tab);
    });
    // L'esito di «Riprova» lo dà solo il viaggio verso il sito ritentato: Indietro, Avanti o un'altra pagina lo annullano.
    wc.on('did-start-navigation', (details) => {
      const r = tab._riprova;
      if (!r || r.wc !== wc || !details || details.isMainFrame === false || details.isSameDocument) return;
      if (indirizzoCanonico(details.url) !== r.verso) tab._riprova = null;
    });
    wc.on('did-start-navigation', (details) => {
      if (details && details.isMainFrame !== false && !details.isSameDocument && tab.view && tab.view.webContents === wc) this._rileggiStatiStoria(tab, wc);
    });
    this._seguiUscitaDalSito(tab, wc);
    // #576.2 — a ogni pagina il foglio dei riquadri nascosti si rifà per il suo sito: quello di prima può restare attaccato.
    wc.on('did-navigate', () => this._riquadriNascosti(tab, { rifai: true }));
    wc.on('did-navigate', (_e, url) => {
      if (tab._riprova &&!(globalThis.SN_NET_ERROR && globalThis.SN_NET_ERROR.isErrorPageUrl(url))) this._esitoRiprova(tab, wc, true);
    });
    wc.on('did-finish-load', () => { if (tab._invioRespinto) tab._invioRespinto.caricata = true; });
    // #327 — renderer morto (crash/oom): stessa scheda bianca, stessa cura.
    // loadURL su un webContents col renderer morto ne rilancia uno nuovo.
    wc.on('render-process-gone', (_e, details) => {
      console.error(`[tab:${tab.id.slice(0, 6)}] render-process-gone`, details);
      // Il pannello Aiuto è morto con la pagina (#1432).
      if (tab.view && tab.view.webContents === wc) {
        tab.aiuto = null;
        tab.pannelloApp = null;
        RisposteInAttesa.dimentica(tab);
        try { this.barra.aggiornaNav(); } catch (_) {}
      }
      const NE = globalThis.SN_NET_ERROR;
      const reason = (details && details.reason) || '';
      // clean-exit è una chiusura nostra, non un crash.
      if (!NE || reason === 'clean-exit') return;
      const current = tab.url || '';
      if (!NE.isRetriableTarget(current) || NE.isErrorPageUrl(current)) return;
      if (!recuperaScheda(tab, { motivo: reason, incognito: !!this.incognito })) return;
      // Si RICREA la vista: un loadURL sul processo appena morto fa crashare anche il renderer
      // nuovo quando c'è un preload, e si entra in un giro senza fine.
      setTimeout(() => {
        try {
          if (!this._viva(tab)) return; // scheda chiusa nel frattempo
          // Rinata intanto per un gesto fatto dopo il crollo (_passoDallaCaduta): quella navigazione vince.
          if (tab.view.webContents !== wc) return;
          this._recreateView(tab, current, { loadUrl: NE.buildUrl(current, NE.CRASH_CODE, reason) });
        } catch (_) {}
      }, 300);
    });
    // Gli stili si rimettono a OGNI dom-ready: non sopravvivono a una navigazione di documento.
    // Si guarda l'URL CORRENTE, non `tab.isInternal`, che è fissato alla creazione.
    wc.on('dom-ready', () => {
      // #514 — qui NON si annuncia lo schermo intero: arriverebbe prima che il content script
      // abbia un orecchio. È la pagina a chiederlo appena è pronta.
      let current = '';
      try { current = wc.getURL() || ''; } catch (_) {}
      if (current.startsWith('filo://')) return; // pagine interne: CSS via <link>
      // cssOrigin 'user' più !important è l'unica combinazione che batte le
      // regole d'autore della pagina.
      try { wc.insertCSS(PAGE_SELECTION_CSS, { cssOrigin: 'user' }); } catch (_) {}
      try { wc.insertCSS(getContentScriptCss()); } catch (_) {}
    });

    // I riquadri si guardano da quando nascono: uno che non finisce mai di caricarsi mostra già il modulo (#813.1).
    wc.on('did-start-navigation', (details) => this._sbInizioNavigazione(tab, wc, details));
    wc.on('did-redirect-navigation', (_e, url, _inPagina, principale) => this._sbReindirizzata(tab, url, principale));
    wc.on('did-navigate-in-page', (_e, url, principale) => { if (principale === true && tab.view.webContents === wc) this._sbInPagina(tab, url); });
    wc.on('did-start-navigation', (details) => this._catInizioNavigazione(tab, wc, details));
    wc.on('did-frame-navigate', (_e, _url, _code, _text, isMainFrame) => this._sbOnFrameLoad(tab, isMainFrame));
    wc.on('did-frame-finish-load', (_e, isMainFrame) => this._sbOnFrameLoad(tab, isMainFrame));

    // §3.1 — ripristino scroll alla riapertura da archivio: a caricamento finito
    // riportiamo la pagina alla percentuale registrata, una sola volta. Best-effort
    // (la pagina potrebbe avere altezza diversa o caricare contenuti lazy).
    wc.on('did-finish-load', () => {
      if (typeof tab.restoreZoomLevel === 'number') {
        let qui = '';
        try { qui = wc.getURL(); } catch (_) {}
        const z = ZoomPerSito.livelloDaRimettere(this._zoomPerSito, qui, tab.restoreZoomLevel);
        tab.restoreZoomLevel = null;
        // Dal preload, come ogni zoom: `wc.setZoomLevel` accenderebbe la memoria di Chromium e muoverebbe le altre schede del sito.
        if (z != null) try { wc.send('filo:zoom-ricordato', z); } catch (_) {}
      }
      this._rimettiVideo(tab, wc);
      if (this._rimettiPunto(tab, wc) || typeof tab.restoreScrollPct !== 'number') return;
      const pct = Math.max(0, Math.min(100, tab.restoreScrollPct));
      tab.restoreScrollPct = null; // applica una volta sola
      let caricata = '';
      try { caricata = wc.getURL(); } catch (_) {}
      // Il documento lo controlla anche la pagina: sotto carico lo script arriva quando la scheda ha già quello dopo,
      // e il suo indirizzo qui non è ancora cambiato (#2944). L'ancora che la pagina riscrive scorrendo non cambia pagina.
      const js = `(()=>{try{${CHIAVE_PAGINA_JS}\nif(chiavePagina(location.href)!==${JSON.stringify(chiavePagina(caricata))})return;const d=document.documentElement;const max=(d.scrollHeight||0)-window.innerHeight;if(max>0)window.scrollTo(0,max*${pct}/100);}catch(e){}})()`;
      // Un'altra pagina, arrivata prima del caricamento o prima del secondo tentativo, non salta al punto di questa (#349.4).
      const run = () => { if (sullaPaginaNata(tab)) try { wc.executeJavaScript(js, false).catch(() => {}); } catch (_) {} };
      run();
      setTimeout(run, 500); // riprova dopo l'eventuale layout/lazy-load
    });
    // Blocco geografico per regola, sul testo visibile. Il secondo campione ritardato serve ai
    // messaggi che i lettori video disegnano dopo il load.
    // #985 — una pagina aperta dall'utente che nessun elenco conosce: vista subito, giudicata appena c'è il suo testo.
    wc.on('dom-ready', () => this._catGiudicaDopo(tab, wc));
    wc.on('did-finish-load', () => {
      this._geoTextCheck(tab);
      setTimeout(() => this._geoTextCheck(tab, { nuova: true }), 2000);
      this._accessoDopoCarico(tab);
    });

    // #327 — l'URL che l'utente vede: con la pagina d'errore davanti, la scheda
    // è ancora "sul" sito fallito per titolo, sessione salvata e ricarica.
    const userUrl = (raw) => this._urlUtente(raw, wc);
    wc.on('did-start-loading', () => {
      // La lettura del testo qui non si azzera: parte anche per un riquadro caricato dopo la pagina (#1812.1). Un
      // documento nuovo la azzera in did-navigate, un indirizzo nuovo nella stessa pagina la rifà da sé.
      update({ loading: true });
    });
    wc.on('did-stop-loading', () => {
      update({
        loading: false,
        url: userUrl(wc.getURL()),
        canBack: this.puoTornare(tab, 'indietro', wc),
        canFwd: this.puoTornare(tab, 'avanti', wc),
      });
      if (tab.view && tab.view.webContents === wc) {
        this.anteprime.caricata(tab);
        this.codaRiapertura.caricata(tab);
        if (tab._sessioneVista) { const vista = tab._sessioneVista; tab._sessioneVista = null; vista(); }
        Strade.misura('caricata', tab);
      }
      if (!this._catVisitaInAttesa(wc)) this.visite.caricata(wc);
      TrascrizioneYoutube.precarica(wc, wc.getURL());
      // §3.2 — l'estratto per l'archivio e il triage: la stessa lettura del blocco geografico, se è già partita.
      if (tab.view && tab.view.webContents === wc) TestoPagina.delCaricamento(tab).catch(() => {});
    });
    wc.on('page-title-updated', (_e, grezzo) => {
      let qui = '';
      try { qui = wc.getURL() || ''; } catch (_) {}
      const title = /^file:/i.test(qui) ? FileDelComputer.titoloDelFile(grezzo, qui) : grezzo;
      if (title && tab.view && tab.view.webContents === wc) tab._titoloInAttesa = false;
      update({ title: title || tab.title });
      this.visite.titolo(wc, title);
    });
    wc.on('page-favicon-updated', (_e, favicons) => this._aggiornaIcona(tab, wc, favicons));
    wc.on('did-navigate', (_e, url, httpResponseCode) => {
      const urlPrima = tab.url;
      // Le proposte sul documento di prima se ne vanno con lui (#1473), prima che quello nuovo ne faccia.
      ContatoriHomePagina.misura('proposteVia', tab._proposte);
      if (tab._lettore) AscoltoAudio.schedaVia(tab);
      this._catSeguiNavigazione(tab, wc, url);
      this._zoomDellaVisita(tab, wc, url);
      // #412 — questa scheda ha committato una vera navigazione main-frame:
      // NON è più il "contenitore vuoto" di un download (una scheda aperta da un
      // link Scarica target=_blank che diventa subito scaricamento non committa
      // MAI, quindi resta a about:blank). Il flag protegge dal chiuderla per
      // sbaglio se poi parte un download da una pagina che ha già contenuto.
      tab._everNavigated = true;
      if (this.pageFullscreen && tab.id !== this.pageFullscreenTabId && tab.view && tab.view.webContents === wc) this._schermoPienoNavigata(tab);
      // Documento nuovo: il pannello Aiuto e le risposte da leggere erano di quello vecchio (#1432).
      if (tab.view && tab.view.webContents === wc) { tab.aiuto = null; tab.pannelloApp = null; RisposteInAttesa.dimentica(tab); }
      // L'icona in volo era del documento di prima; quella mostrata vale ancora solo sullo stesso sito.
      tab._giroIcona = (tab._giroIcona || 0) + 1;
      if (origineDi(url) !== tab._origineIcona) tab.favicon = '';
      // Testo e titolo letti sono della pagina di prima: sotto l'indirizzo nuovo partirebbero col suo nome (#1004).
      // Una pagina senza titolo non lo cambia mai: vale quello del documento nuovo, cioè l'indirizzo, come negli altri browser.
      tab.contentExtract = '';
      tab._letturaTesto = null;
      if (/^https?:\/\//i.test(url || '')) {
        let nuovo = '';
        try { nuovo = wc.getTitle() || ''; } catch (_) {}
        tab.title = nuovo || userUrl(url);
        tab._titoloInAttesa = false;
      } else if (/^file:/i.test(url || '') && tab.view && tab.view.webContents === wc) {
        let nuovo = '';
        try { nuovo = wc.getTitle() || ''; } catch (_) {}
        tab.title = FileDelComputer.titoloDelFile(nuovo, url);
        tab._titoloInAttesa = false;
      } else if (LettorePdf.documento(LettorePdf.idDellIndirizzo(url)) && tab.view && tab.view.webContents === wc) {
        tab.title = LettorePdf.nomeDi(LettorePdf.idDellIndirizzo(url));
        tab._titoloInAttesa = false;
      }
      // Prima della misura: la storia che conta è quella senza la voce gemella.
      this._sostituisciVoceGemella(wc, url);
      if (tab.view && tab.view.webContents === wc) { this.anteprime.navigata(tab); this._misuraStoria(tab, wc, url, { documento: true }); }
      if (tab._vistaNuova && tab._vistaNuova.wc === wc) tab._vistaNuova = null;
      // #590 — una navigazione già partita quando il suo sito è entrato in lista arriva lo stesso: si ferma qui.
      const bloccata = /^https?:\/\//i.test(url) && this._decisioneBlocco(tab, url);
      if (bloccata) {
        this._esitoApertura(tab, bloccata);
        this._mostraPaginaBloccata(tab, url, bloccata);
        return;
      }
      this._assestaEsito(tab);
      this.visite.navigata(wc, tab.id, LettorePdf.originale(url) || url, { gesto: gestoPerIlFilo(tab), chiave: tab });
      // La pagina davanti è cambiata; una scheda riaperta col tasto ora la usa chi l'ha chiesta (#1468).
      if (tab.view && tab.view.webContents === wc) {
        Strade.misura('navigata', tab);
        if (tab.id === this.activeId) Strade.misura('inVista', this, tab, url, { incognito: this.incognito });
      }
      // Documento nuovo: lo zoom che la pagina vecchia dichiarava di sé non
      // vale più (#686).
      tab.zoomProprio = null;
      // Documento nuovo: chi rispondeva era quello vecchio. Il nuovo si
      // ripresenterà da solo appena montato (MSG.FULLSCREEN_STATE); fino ad
      // allora vale l'attesa corta, quella di chi non risponde.
      tab._rispondeAllEsc = false;
      // I riquadri del documento vecchio se ne sono andati con lui: una
      // risposta in attesa non arriverà mai, l'uscita parte adesso.
      if (this._escUscitaTimer) {
        this.annullaUscitaSchermoIntero();
        if (this.contentFullscreen) this.setContentFullscreen(false);
      }
      // #441 — una pagina-ponte avvia il file entro pochi secondi da qui: oltre
      // quella finestra la scheda non è più un ponte.
      tab._navigatedAt = Date.now();
      // Il colore campionato (§1.1) muore con la pagina; quello identità (§1.2)
      // dipende dal DOMINIO, quindi su un host già visto si riapplica subito.
      const cachedIdentity = this._identityColorCache.get(hostOf(url)) || null;
      tab._identitaNota = !!cachedIdentity;
      tab._moduli = null;
      this._bozzaDopoNavigazione(tab, urlPrima, url);
      this._dopoInvio(tab, url, httpResponseCode);
      tab._improntePrima = [...(tab._impronte ? tab._impronte.values() : [])].flat().slice(-50);
      tab._impronte = null;
      update({
        url: userUrl(url),
        color: null,
        identityColor: cachedIdentity,
        // Il testo scritto nel documento vecchio è stato inviato o è già perso:
        // senza, una ricerca fatta una volta proteggerebbe la scheda per sempre (#824).
        formDirty: false,
        canBack: this.puoTornare(tab, 'indietro', wc),
        canFwd: this.puoTornare(tab, 'avanti', wc),
      });
      // Si ricontrolla l'URL FINALE, dopo i redirect: quello di partenza può
      // essere innocuo. Non blocca mai la navigazione.
      this._sbOnNavigate(tab, url);
      this._cookieOnNavigate(tab, url);
      this._accessoDaNavigazione(tab, urlPrima, url);
      this._passaggioDopoCambio(tab);
      // Geo-block livello 1 (deterministico): nuova navigazione → il segnale
      // precedente decade; HTTP 451 è conclusivo, altrimenti vale l'eventuale
      // redirect "di blocco" memorizzato durante questa navigazione.
      const redirectHit = tab._geoRedirectHit || null;
      tab._geoRedirectHit = null;
      tab.geoBlock = null;
      // Serve al livello 2 per la coda ambigua (403, pagina vuota). 0 = ignoto.
      tab._lastStatus = Number(httpResponseCode) || 0;
      if (!/^filo:\/\//i.test(url || '')) {
        if (GeoBlock.matchStatus(httpResponseCode)) {
          this._geoBlockDetected(tab, url, GeoBlock.SOURCES.HTTP_451, 'http_451');
        } else if (redirectHit) {
          this._geoBlockDetected(tab, url, GeoBlock.SOURCES.REDIRECT, redirectHit.detail);
        }
      }
    });
    // Un riquadro che cambia documento si porta via il testo che c'era (#824).
    wc.on('did-frame-navigate', (_e, frameUrl, code, _text, isMainFrame, pid, rid) => {
      if (isMainFrame) return;
      if (tab._inviiRiquadri || tab._respintiRiquadri) this._rispostaDelRiquadro(tab, nodoDi(pid, rid), frameUrl, Number(code) || 0);
      const k = `${pid}:${rid}`;
      const imp = tab._impronte && tab._impronte.get(k);
      if (imp) { tab._improntePrima = [...(tab._improntePrima || []), ...imp].slice(-50); tab._impronte.delete(k); }
      if (!tab._moduli || !tab._moduli.delete(k)) return;
      if (!tab._moduli.size && tab.formDirty) update({ formDirty: false });
    });
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame === true && tab.view && tab.view.webContents === wc) this._misuraStoria(tab, wc, url);
      update({ url: userUrl(url), canBack: this.puoTornare(tab, 'indietro', wc), canFwd: this.puoTornare(tab, 'avanti', wc) });
      if (isMainFrame === true && tab.view && tab.view.webContents === wc) this.anteprime.navigata(tab, { inPagina: true });
      if (isMainFrame === true) this.visite.navigata(wc, tab.id, url, { inPagina: true, gesto: gestoPerIlFilo(tab), chiave: tab });
      if (isMainFrame === true) this._accessoDopoCarico(tab);
      // YouTube passa da un video all'altro senza ricaricare: anche qui la pagina del video nuovo è pronta.
      if (isMainFrame === true) TrascrizioneYoutube.precarica(wc, url);
    });
    // #441 — l'utente ha toccato DAVVERO questa scheda? Serve a non chiudere
    // come "pagina-ponte" una scheda con cui ha interagito. Il segnale arriva
    // dal main (non dal content script, che manda un campione di attività anche
    // senza input e non è iniettato ovunque). Il semplice passaggio del mouse
    // NON conta: muovere il cursore sopra una scheda non è usarla.
    // Il bordo in alto a schermo intero sopra un riquadro di un altro sito: `input-event` vede solo il principale.
    wc.on('before-mouse-event', (_e, input) => this.schedeInAlto.dalRiquadro(wc, input));
    wc.on('input-event', (_e, input) => {
      const type = (input && input.type) || '';
      this.barra.inputDa(wc, input);
      this.schedeInAlto.dallaPagina(wc, input);
      if (this.pageFullscreen && tab.id === this.activeId && this.schermoPieno.sulBordoAlto(input)) this._ricompariSchermoPieno(tab);
      if (!type || HOVER_INPUT_TYPES.has(type)) return;
      tab._userInputAt = Date.now();
      this._toccataLaVuota(tab, wc);
      // #514 — qui passa l'input VERO, che la pagina non può fabbricare: è il
      // posto dove il conto delle rivendicazioni dell'Esc riparte da zero.
      const esc = String(input.key || '') === 'Escape' || String(input.code || '') === 'Escape';
      // Un clic è un gesto con cui una pagina può legittimamente prendersi lo
      // schermo; l'Esc no.
      tab._ultimoInputEsc = esc;
      if (!esc) this.azzeraRivendicazioniEsc();
    });
    // Redirect verso un URL «di blocco»: si memorizza e diventa segnale al did-navigate. Firma
    // difensiva: le versioni vecchie di Electron passano i dettagli come argomenti posizionali.
    wc.on('did-redirect-navigation', (e, url, _inPlace, isMainFrame) => {
      const target = typeof url === 'string' ? url : (e && e.url) || '';
      const main = typeof isMainFrame === 'boolean' ? isMainFrame : !(e && e.isMainFrame === false);
      if (!main || !target || tab._geoRedirectHit) return;
      const hit = GeoBlock.matchRedirectUrl(target);
      if (hit) tab._geoRedirectHit = { url: target, detail: hit };
    });

    // §2.1 — una scheda che suona NON si archivia mai. La forma dell'evento cambia da una
    // versione di Electron all'altra: audibleFromEvent le normalizza tutte.
    wc.on('audio-state-changed', (e, arg) => {
      const audible = Audio.audibleFromEvent(e, arg);
      // Quando ha suonato un lettore della pagina: «rimettimi la musica» riprende questa, anche chiusa o dopo un riavvio
      // (#1397).
      const cambia = tab.audible !== audible;
      tab.audible = audible;
      aggiornaSuono(tab);
      if (cambia) this._broadcast();
    });
    wc.on('media-started-playing', () => lettori(tab, 1));
    wc.on('media-paused', () => lettori(tab, -1));

    // #151 — un video via proxy brucia GB in fretta: dopo un po' una nota discreta, una volta
    // per sessione. Soglia e regola in geoBlockRules.shouldNoteVideoData; qui solo l'accumulo.
    wc.on('media-started-playing', () => {
      if (!tab.proxy || this._proxyVideoNoted) return;
      if (!tab._proxyMedia) tab._proxyMedia = { accumulatedMs: 0, playingSince: 0, timer: null };
      const m = tab._proxyMedia;
      if (m.playingSince) return; // già in riproduzione
      m.playingSince = Date.now();
      const remaining = Math.max(0, GeoBlockRules.VIDEO_DATA_NOTE_MS - m.accumulatedMs);
      m.timer = setTimeout(() => {
        const playingMs = m.accumulatedMs + (m.playingSince ? Date.now() - m.playingSince : 0);
        if (GeoBlockRules.shouldNoteVideoData({ proxied: !!tab.proxy, playingMs, alreadyNoted: this._proxyVideoNoted })) {
          this._proxyVideoNoted = true;
          this._geoToast('Le tab aperte da un altro paese consumano più dati — occhio ai video lunghi');
        }
      }, remaining);
      if (m.timer.unref) m.timer.unref();
    });
    wc.on('media-paused', () => {
      const m = tab._proxyMedia;
      if (!m) return;
      if (m.playingSince) { m.accumulatedMs += Date.now() - m.playingSince; m.playingSince = 0; }
      if (m.timer) { clearTimeout(m.timer); m.timer = null; }
    });

    // Si registra lo stato per il verdetto, ma il comportamento resta quello
    // sicuro: callback(false) rifiuta la connessione.
    wc.on('certificate-error', (event, url, error, _cert, callback) => {
      // Un certificato rotto che il verdetto non riceve lascia passare il sito senza dirlo: i contatori lo vedono (#1474).
      let esito = 'fallito';
      try {
        const SB = globalThis.SN_SAFEBROWSE;
        const norm = SB && SB.normalize(url);
        if (norm && norm.host) { SB.recordCert(norm.host, mapCertError(error)); esito = 'ok'; }
      } catch (_) {}
      ContatoriSicurezza.misura('controllo', 'cert', esito, null, { incognito: !!this.incognito });
      try { callback(false); } catch (_) {}
    });

    MenuDiRiserva.segui(wc);
    // Spellcheck nativo: Electron è l'unico a conoscere i suggerimenti
    // ortografici della parola sotto lo zigzag rosso. Li spingiamo al
    // content script perché li mostri nel menu di correzione custom.
    wc.on('context-menu', (_e, params) => {
      if (this.strato) this.strato.segnaClic(wc, params);
      // «Nascondi questo riquadro» da un riquadro incorporato toglie quello che sta in questo punto (#1813.1).
      segnaTastoDestro(wc, params);
      // #405 — il menu lo costruisce il content script DEL FRAME cliccato, e `wc.send` raggiunge
      // solo il principale: nei campi dentro un riquadro i suggerimenti cadrebbero nel vuoto.
      const target = params.frame && !params.frame.detached ? params.frame : wc;
      if (params.misspelledWord) {
        try {
          target.send('filo:broadcast', {
            type: '_spell:native',
            word: params.misspelledWord,
            suggestions: (params.dictionarySuggestions || []).slice(0, 5),
            // Fuori dalle prove la pagina non si segna la parola (spellcheck.js, #1509).
            segnoPerLeProve: process.env.NODE_ENV === 'test',
          });
        } catch (_) {}
      }
    });

    // Apertura nuove tab: tutto resta dentro Filo come nuovo tab. Col blocco dei popup attivo passa solo ciò che segue
    // un gesto vero dell'utente, uno per gesto e di chi l'ha ricevuto (#737.1), qualunque forma chieda la pagina.
    wc.setWindowOpenHandler((details) => {
      const { url, disposition, referrer } = details;
      // La voce del menu di Filo che apre questa scheda, da una pagina web o da una di Filo (#1461.1).
      const azioneMisurata = Permessi.azioneDellApertura(wc, url);
      if (tab.isInternal && WEB.test(String(url || '')) && LettorePdf.idDellaScheda(tab)) return this._webDaPdf(tab, details, azioneMisurata);
      // Da una pagina di Filo l'indirizzo l'ha scelto quasi sempre un modello: passa dalla porta delle uscite (#810).
      if (tab.isInternal && typeof globalThis.SN_USCITA_DA_FILO === 'function') {
        const gesto = Permessi.gestoRecente(wc);
        // «localhost:3000» scritto da un modello è la pagina, come dalla barra (#1318): la porta giudica quella.
        const indirizzo = indirizzoDaCaricare(url);
        globalThis.SN_USCITA_DA_FILO(indirizzo, wc, () => {
          this.apriDaCollegamento(indirizzo, { sfondo: disposition === 'background-tab', daScheda: this.tabs.includes(tab) ? tab : null, gesto, azioneMisurata });
        }).catch(() => {});
        return { action: 'deny' };
      }
      if (wc._filoInGiudizio) {
        wc._filoInGiudizio.aspetta(() => this._notifyPopupBlocked(tab.id, url, wc));
        return { action: 'deny' };
      }
      // Come per i salti: da una pagina del computer il web solo col clic, in una scheda normale (#1905.12).
      if (FileDelComputer.inSessioneDiFile(wc) && WEB.test(String(url || ''))) {
        this._webDaFile(tab, url, { gesto: Permessi.perUnaFinestra(wc, url, referrer), sfondo: disposition === 'background-tab' });
        return { action: 'deny' };
      }
      if (this._fileDaFile(tab, url)) {
        // Senza un clic la pagina non apre schede, come i siti: «Apri» sull'avviso la apre (openBlockedPopup).
        if (this.security.blockPopups && !Permessi.perUnaFinestra(wc, url, referrer)) this._notifyPopupBlocked(tab.id, url, wc);
        else this._apriFileDaFile(tab, url, { activate: disposition !== 'background-tab' });
        return { action: 'deny' };
      }
      // SICUREZZA: nega l'apertura (window.open / target=_blank) verso schemi
      // non-web — stessa difesa di will-navigate (file:// → leak NTLM, ecc.).
      // mailto:/tel:/sms: vengono consegnati all'OS invece di essere ignorati.
      if (isWebUnsafeNav(url) || this._versoFiloDaFuori(tab, url)) {
        if (tab.isInternal === false) this._esternoDallaPagina(wc, tab.id, url, referrer);
        else fermaNavigazione(url, { win: this.win, wc });
        return { action: 'deny' };
      }
      // #209 — i popup di login ("Continua con Google" e simili) NON sono
      // pubblicità: vanno consentiti come VERA finestra popup (action 'allow'),
      // così la relazione opener↔popup che l'OAuth usa per restituire l'esito
      // resta intatta. Una nuova scheda (deny+openTab) la spezzerebbe.
      //
      // #209 (giro successivo) — 'allow' da solo NON basta: senza
      // overrideBrowserWindowOptions Electron crea il popup con un
      // BrowserWindow "nudo", senza ALCUN preload (il preload non è fra le
      // security webPreferences ereditate dall'opener). Il popup nasce quindi
      // SENZA page-preload.js: né l'esenzione anti-fingerprint per i login
      // (services/fingerprint.js → isIdentityProviderHref) né nessun altro
      // pezzo di quel preload raggiungono MAI la pagina di Google/Microsoft/…
      // dentro il popup — solo la scheda opener (claude.ai) lo aveva. Diamo al
      // popup le stesse webPreferences di una scheda esterna normale (vedi
      // _makeView) così il preload gira anche lì, e la stessa partizione che
      // avrebbe una scheda aperta su quella URL (Cookies.MODES.PRIVACY →
      // partizione per-sito; altrimenti null = sessione condivisa), per non
      // spezzare un eventuale login Google già presente in Filo.
      const accesso = tab.isInternal === false && isAuthPopup(url);
      // Si legge prima che la finestra la spenda (perUnaFinestra).
      const scelta = tab.isInternal === false && Permessi.sceltaDallUtente(wc, url);
      const dichiarata = Permessi.aperturaDichiarata(wc, url);
      // Anche la finestra di un accesso vero nasce da un clic su «Accedi con…»: l'indirizzo lo sceglie la pagina.
      const riaperta = accesso && this._riaperturaDiAccesso(tab, url);
      // Una finestra senza barra dell'indirizzo la apre solo il clic, anche a blocco spento: da sola la pagina
      // fingerebbe l'accesso di un altro sito (#1066), e la sua richiesta segue la strada delle altre.
      const gesto = riaperta || (tab.isInternal === false && (this.security.blockPopups || accesso)
        && Permessi.perUnaFinestra(wc, url, referrer));
      // #1276.2 — un sito a cui l'utente ha consentito le finestre le apre anche da solo.
      const consentito = tab.isInternal === false && require('../services/eccezioniSiti').popupConsentito(wc.getURL());
      if (tab.isInternal === false && this.security.blockPopups && !gesto && !consentito) {
        // «Apri» sull'avviso la fa ripartire dalla pagina, perché l'accesso possa tornarle l'esito.
        if (accesso) tab._accessoBloccato = { url, nome: details.frameName || '', misure: details.features || '', pagina: wc.getURL() };
        this._notifyPopupBlocked(tab.id, url, wc);
        return { action: 'deny' };
      }
      LettorePdf.prendiCreato(wc, url, 'aperta');
      // #170.3 — la lista dei siti bloccati la applica openTab; un «Apri comunque» dato qui vale anche per le schede che
      // apre sullo stesso sito.
      // #376 — parità con qualsiasi browser: Ctrl+click / click centrale su un
      // link ("aprilo dietro, io continuo a leggere qui") arriva con
      // disposition 'background-tab' e NON deve rubare il primo piano. Prima
      // ogni apertura veniva attivata, quindi l'utente veniva strappato dalla
      // pagina che stava leggendo — lo stesso attrito della musica che passava
      // davanti da sola.
      // Il clic può essere sull'interfaccia di Filo («Apri in nuova tab») o in un riquadro, che `gestoRecente` non vede.
      const daGesto = Permessi.gestoRecente(wc) || scelta || gesto === true;
      const opzioni = {
        activate: disposition !== 'background-tab',
        openedByLink: true,
        apriComunque: this._siteAllowedIn(tab, url),
        permessoRichieste: this._siteAllowedIn(tab, url) && !!tab._permessoRichieste,
        daGesto,
        azioneMisurata,
        // `daSito`: l'indirizzo l'ha scelto la pagina, non un collegamento cliccato dall'utente (#985).
        origine: tab.isInternal ? { tipo: 'filo', gesto: daGesto } : { tipo: 'link', da: tab._urlNavigato || wc.getURL(), gesto: daGesto || scelta, daScheda: tab.id, daSito: !scelta },
      };
      // Un blob: aperto dalla pagina si giudica come lei (src/main/tabs/tabSafebrowse.js).
      const daLei = (aperta) => {
        const nuova = this._schedaPerId(aperta);
        if (nuova) nuova._sbApertaDa = tab._urlNavigato;
      };
      const inGiudizio = tab.isInternal ? null : this._daGiudicare(wc, url, { gesto, dichiarata, accesso, scheda: tab.id });
      if (inGiudizio === 'pubblicita') { this._notifyPopupBlocked(tab.id, url, wc, { delClic: true }); return { action: 'deny' }; }
      // #965 — un link da avviso non si apre prima dell'avviso, sulla pagina da cui parte; confermato, in una scheda.
      if (this._sbPrimaDelClic(tab, url, (segna) => {
        const id = this.openTab(url, { ...opzioni, invio: details.postBody || null });
        daLei(id);
        segna(this.tabs.find((t) => t.id === id));
      })) return { action: 'deny' };
      if (accesso && gesto) {
        if (this._maybeBlockNavigation(tab, url)) return { action: 'deny' };
        // Una pagina sotto l'avviso del sito pericoloso non apre finestre, che starebbero fuori dall'avviso: la
        // finestrella diventa una scheda, dove l'avviso c'è.
        if (!tab.sbAvviso) return this._allowAuthPopup(url, details.features);
      }
      // La finestra resta in mano alla pagina che l'ha chiesta (la riempie, la porta altrove, la chiude), come in un
      // browser; si può solo se la scheda nuova starebbe nella sua stessa partizione, altrove nasce staccata.
      // Una finestra tenuta dalla pagina da coprire (#985) resta della pagina: la copre la sua prima navigazione.
      if (this._finestraDellaPagina(tab, url, opzioni.apriComunque)) {
        const partition = tab.partition || null;
        return {
          action: 'allow',
          outlivesOpener: true,
          overrideBrowserWindowOptions: { webPreferences: this._preferenzeWeb('about:blank', partition) },
          createWindow: (options) => {
            // Un collegamento (Maiuscolo+clic, target=_blank) non dà una finestra da tenere: la scheda carica da sé.
            if (!options.webContents) { daLei(this.openTab(url, { ...opzioni, inGiudizio })); return undefined; }
            const id = this.openTab(url || 'about:blank', { ...opzioni, inGiudizio, adotta: { webContents: options.webContents, partition, sito: tab.partitionSite } });
            daLei(id);
            const tenuta = this._schedaPerId(id);
            if (tenuta) Object.assign(tenuta, { _nomeFinestra: details.frameName || '', _apertaPer: url || 'about:blank', _chiestaDa: wc, _adottataAlle: Date.now() });
            if (tenuta && opzioni.origine.daSito && this._catDaCoprire(tenuta, url)) tenuta._catAdotta = true;
            return options.webContents;
          },
        };
      }
      daLei(this.openTab(url, { ...opzioni, inGiudizio }));
      return { action: 'deny' };
    });

    // #209 — la finestra nata da 'allow' NON passa da _wireEvents: senza questo
    // aggancio resterebbe senza le difese che ha ogni scheda.
    wc.on('did-create-window', (child) => {
      this._hardenAuthPopup(child, tab);
    });
  }
}

module.exports = { EventiSchede };
