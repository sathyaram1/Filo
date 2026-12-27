// Quello che una pagina chiede da sé: finestre nuove e finestrelle di accesso, app esterne, file, scaricamenti.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const {
  appChieste, appDallaPagina, apriApp, avvisaIndirizzoFermato, fermaInvitoNelRiquadro, invitoFermato,
  isOsDelegatedScheme, isWebUnsafeNav, openExternalScheme, segnaTastoDestro, urlDellaPagina
} = require('./comuni');
const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const { installZoom, zoomDaTasto } = require('./tabZoom');
const Permessi = require('../services/permessiPagine');
const FileDelComputer = require('../services/fileDelComputer');
const LettorePdf = require('../services/lettorePdf');
const { avvisoIndirizzoFermato, avvisoSenzaRete, avvisoDallaPagina } = require('../services/indirizzoFermato');
const AperturaRifiutata = require('../services/aperturaRifiutata');
const { navigazioneVersoFilo, paginaDeiBloccati } = require('../services/navigazioneVersoFilo');
const MenuDiRiserva = require('../menuDiRiserva');
const LogPagine = require('./logPagine');
require('../../shared/authPopup');
const { isAuthPopup } = globalThis.SN_AUTH_POPUP;
require('../../shared/downloadTabs');
const { decideCloseOnDownload } = globalThis.SN_DOWNLOAD_TABS;
const { collegaScorciatoie, staRegistrandoTasti } = require('../shortcuts');
const { ConfermeSopraPagina, registraFinestraDelSito } = require('../confermeSopraPagina');
const { StratoDeiRiquadri } = require('../stratoDeiRiquadri');
const { StratoDelMenu } = require('../stratoDelMenu');

const { percorsoDelPreload } = require('../preloadPacchetto');
const { schedaIn } = require('../schedaDellaPagina');

const RIAPERTURA_ACCESSO_MS = 5000;
const MONDO_RIAPERTURA = 1003;

// Il dominio registrato, la parte che chi attacca non sceglie; una pagina scritta dal sito (about:blank, blob:) è sua.
function titoloFinestrella(url, origine = '') {
  const da = /^https?:/i.test(origine) ? origine : String(url || '');
  if (!/^https?:/i.test(da)) return da.split(/[?#]/)[0] || 'about:blank';
  return Permessi.nomeDaMostrare(da).dominio;
}

// La pagina sceglie misure e posizione, ma la finestrella sta tutta nello schermo, come in Chrome: fuori, con la barra
// del titolo, uscirebbe l'unico posto dove si legge il sito (#1066 giro 1). Windows non la rimette dentro da solo.
function dentroLoSchermo(b) {
  const a = screen.getDisplayMatching(b).workArea;
  const width = Math.min(b.width, a.width);
  const height = Math.min(b.height, a.height);
  return {
    width, height,
    x: Math.min(Math.max(b.x, a.x), a.x + a.width - width),
    y: Math.min(Math.max(b.y, a.y), a.y + a.height - height),
  };
}

// Electron passa alla finestra ogni chiave delle `features` di window.open (frame=no, fullscreen, titleBarStyle…):
// alla pagina restano solo le misure, il resto torna com'è di suo, o il titolo col sito sparirebbe (#1066).
const MISURE_FINESTRELLA = new Set(['width', 'height', 'left', 'top', 'x', 'y']);
function senzaOpzioniDellaPagina(features) {
  const via = {};
  for (const coppia of String(features || '').split(',')) {
    const chiave = coppia.split('=')[0].trim();
    if (chiave && !MISURE_FINESTRELLA.has(chiave)) via[chiave] = undefined;
  }
  return via;
}
const APP_CHIESTA_MS = 10 * 60_000;
function apriAppChiesta(id, win) {
  for (const [chiave, c] of appChieste) {
    if (c.id !== id) continue;
    appChieste.delete(chiave);
    if (c.win !== win || Date.now() - c.alle > APP_CHIESTA_MS) return false;
    apriApp(c.url, c.app, win);
    return true;
  }
  return false;
}

class FinestreDellaPagina {

  // Come in un browser una pagina chiude la sua scheda se l'ha aperta una pagina, o se è ancora alla prima pagina.
  chiusaDallaPagina(wc) {
    const tab = schedaIn(this, wc);
    if (!tab || tab.isInternal !== false) return;
    let storia = 1;
    try { storia = wc.navigationHistory.length(); } catch (_) {}
    if (tab._openedByLink || storia <= 1) this.closeTab(tab.id, { daSola: true });
  }

  // La finestra tenuta dalla pagina, riempita da un'altra scheda col clic (un target o window.open con lo stesso nome),
  // torna davanti come nei browser; senza clic resta dietro (#737.8).
  _chiestaPerNome(tab, wc, e) {
    if (!e || !e.isMainFrame || e.isSameDocument || !e.initiator || this.activeId === tab.id || !this.tabs.includes(tab)) return;
    // La prima navigazione è l'apertura stessa, già davanti o dietro come ha chiesto il clic (Ctrl+clic: dietro).
    let aperta = '';
    try { aperta = wc.getURL(); } catch (_) {}
    if (!aperta) return;
    let da = null;
    try { da = webContents.fromFrame(e.initiator); } catch (_) {}
    let chiede = '';
    try { chiede = e.initiator.url; } catch (_) {}
    if (da && da !== wc) this._richiamata(tab, da, chiede);
  }

  // Le richieste che non caricano una pagina nuova le segnala un preload: quello della pagina che tiene la finestra per
  // un nome o per il pulsante che l'aveva aperta premuto di nuovo; quello della finestra per il focus, che vede chi
  // l'ha chiamato e lo dice in `origine` (#737.14). Il clic lo vuole sempre sulla pagina che la tiene.
  richiamataDallaPagina(wc, frame, richiesta) {
    let chiede = '';
    try { chiede = (frame && frame.url) || ''; } catch (_) {}
    if (typeof richiesta === 'string') {
      const tab = this.tabs.find((t) => t._chiestaDa === wc && t._nomeFinestra === richiesta);
      if (tab) this._richiamata(tab, wc, chiede);
      return;
    }
    if (!richiesta || typeof richiesta !== 'object') return;
    if (richiesta.focus === true) {
      if (frame && frame.parent) return;
      const tab = this.tabs.find((t) => t.view.webContents === wc);
      if (tab && tab._chiestaDa && tab._chiestaDa !== wc) this._richiamata(tab, tab._chiestaDa, typeof richiesta.origine === 'string' ? richiesta.origine : '');
      return;
    }
    if (richiesta.ripetuto !== true) return;
    let sito = '';
    try { sito = (frame && frame.origin) || ''; } catch (_) {}
    const origine = (t) => { try { return t.view.webContents.mainFrame.origin || ''; } catch (_) { return ''; } };
    const nome = typeof richiesta.nome === 'string' ? richiesta.nome : '';
    const url = typeof richiesta.url === 'string' ? richiesta.url : '';
    // Una finestra dello stesso sito dice da sé quando le chiedono il focus: lì il pulsante ripetuto non conta.
    const tenute = this.tabs.filter((t) => t._chiestaDa === wc && Boolean(sito) && origine(t) !== sito);
    // Il pulsante ripetuto nomina la sua finestra: un riquadro di un altro sito non porta davanti quelle della pagina.
    const tab = (nome && tenute.find((t) => t._nomeFinestra === nome)) || tenute.filter((t) => t._apertaPer === (url || 'about:blank')).pop();
    if (tab) this._richiamata(tab, wc, chiede);
  }

  // Torna davanti se la chiede, col clic che la pagina ha ricevuto, la scheda che l'utente sta guardando; la finestra
  // nata da quello stesso clic resta dove l'ha messa l'apertura (Ctrl+clic: dietro).
  _richiamata(tab, da, chiede) {
    if (this.activeId === tab.id || !this.tabs.includes(tab)) return;
    try { if (tab.view.webContents.isDestroyed()) return; } catch (_) { return; }
    const attiva = this.tabs.find((t) => t.id === this.activeId);
    if (!attiva || attiva.view.webContents !== da) return;
    if (!Permessi.gestoPerUnaFinestra(da, chiede, { spendi: false })) return;
    if ((tab._adottataAlle || 0) >= Permessi.gestoSullaScheda(da)) return;
    this.activate(tab.id);
  }

  // Una scheda proxata ha la partizione sua, e in privacy ogni sito la sua: lì la finestra non può restare alla pagina.
  _finestraDellaPagina(tab, url, apriComunque) {
    if (!tab || tab.isInternal !== false || tab.proxy) return false;
    const u = String(url || '');
    if (u && u !== 'about:blank') {
      if (!/^https?:/i.test(u)) return false;
      if ((this._partitionFor(u) || null) !== (tab.partition || null)) return false;
    }
    return Boolean(apriComunque || !this._decisioneBlocco(null, u || 'about:blank'));
  }

  // #209 — risposta 'allow' per un popup di login, con le webPreferences
  // esplicite. Senza overrideBrowserWindowOptions Electron creerebbe il popup
  // con un BrowserWindow "nudo", senza ALCUN preload (il preload non è fra le
  // security webPreferences ereditate dall'opener): né l'esenzione
  // anti-fingerprint per i login (services/fingerprint.js →
  // isIdentityProviderHref) né nessun altro pezzo di page-preload.js
  // raggiungerebbero MAI la pagina di Google/Microsoft/… dentro il popup —
  // solo la scheda opener (es. claude.ai) lo aveva. Diamo al popup le stesse
  // webPreferences di una scheda esterna normale (vedi _makeView) così il
  // preload gira anche lì, e la stessa partizione che avrebbe una scheda
  // aperta su quella URL (Cookies.MODES.PRIVACY → partizione per-sito;
  // altrimenti null = sessione condivisa), per non spezzare un eventuale
  // login Google già presente in Filo.
  _allowAuthPopup(url, features = '') {
    // #758 — l'accesso fatto nella finestrella conta come quello fatto in una scheda: i contenuti del provider
    // incorporati altrove devono tenere i cookie.
    try { require('../services/cookieIncorporati').paginaDiAccesso(url); } catch (_) {}
    // Una partizione mai vista da una scheda riceve gestore dei permessi e protezioni alla nascita (#753).
    const popupPartition = this._partitionFor(url);
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...senzaOpzioniDellaPagina(features),
        title: titoloFinestrella(url),
        frame: true,
        titleBarStyle: 'default',
        webPreferences: {
          preload: percorsoDelPreload(),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
          // #405 — anche nel popup i riquadri devono avere il tasto destro.
          nodeIntegrationInSubFrames: true,
          ...(popupPartition ? { partition: popupPartition } : {}),
        },
      },
    };
  }

  // #209 — applica al popup di login le STESSE difese di una scheda normale.
  // La finestra nasce fuori da _wireEvents, quindi va cablata qui:
  //   - policy WebRTC anti IP-leak (come _applySecurity sulle tab);
  //   - blocco navigazioni verso schemi non-web (file:// → leak hash NTLM via
  //     SMB su Windows, data:/javascript: → phishing), come il will-navigate
  //     delle tab; mailto:/tel:/sms: consegnati all'OS;
  //   - gate sulle aperture di ULTERIORI finestre dal popup: un secondo popup
  //     di login concatenato (es. scelta account → verifica) resta una vera
  //     finestra (ricorsivamente hardened), tutto il resto torna dentro Filo
  //     come scheda normale — mai finestre libere non gestite.
  // `origine`: la scheda da cui nasce il popup. `madre`: chi la apre (la scheda, o la finestrella di una finestra
  // concatenata), il cui «Apri comunque» vale anche qui (#590).
  _hardenAuthPopup(win, origine = null, madre = origine) {
    if (!win || !win.webContents) return;
    // Nata da una finestra in incognito, è incognito anche lei: il suo IPC resta in memoria e i contatori non la vedono.
    if (this.incognito) win._filoIncognito = true;
    // Parla per la finestra di Filo da cui nasce: le sue schede, i suoi scaricamenti (src/main/mittente.js, #1523).
    win._filoOrigine = this.win;
    const pwc = win.webContents;
    // Senza barra dell'indirizzo il titolo è l'unico posto dove si legge il sito: lo scrive Filo, mai la pagina (#1066).
    const mostraSito = () => {
      if (win.isDestroyed() || pwc.isDestroyed()) return;
      let o = '';
      try { o = pwc.mainFrame.origin; } catch (_) {}
      try { win.setTitle(titoloFinestrella(pwc.getURL(), o)); } catch (_) {}
    };
    win.on('page-title-updated', (e) => e.preventDefault());
    pwc._filoFinestrella = true;
    // Una pagina del sito come una scheda: F12, la scorciatoia e «Ispeziona» aprono i suoi strumenti (#981.1).
    pwc._filoPaginaWeb = true;
    pwc.on('before-input-event', (e, input) => { if (require('../strumentiSviluppo').tasto(pwc, input)) e.preventDefault(); });
    pwc.on('context-menu', (_e, params) => segnaTastoDestro(pwc, params));
    LogPagine.ripeti(pwc, 'popup');
    const rientra = (b) => {
      if (!win.isDestroyed()) try { win.setBounds(dentroLoSchermo(b)); } catch (_) {}
    };
    rientra(win.getBounds());
    // window.moveTo/resizeTo della pagina: lo spostamento dell'utente, col mouse, resta libero.
    pwc.on('content-bounds-updated', (e, b) => { e.preventDefault(); rientra(b); });
    pwc.on('did-navigate', mostraSito);
    pwc.on('did-navigate-in-page', mostraSito);
    installZoom(pwc);
    registraFinestraDelSito(win, this.win);
    // Un accesso a metà non torna riaprendo Filo (impedimentiAggiornamento.js).
    win._filoFinestrella = true;
    Permessi.seguiGesti(pwc);
    this._seguiRifiutiDiChromium(pwc);
    MenuDiRiserva.segui(pwc);
    // Le scorciatoie di Filo valgono anche col cursore nel sito, come dal suo strato del menu (#2934.1).
    collegaScorciatoie(pwc, win);
    this._stratoNellaFinestrella(win, pwc);
    try {
      pwc.setWebRTCIPHandlingPolicy(
        this.security.protectIpLeak ? 'default_public_interface_only' : 'default',
      );
    } catch (_) { /* policy non supportata in qualche build */ }
    // Il suo «Apri comunque» (#1813.1): nasce da quello di chi la apre, ora, e finisce come quello della scheda.
    const permesso = madre && madre.siteBlockAllowed
      ? { siteBlockAllowed: madre.siteBlockAllowed, _permessoRichieste: !!madre._permessoRichieste } : null;
    if (permesso) {
      this._registraPermessoRichieste(permesso, pwc);
      this._seguiUscitaDalSito(permesso, pwc);
    }
    let mostrata = false;
    pwc.on('did-navigate', () => { mostrata = true; });
    const seguita = origine ? this._finestrellaAperta(origine, win) : null;
    if (origine) win.once('closed', () => this._accessoDopoFinestrella(origine, seguita));
    // Una finestrella fermata prima di mostrare qualcosa resterebbe vuota a schermo; un rimbalzo del server fermato
    // la lascia su una pagina che ha già passato la mano e non va più avanti (#1277.2): si chiude anche quella.
    const ferma = (event, rimbalzo = false) => {
      event.preventDefault();
      if (!mostrata || rimbalzo) setImmediate(() => { try { win.close(); } catch (_) {} });
    };
    pwc.on('will-frame-navigate', (event) => fermaInvitoNelRiquadro(event, { win: this.win, wc: pwc }));
    // Una pagina di Filo qui girerebbe col preload delle pagine web (#1506).
    pwc.on('will-navigate', (event, url) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        event.preventDefault();
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, undefined, { navigazione: true });
        return;
      }
      if (this._maybeBlockNavigation(permesso, url)) ferma(event);
    });
    // SICUREZZA (#309) — come per le schede: will-navigate non copre i redirect
    // lato server, e un fornitore d'identità ostile potrebbe rimbalzare qui.
    pwc.on('will-redirect', (event, url) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        event.preventDefault();
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, undefined, { navigazione: true });
        return;
      }
      if (event.isMainFrame === false) return;
      if (this._maybeBlockNavigation(permesso, url)) ferma(event, true);
    });
    pwc.setWindowOpenHandler(({ url, referrer, features }) => {
      if (isWebUnsafeNav(url) || navigazioneVersoFilo(url, { finestrella: true })) {
        this._esternoDallaPagina(pwc, origine ? origine.id : null, url, referrer);
        return { action: 'deny' };
      }
      const accesso = isAuthPopup(url);
      // Prima che la finestra la spenda, come nelle schede.
      const scelta = Permessi.sceltaDallUtente(pwc, url);
      const dichiarata = Permessi.aperturaDichiarata(pwc, url);
      const gesto = (this.security.blockPopups || accesso) && Permessi.perUnaFinestra(pwc, url, referrer);
      if (this.security.blockPopups && !gesto) {
        this._notifyPopupBlocked(origine ? origine.id : null, url, pwc);
        return { action: 'deny' };
      }
      if (accesso && gesto) {
        if (this._maybeBlockNavigation(permesso, url)) return { action: 'deny' };
        return this._allowAuthPopup(url, features);
      }
      const inGiudizio = this._daGiudicare(pwc, url, { gesto, dichiarata, accesso, scheda: origine ? origine.id : null });
      if (inGiudizio === 'pubblicita') {
        this._notifyPopupBlocked(origine ? origine.id : null, url, pwc, { delClic: true });
        return { action: 'deny' };
      }
      this.openTab(url, {
        activate: true,
        inGiudizio,
        apriComunque: this._siteAllowedIn(permesso, url),
        permessoRichieste: this._siteAllowedIn(permesso, url) && !!(permesso && permesso._permessoRichieste),
        origine: { tipo: 'link', da: pwc.getURL(), gesto: Permessi.gestoRecente(pwc), daSito: !scelta },
      });
      return { action: 'deny' };
    });
    pwc.on('did-create-window', (child) => this._hardenAuthPopup(child, origine, permesso));
    this._sbGuardaFinestrella(win, origine, permesso);
  }

  // La finestrella è una pagina del sito come una scheda: il suo menu del tasto destro sta nel suo strato (#1054), mai
  // nel documento, che è proprio quello dove si incollano le password.
  _stratoNellaFinestrella(win, pwc) {
    // Anche i riquadri di Filo (#1509.1): fuori dal documento dove si scrive la password.
    const riquadri = new StratoDeiRiquadri(win, {
      area: (wc) => {
        if (wc !== pwc || win.isDestroyed()) return null;
        const [width, height] = win.getContentSize();
        return { x: 0, y: 0, width, height };
      },
      scheda: (wc) => (wc === pwc && !pwc.isDestroyed() ? { id: `finestrella-${pwc.id}`, url: pwc.getURL(), title: pwc.getTitle() } : null),
    });
    win._filoRiquadri = riquadri;
    riquadri.segui(pwc);
    win.on('resize', () => riquadri.posa());
    pwc.on('before-input-event', (e, input) => { if (riquadri.tasto(pwc, input)) e.preventDefault(); });
    const strato = new StratoDelMenu(win, {
      schedaAttiva: () => (pwc.isDestroyed() ? null : pwc),
      area: () => {
        if (win.isDestroyed()) return null;
        const [width, height] = win.getContentSize();
        return { x: 0, y: 0, width, height };
      },
      scheda: (wc) => (wc === pwc && !pwc.isDestroyed() ? { id: `finestrella-${pwc.id}`, url: pwc.getURL() } : null),
    });
    win._filoStrato = strato;
    pwc.on('context-menu', (_e, params) => strato.segnaClic(pwc, params));
    win.on('resize', () => strato.posa());
  }

  // Notifica la shell che un popup è stato bloccato sul tab `tabId`. La shell
  // mostra l'avviso "Bloccato popup da <host>" con «Apri» per aprirlo.
  // `pagina`: l'avviso chiuso dall'utente tace finché la scheda resta su quella pagina. `chiesta`: la pagina che l'aveva
  // aperta, se intanto può essere cambiata. `delClic`: l'ha fermata il giudizio su un clic vero, e l'avviso non tace mai.
  _notifyPopupBlocked(tabId, url, wc = null, { chiesta = '', delClic = false } = {}) {
    try {
      let pagina = String(chiesta || '').split('#')[0];
      try { if (!pagina && wc) pagina = String(wc.getURL() || '').split('#')[0]; } catch (_) {}
      this._ricordaAvviso(tabId, url, pagina);
      // Posta, telefono e SMS non hanno un sito: l'avviso nomina la pagina che ci ha provato e l'app, non l'indirizzo.
      const app = isOsDelegatedScheme(url) ? new URL(url).protocol.toLowerCase().slice(0, -1) : '';
      const host = (app ? globalThis.SN_NOMI_SITO.sitoDi(pagina) : globalThis.SN_NOMI_SITO.sitoDi(url)) || (app ? '' : url);
      this.win.webContents.send('tabs:popup-blocked', { tabId, url, host, pagina, app, delClic });
    } catch (_) {}
  }

  // Posta, telefono e SMS chiesti da una pagina: col blocco dei popup acceso partono solo da un gesto, come le finestre.
  // `navigazione`: la navigazione è già partita, e il gesto che la porta Permessi l'ha messo da parte.
  _esternoDallaPagina(wc, tabId, url, referrer, { navigazione = false } = {}) {
    if (wc._filoInGiudizio) { wc._filoInGiudizio.aspetta(() => this._esternoDallaPagina(wc, tabId, url, referrer, { navigazione })); return; }
    const invito = Boolean(globalThis.SN_WALLET?.isInviteDeepLink?.(url));
    if (!invito && !isOsDelegatedScheme(url)) {
      // Il clic dell'utente su un indirizzo fermato (zoommtg:, ms-teams:…) lo dice (#482); la pagina da sola resta muta.
      const dalClic = Permessi.perUnaFinestra(wc, url, referrer)
        || (navigazione && (Permessi.gestoPerLaNavigazione(wc) || Permessi.navigazioneDaGesto(wc)));
      if (appDallaPagina(wc, url, Boolean(dalClic), this.win)) return;
      if (dalClic) this._avvisaFermato(this.tabs.find((t) => t.id === tabId), url, urlDellaPagina(wc));
      return;
    }
    // Per l'invito il clic che ha fatto partire la navigazione lo conta `invitoFermato`, che lo spegne all'arrivo (#664).
    const gesto = Permessi.perUnaFinestra(wc, url, referrer) || (!invito && navigazione && Permessi.gestoPerLaNavigazione(wc));
    // L'invito scelto dall'utente (anche dal menu di Filo, che alla pagina non dà il gesto) lo porta dentro Filo.
    if (invito) { invitoFermato(url, { win: this.win, wc: gesto ? null : wc }); return; }
    if (this.security.blockPopups && !gesto) {
      this._notifyPopupBlocked(tabId, url, wc);
      return;
    }
    openExternalScheme(url);
  }

  // Una pagina del computer che cerca il web lo trova chiuso (fileDelComputer.js): lo dice una volta per pagina, sulla
  // scheda davanti; per una dietro, quando passa davanti.
  _senzaRete(tab, url) {
    if (!tab || !this.tabs.includes(tab)) return;
    let pagina = '';
    try { pagina = String(tab.view.webContents.getURL() || '').split('#')[0]; } catch (_) {}
    if (tab._senzaReteDetto === pagina) return;
    if (this.activeId !== tab.id) { tab._senzaReteInAttesa = url; return; }
    tab._senzaReteDetto = pagina;
    tab._senzaReteInAttesa = null;
    const a = avvisoSenzaRete(url);
    try { this.win.webContents.send('shell:toast', { text: a.testo, opts: { unica: `${a.chiave}:${tab.id}`, tipo: 'indirizzo_fermato' } }); } catch (_) {}
  }

  apriAppChiesta(id) {
    return apriAppChiesta(String(id || ''), this.win);
  }

  // Il collegamento file: cliccato sulla pagina di un file (page-preload.js): un Word o una cartella della sua cartella
  // dicono il perché vero (#1905.15). Da una pagina web lo dice _seguiRifiutiDiChromium, che nomina il sito.
  indirizzoRifiutatoDallaPagina(wc, url) {
    if (!/^file:/i.test(String(url || '')) || !Permessi.gestoRecente(wc)) return;
    const tab = this.tabs.find((t) => t.view && t.view.webContents === wc);
    if (!this._daUnFile(tab, url) || this._fileDaFile(tab, url)) return;
    this._avvisaFermato(tab, url);
  }

  // Un file: o un data: che Chromium rifiuta alla pagina prima che Filo lo veda (collegamento, script, finestra nuova):
  // dopo un clic o un tasto veri dell'utente si dice, uno per gesto; quello che la pagina tenta da sola resta muto, e
  // quello che carica (riquadri, immagini, suoni) non è un'apertura (#1318, aperturaRifiutata.js).
  _seguiRifiutiDiChromium(wc) {
    AperturaRifiutata.segui(wc, {
      paginaWeb: (w) => /^https?:/i.test(urlDellaPagina(w)),
      // L'inizio del gesto (il tasto o il pulsante premuto): quello che il gesto fa accadere viene dopo.
      gestoDa: (w) => (Permessi.gestoEntro(w, Permessi.GESTO_MS) ? Math.min(w._filoGestoVeroAlle || Infinity, w._filoGestoAlle) : 0),
      suApertura: (w, url) => {
        if (!Permessi.gestoPerUnAvviso(w)) return;
        // Da un file aperto, uno che la sua scheda legge non è rifiutato: si segue, qui o in una scheda nuova (#1905.2).
        const tab = this.tabs.find((t) => t.view && t.view.webContents === w);
        if (this._fileDaFile(tab, url)) return;
        this._avvisaFermato(tab, url, urlDellaPagina(w));
      },
    });
  }

  // Da un file aperto un collegamento a un altro che la sua scheda legge si segue, da ogni strada: nella stessa scheda,
  // in una nuova (target, Ctrl/Cmd+clic, clic centrale, window.open, il tasto destro), dall'«Apri» del popup (#1905.2).
  _fileDaFile(tab, url) {
    return this._daUnFile(tab, url) && FileDelComputer.concessoDaLink(tab._fileConcesso, url);
  }

  _daUnFile(tab, url) {
    if (!tab || !tab._fileConcesso || !/^file:/i.test(String(url || ''))) return false;
    let da = '';
    try { da = String(tab.view.webContents.getURL() || ''); } catch (_) {}
    return /^file:/i.test(LettorePdf.originale(da) || da);
  }

  // Un indirizzo fermato sulla pagina di `tab`: un file della cartella che la pagina di un file legge, ma che lei non
  // segue (una cartella, un Word), dice il perché vero (#1905.15); il resto è fermato per sicurezza. Vero nel primo caso.
  // `pagina`: la pagina web che l'ha chiesto, che l'avviso nomina al posto del percorso.
  _avvisaFermato(tab, url, pagina = '') {
    const m = this._daUnFile(tab, url) ? FileDelComputer.motivoDaLink(tab._fileConcesso, url) : null;
    // Un Word chiesto da un clic si apre in Filo (#3494); una pagina da sola non apre schede.
    if (FileDelComputer.diDocumento(m) && Permessi.gestoSullaScheda(tab.view.webContents)) require('../services/documentiAperti').apriDaCollegamento(m.percorso, this.win).catch(() => {});
    else if (m && Permessi.gestoDellUtente(tab.view?.webContents)) FileDelComputer.apriOAvvisa(this.win, m).catch(() => FileDelComputer.avvisaNonAperto(this.win, m));
    else if (m) FileDelComputer.avvisaNonAperto(this.win, m);
    else avvisaIndirizzoFermato(url, this.win, pagina);
    return !!m;
  }

  // Un collegamento a un file lasciato sulla fila delle schede (#1905.15) vale come il Ctrl+clic sulla pagina davanti,
  // da cui parte il trascinamento: sul «+» una scheda nuova, al centro di una scheda quella, con la sua concessione.
  fileSullaFila(url, { id = null } = {}) {
    const davanti = this.tabs.find((t) => t.id === this.activeId);
    if (!this._fileDaFile(davanti, url)) { this._avvisaFermato(davanti, url); return null; }
    if (id == null) return this._apriFileDaFile(davanti, url) || null;
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return null;
    if (this._fileDaFile(tab, url)) {
      if (this._needsRecreate(tab, url)) this._recreateView(tab, url, { nuova: true });
      else try { tab.view.webContents.loadURL(url); } catch (_) {}
    } else {
      const nuova = FileDelComputer.concedi(url, { come: davanti._fileConcesso, finestra: this.partition });
      if (!nuova) return null;
      tab._fileConcesso = nuova;
      this._recreateView(tab, url, { nuova: true });
    }
    this.activate(id);
    return id;
  }

  // Un collegamento al web da una pagina del computer (#1905.12): col clic vero dell'utente si apre in una scheda
  // normale nuova, fuori dalla sessione del file, che resta senza rete; senza clic non porta da nessuna parte. La
  // pagina non legge i file accanto (#1905.1): l'indirizzo porta solo quello che porterebbe in un browser.
  _webDaFile(tab, url, { gesto = false, sfondo = false } = {}) {
    if (!gesto) { this._senzaRete(tab, url); return; }
    let da = '';
    try { da = tab._urlNavigato || tab.view.webContents.getURL(); } catch (_) {}
    this.apriDaCollegamento(url, { sfondo, daScheda: this.tabs.includes(tab) ? tab : null, gesto: true, fromUrl: da });
  }

  // Un collegamento dentro un PDF l'ha messo chi ha scritto il documento, non un modello: vale come da una pagina web e
  // non passa dalla porta delle uscite (#3490).
  _webDaPdf(tab, { url, disposition }, azioneMisurata) {
    const gesto = Permessi.gestoRecente(tab.view.webContents);
    if (gesto) this.apriDaCollegamento(url, { sfondo: disposition === 'background-tab', daScheda: tab, gesto, fromUrl: tab.url, azioneMisurata });
    return { action: 'deny' };
  }

  // Un file della cronologia della scheda che la sua concessione non copre (la scheda è passata al web dalla barra, ed è
  // stata riaperta lì): l'aveva aperto l'utente qui, e torna nella sessione della sua cartella (#1905.11). Solo dalla
  // cronologia: un salto chiesto da una pagina trova la sessione senza concessione.
  _fileDallaStoria(tab, url) {
    if (!/^file:/i.test(String(url || '')) || FileDelComputer.concessoDaLink(tab._fileConcesso, url)) return;
    const nuova = FileDelComputer.concedi(url, { finestra: this.partition });
    if (nuova) tab._fileConcesso = nuova;
  }

  // La scheda nuova legge quello che leggeva la sua: un collegamento vale come nella stessa scheda.
  _apriFileDaFile(tab, url, { activate = true } = {}) {
    let da = '';
    try { da = tab._urlNavigato || tab.view.webContents.getURL(); } catch (_) {}
    return this.openTab(url, {
      activate, openedByLink: true, fileDelComputer: true, fileCome: tab._fileConcesso,
      origine: { tipo: 'link', da, gesto: true, daScheda: tab.id },
    });
  }

  // Il tasto destro «Apri in nuova tab» su un collegamento della pagina di un file: l'id della scheda nuova, vero se
  // un avviso ha detto perché non si apre (una cartella, un Word), null se non è un file della sua cartella.
  apriFileDallaScheda(tabId, url) {
    const tab = this.tabs.find((t) => t.id === tabId);
    if (this._fileDaFile(tab, url)) return this._apriFileDaFile(tab, url);
    return this._daUnFile(tab, url) && FileDelComputer.motivoDaLink(tab._fileConcesso, url) ? this._avvisaFermato(tab, url) : null;
  }

  // Il lasciapassare che «Apri» dà alla finestra di accesso che la pagina richiede su suo ordine: una volta, subito.
  _riaperturaDiAccesso(tab, url) {
    const r = tab && tab._riaperturaAccesso;
    if (!r || r.url !== url || Date.now() > r.fino) return false;
    tab._riaperturaAccesso = null;
    return true;
  }

  // Chiamato da IPC quando l'utente clicca "Apri" sull'avviso — il popup era
  // legittimo (es. share dialog, OAuth) e va aperto bypassando il blocco dei
  // popup, NON la lista dei siti bloccati: quella la scavalca solo `apriComunque`,
  // l'«Apri comunque» della notifica di sito bloccato.
  // `daScheda`: la scheda che aveva chiesto il popup, il cui «Apri comunque» vale anche per lui.
  openBlockedPopup(url, { apriComunque = false, daScheda = null } = {}) {
    const origine = daScheda ? this.tabs.find((t) => t.id === daScheda) : null;
    this._segnaApertaDallAvviso(daScheda, url);
    if (this._fileDaFile(origine, url)) { this._apriFileDaFile(origine, url); return; }
    if (openExternalScheme(url)) return;
    if (this._riapriAccessoDallaPagina(origine, url)) return;
    const eredita = this._siteAllowedIn(origine, url);
    if (apriComunque) this._contaApriComunque(url);
    // Per il giudizio sui siti il popup resta chiesto dalla pagina: il clic su «Apri» è sulla notifica, non sul sito.
    // Senza una scheda di partenza è l'«Apri comunque» della chat; da una pagina di Filo il clic su «Apri» è suo.
    const da = (!origine || origine.isInternal) ? { tipo: 'filo', gesto: true }
      : { tipo: 'link', da: origine._urlNavigato || origine.view.webContents.getURL(), gesto: false };
    this.openTab(url, {
      activate: true,
      apriComunque: !!apriComunque || eredita,
      permessoRichieste: !!apriComunque || (eredita && !!origine._permessoRichieste),
      origine: da,
    });
  }

  // Una finestra di accesso aperta da Filo sarebbe staccata dal sito e l'esito non gli tornerebbe: la riapre la pagina
  // stessa, dal mondo isolato (che la pagina non può alterare), finché è ancora quella che l'aveva chiesta.
  _riapriAccessoDallaPagina(tab, url) {
    const a = tab && tab._accessoBloccato;
    if (!a || a.url !== url || tab.isInternal !== false || !isAuthPopup(url)) return false;
    let wc = null;
    try { wc = tab.view.webContents; } catch (_) {}
    if (!wc || wc.isDestroyed() || wc.getURL() !== a.pagina) return false;
    tab._accessoBloccato = null;
    tab._riaperturaAccesso = { url, fino: Date.now() + RIAPERTURA_ACCESSO_MS };
    const codice = `void window.open(${JSON.stringify(url)}, ${JSON.stringify(a.nome)}, ${JSON.stringify(a.misure)})`;
    try { wc.executeJavaScriptInIsolatedWorld(MONDO_RIAPERTURA, [{ code: codice }], false).catch(() => {}); } catch (_) { return false; }
    return true;
  }

  // #412 — un link "Scarica" con target=_blank (o window.open) apre una nuova
  // scheda che, servita con Content-Disposition:attachment, diventa subito uno
  // scaricamento: nessuna pagina si committa mai e la scheda resta a about:blank
  // — bianca, titolo "Nuova scheda", attiva — che l'utente deve chiudere a mano.
  // #441 — stesso attrito, un passo più in là: certi siti aprono una pagina
  // intermedia ("Grazie, il download partirà a breve…") che avvia il file da
  // sola. Ha contenuto vero, quindi la regola del #412 non la tocca, ma resta
  // una scheda usa e getta. La chiudiamo solo con la firma stretta descritta in
  // src/shared/downloadTabs.js (nata da un link, mai navigata dentro, mai
  // toccata dall'utente, download partito entro pochi secondi dal caricamento)
  // e, siccome lì qualcosa da perdere c'era, con un avviso "Riapri".
  // Il gestore download (services/downloads.js) ci passa la webContents che ha
  // originato lo scaricamento. La scheda superflua NON viene archiviata (non è
  // un sito che l'utente ha visitato per il suo contenuto): non passa da
  // closeTab.
  handleDownloadStarted(wc, info = null) {
    if (!wc) return;
    const tab = this.tabs.find((t) => {
      try { return t.view && t.view.webContents === wc; } catch (_) { return false; }
    });
    if (!tab) return;
    if (info) this._sbOnDownload(tab, info);
    // Una scheda che è diventata un file e porta l'avviso del sito resta: l'avviso sta su di lei (#814).
    if (tab.sbAvviso && !tab._everNavigated) { tab._sbSoloAvviso = true; return; }
    const decision = decideCloseOnDownload({
      isInternal: !!tab.isInternal,
      everNavigated: !!tab._everNavigated,
      openedByLink: !!tab._openedByLink,
      canBack: !!tab.canBack,
      userInputAt: tab._userInputAt || null,
      navigatedAt: tab._navigatedAt || null,
      now: Date.now(),
    });
    if (!decision.close) return;
    // La pagina-ponte aveva contenuto: l'utente deve poter tornare indietro se
    // quella scheda gli serviva davvero (chiudere da soli qualcosa di visibile
    // senza via di ritorno sarebbe peggio dell'attrito che togliamo).
    const undo = decision.reason === 'bridge'
      ? { title: tab.title, url: tab.url }
      : null;
    if (this._dropTab(tab) && undo) this._notifyBridgeTabClosed(undo);
  }
}

module.exports = { FinestreDellaPagina };
