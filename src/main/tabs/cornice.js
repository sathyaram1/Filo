// La scheda dentro la finestra: in vista o no, la sicurezza mostrata, la cornice in alto, lo schermo intero e Esc.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const Cookies = require('../services/cookies');
const { spingiAllaScheda } = require('../services/impostazioniPerOrigine');
const FileDelComputer = require('../services/fileDelComputer');
const { RiservaNuovaScheda, vistePerAnnunci, riserveDi } = require('./riservaNuovaScheda');
const { AvvisoSchermoPieno, partiDellAvviso } = require('../avvisoSchermoPieno');
const Finestrelle = require('../finestrelle');
const { schede } = require('../schedaDellaPagina');
const EscAiPezziDiFilo = require('../escAiPezziDiFilo');

// #514 — quanto aspettiamo la pagina prima di uscire dallo schermo intero per
// conto nostro. L'attesa serve a una cosa sola: dare alla pagina il tempo di
// dire "quell'Esc me lo sono preso io".
//
// Due tempi, perché i due casi sono diversi e mescolarli è già costato.
//  · Una pagina che RISPONDE (ha i pezzi di Filo dentro, si è presentata da
//    sola appena montata) risponde in entrambi i casi: se il tasto era suo lo
//    rivendica, se non lo era chiede lei l'uscita. Quindi qui l'attesa non è un
//    ritardo — l'uscita arriva quando arriva la sua risposta — ed è solo la
//    rete di sicurezza per il caso in cui quella risposta non arrivi MAI
//    (renderer morto, script che gira all'infinito). Larga: una pagina
//    impegnata mezzo secondo quando l'utente preme Esc rispondeva fuori tempo
//    massimo, e usciva dallo schermo intero chiudendo insieme il riquadro che
//    stava sopra — il danno di #514 da un'altra porta.
//  · Una pagina che NON risponde (il visore PDF, una pagina d'errore, una
//    scheda ancora vuota) non dirà niente per definizione: lì l'attesa è tutta
//    ritardo, e resta corta.
// In tutti e due i casi l'errore possibile è un'uscita in ritardo, mai restare
// chiusi dentro.
const ESC_ATTESA_MS = 400;
const ESC_ATTESA_PAGINA_CHE_RISPONDE_MS = 2500;

// #514 — quante volte di fila la pagina può dire "quell'Esc me lo sono preso io"
// prima che il main smetta di crederle: è la rete contro una pagina ostile, non
// il budget di chi usa Filo, che i riquadri li impila davvero (#648). Il conto
// sta qui, dove arriva l'input vero: nella pagina un evento finto lo azzerava.
const ESC_RIVENDICAZIONI_MAX = 10;

// Quanto si aspetta la conferma del sistema a un cambio di schermo intero chiesto da Filo (su Mac l'animazione dura
// quasi un secondo): oltre, l'evento della finestra è un gesto del sistema.
const ECO_FINESTRA_MS = 3000;

const tastoEsc = () => (globalThis.SN_TASTI ? globalThis.SN_TASTI.etichetta('Esc') : 'Esc');

class CorniceSchede {

  // Chi guarda: la scheda attiva di una finestra né nascosta né ridotta a
  // icona. `document.hidden` in una WebContentsView non lo dice (resta falso).
  inVista(tabId) {
    if (!tabId || tabId !== this.activeId) return false;
    try {
      if (this.win.isDestroyed?.() || this.win.isMinimized?.()) return false;
      if (this.win.isVisible && !this.win.isVisible()) return false;
    } catch (_) { return false; }
    return true;
  }

  // Alle pagine filo:// che hanno cambiato stato, e solo a loro: chi legge a
  // intervalli (la Gestione) smette da nascosta e si riallinea al rientro.
  _annunciaVista() {
    for (const t of this.tabs) {
      const ora = this.inVista(t.id);
      if (t._inVista === ora) continue;
      t._inVista = ora;
      const wc = t.view?.webContents;
      // Una home che torna in vista (scheda o finestra) rivede subito batteria e rete (#873).
      if (ora) { try { globalThis.SN_SISTEMA_MAIN?.schedaDavanti?.(wc); } catch (_) {} }
      try {
        if (!wc || wc.isDestroyed?.() || !String(wc.getURL() || '').startsWith('filo://')) continue;
        wc.send('filo:broadcast', { type: 'tab_in_vista', inVista: ora });
      } catch (_) {}
    }
  }

  // Le impostazioni nuove valgono anche per le schede GIÀ aperte.
  setSecurity(security) {
    this.security = {
      protectIpLeak: security?.protectIpLeak !== false,
      blockPopups: security?.blockPopups !== false,
    };
    const cookies = security?.cookies || {};
    this.cookieMode = Cookies.getMode({ security: { cookies } });
    this.trustedSites = Cookies.getTrustedSites({ security: { cookies } });
    this._connessoImpostazioni(cookies);
    for (const tab of schede(this)) this._applySecurity(tab);
  }

  // Idempotente: si può richiamare quante volte serve.
  _applySecurity(tab) {
    if (tab.isInternal) return; // le pagine filo:// sono fidate, niente da limitare
    try {
      // In una scheda proxata WebRTC non deve MAI aprire UDP diretto: con STUN qualsiasi sito
      // leggerebbe l'IP vero. Non disattivabile, vince sull'impostazione dell'utente.
      // Così una pagina del computer, che non ha rete (fileDelComputer.js).
      const policy = tab.proxy || FileDelComputer.inSessioneDiFile(tab.view.webContents)
        ? 'disable_non_proxied_udp'
        : (this.security.protectIpLeak ? 'default_public_interface_only' : 'default');
      tab.view.webContents.setWebRTCIPHandlingPolicy(policy);
    } catch (_) { /* policy non supportata in qualche build */ }
  }

  // Quanta shell resta scoperta dalla vista attiva. Serve a ritagliare lo
  // scatto della barra quando si annota tutta l'app col disegno.
  topChromeHeight() {
    if (this._corniceSalita()) return 0;
    return this.chromeCompact ? this.tabRowHeight : this.shellHeight;
  }

  // A schermo intero la cornice sale, salvo con una domanda che aspetta sopra la pagina (topInset: a schermo intero lo
  // chiede solo una domanda): coperta dalla pagina, nessuno la vedrebbe (#2595). Le schede scese dal bordo alto stanno
  // in una vista sopra la pagina, che non si sposta (#2097, filaSchermoIntero.js).
  _corniceSalita() {
    return !!this.contentFullscreen && !(this.topInset > 0);
  }

  setTopInset(px) {
    this.topInset = Math.max(0, Math.round(Number(px) || 0));
    this.layout();
  }

  // Idempotente; porta anche la finestra a tutto schermo di sistema, o i due
  // stati divergono. Ritorna lo stato risultante.
  setContentFullscreen(on) {
    on = !!on;    if (!on) this.schermoPieno.nascondi();
    // La modalità è cambiata: un'uscita ancora in attesa parla di un momento
    // che non c'è più.
    this.annullaUscitaSchermoIntero();
    this.azzeraRivendicazioniEsc();
    if (this.contentFullscreen === on) return on;
    this.contentFullscreen = on;
    this.schedeInAlto.azzera();
    if (on && this.filaSchermoIntero) this.filaSchermoIntero.prepara();
    this.strato.nascondi();
    Finestrelle.chiudiTutte(this.win);
    this.layout();
    this._allaFinestra(on);
    // Uscita per una strada diversa dall'Esc sulla pagina che aveva chiesto lo schermo pieno:
    // lei resterebbe convinta di averlo, col lettore dentro una vista tornata sotto la barra.
    if (!on && this.pageFullscreen) this._exitPageFullscreen();
    try {
      const type = globalThis.SN_MSG?.MSG?.FULLSCREEN_CHANGED || 'fullscreen_changed';
      this._broadcastToViews({ type, fullscreen: on });
      // Il quadrato fra le schede fa uscire: si chiama come l'azione, che la shell non ha (#2817.1).
      const nomeUscita = globalThis.SN_I18N?.t?.(globalThis.SN_DISPOSIZIONE_ICONE?.ICONE?.fullscreen?.uscita?.etichetta || 'menu_exit_fullscreen');
      if (this.win && !this.win.isDestroyed() && !this.win.webContents.isDestroyed()) this.win.webContents.send('filo:broadcast', { type, fullscreen: on, nomeUscita });
    } catch (_) {}
    return on;
  }

  // La finestra cambia quando il sistema conferma, e una richiesta che contraddice un cambio ancora in corso può cadere
  // (su Linux un'uscita chiesta mentre entra): si tiene l'eco atteso dell'ultima richiesta che cambia qualcosa.
  _allaFinestra(on) {
    const w = this.win;
    try {
      if (!w || w.isDestroyed() || typeof w.setFullScreen !== 'function') return;
      if (w.isFullScreen() !== on) this._ecoFinestra = { on, fino: Date.now() + ECO_FINESTRA_MS };
      w.setFullScreen(on);
    } catch (_) {}
  }

  // La finestra è entrata o uscita (window.js). L'eco di una nostra richiesta superata dalla successiva non cambia la
  // modalità: si richiede quella voluta (#1461.6). Un cambio che non abbiamo chiesto è del sistema, e si adotta.
  finestraCambiata(on) {
    const eco = this._ecoFinestra;
    const nostro = !!eco && eco.on === on && Date.now() <= eco.fino;    if (nostro) this._ecoFinestra = null;    if (this.contentFullscreen === on) { this.layout(); return; }
    if (!nostro) { this.setContentFullscreen(on); return; }
    this._allaFinestra(this.contentFullscreen);
    this.layout();
  }

  toggleContentFullscreen() {
    return this.setContentFullscreen(!this.contentFullscreen);
  }

  // Lo schermo pieno l'ha chiesto questa pagina col suo pulsante (un video): il tasto dello schermo intero
  // premuto lì è suo, come l'Esc. Da un'altra scheda o dalla barra vale il tasto di Filo.
  schermoPienoDi(wc) {
    if (!this.pageFullscreen || !wc) return false;
    const t = this.tabs.find((x) => x.id === this.pageFullscreenTabId);
    return !!(t && t.view && t.view.webContents === wc);
  }

  // Fa uscire dal fullscreen HTML5 la pagina che l'aveva chiesto, quando a
  // spegnere lo schermo intero è stato qualcun altro. Best-effort: se la scheda
  // non c'è più (chiusa, processo caduto) resta solo da dimenticarla, così la
  // deroga dell'Esc non sopravvive alla pagina che la giustificava.
  _exitPageFullscreen() {
    const owner = this.tabs.find((t) => t.id === this.pageFullscreenTabId);
    this.pageFullscreen = false;
    this.pageFullscreenTabId = null;
    if (!owner) return;
    try {
      owner.view.webContents
        .executeJavaScript('try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {} true', false)
        .catch(() => {});
    } catch (_) {}
  }

  // #514 — regola UNICA dell'Esc a schermo intero: premuto sulla pagina è PRIMA suo, e si
  // esce solo se nessuno se l'è preso. `tabId` null = arriva dalla barra. True = gestito.
  handleFullscreenEscape(tabId = null) {
    if (!this.contentFullscreen) return false;
    // Dalla barra, o da una scheda che non è davanti: la pagina quel tasto non
    // lo vedrà mai, quindi si decide subito.
    if (tabId == null || tabId !== this.activeId) {
      this.setContentFullscreen(false);
      return true;
    }
    // La pagina si è già presa gli ultimi Esc uno dopo l'altro, senza che
    // l'utente facesse nient'altro in mezzo: da qui in avanti non le crediamo
    // più e usciamo noi. È il tetto che nessun sito può azzerare.
    const sfiduciata = (this._escRivendicazioni || 0) >= ESC_RIVENDICAZIONI_MAX;
    // Lo schermo pieno se l'è preso la PAGINA (il pulsante del lettore video) e
    // il tasto arriva da lei. Qui il tasto NON si può lasciar passare: il
    // browser lo consuma per uscire dal suo fullscreen e il documento non lo
    // vede mai — la traccia dei tasti della pagina resta vuota — quindi ogni
    // riquadro che Filo ha aperto sopra la pagina veniva scavalcato, restava
    // aperto e la modalità se ne andava lo stesso (#514, giro 10). Ce lo
    // prendiamo noi (l'unico modo di fermare l'uscita del browser) e lo
    // consegniamo alla pagina, che poi decide con la regola di sempre.
    const nostro = this.pageFullscreen && tabId === this.pageFullscreenTabId
      ? this._inoltraEscAllaPagina(tabId)
      : false;
    // Al tetto si esce, ma il tasto resta della pagina: prendercelo lasciava
    // aperto il riquadro in cima e portava via la modalità (#514 fatto da noi).
    if (sfiduciata) this.setContentFullscreen(false);
    else this.armaUscitaSchermoIntero(tabId);
    return nostro;
  }

  // Consegna alla pagina l'Esc che il browser le avrebbe mangiato. Torna true
  // se il messaggio è partito, cioè se il tasto ce lo siamo presi noi.
  _inoltraEscAllaPagina(tabId) {
    const tab = this.tabs.find((t) => t.id === tabId);
    const wc = tab?.view?.webContents;
    if (!wc || wc.isDestroyed?.()) return false;
    const type = globalThis.SN_MSG?.MSG?.ESC_INOLTRATO || 'esc_inoltrato';
    const frame = EscAiPezziDiFilo.frameDellEsc(wc);
    try {
      if (frame && !frame.detached) frame.send('filo:broadcast', { type });
      else wc.send('filo:broadcast', { type });
    } catch (_) { return false; }
    return true;
  }

  // Solo il frame principale può chiedere l'uscita al browser: la richiesta di
  // un riquadro incorporato gliela giriamo noi.
  chiediEscAlFramePrincipale(tabId) {
    const tab = tabId != null ? this.tabs.find((t) => t.id === tabId) : null;
    const wc = tab?.view?.webContents;
    if (!wc || wc.isDestroyed?.()) return;
    const type = globalThis.SN_MSG?.MSG?.ESC_CHIEDI_TASTO || 'esc_chiedi_tasto';
    try {
      const mf = wc.mainFrame;
      if (mf && !mf.detached) mf.send('filo:broadcast', { type });
      else wc.send('filo:broadcast', { type });
    } catch (_) {}
  }

  // Il menu nello strato non nasce nella pagina, che non lo sa aperto e non chiederebbe il tasto: il browser si
  // prenderebbe l'Esc per uscire dallo schermo pieno del sito.
  chiediEscSopraLoSchermoPieno(wc) {
    if (this.schermoPienoDi(wc)) this.chiediEscAlFramePrincipale(this.pageFullscreenTabId);
  }

  // Lo chiama chi vede l'input VERO, mai la pagina: è ciò che rende il tetto
  // inattaccabile da un evento fabbricato.
  azzeraRivendicazioniEsc() {
    this._escRivendicazioni = 0;
  }

  // L'uscita parte solo se nessuno rivendica il tasto; quanto si aspetta
  // dipende da chi c'è dall'altra parte (ESC_ATTESA_MS).
  armaUscitaSchermoIntero(tabId = null) {
    this.annullaUscitaSchermoIntero();
    const tab = tabId != null ? this.tabs.find((t) => t.id === tabId) : null;
    const attesa = tab && tab._rispondeAllEsc
      ? ESC_ATTESA_PAGINA_CHE_RISPONDE_MS
      : ESC_ATTESA_MS;
    this._escUscitaTimer = setTimeout(() => {
      this._escUscitaTimer = null;
      if (this.contentFullscreen) this.setContentFullscreen(false);
    }, attesa);
    // Un timer non deve tenere sveglio il processo.
    try { this._escUscitaTimer.unref?.(); } catch (_) {}
  }

  // La pagina si è presentata: ha i pezzi di Filo dentro e a un Esc risponde
  // comunque, quindi da qui in poi il main la aspetta invece di uscire a tempo.
  paginaRispondeAllEsc(tabId) {
    if (tabId == null) return;
    const t = this._perScheda(tabId);
    if (t) t._rispondeAllEsc = true;
  }

  annullaUscitaSchermoIntero() {
    if (!this._escUscitaTimer) return;
    clearTimeout(this._escUscitaTimer);
    this._escUscitaTimer = null;
  }

  // Tollerante sul mittente: le schede in secondo piano il tasto non lo
  // ricevono, e un riquadro dentro un iframe parla per la sua pagina.
  escConsumato(tabId = null) {
    if (tabId != null && tabId !== this.activeId) return;
    if (this._escUscitaTimer) this._escRivendicazioni = (this._escRivendicazioni || 0) + 1;
    this.annullaUscitaSchermoIntero();
  }

  // Idempotente. La shell la richiama a ogni cambio di pagina attiva.
  setChromeCompact(on) {
    on = !!on;
    if (this.chromeCompact === on) return on;
    this.chromeCompact = on;
    this.layout();
    return on;
  }

  // #514 — a OGNI frame, non al solo principale: anche nei riquadri incorporati c'è il menu
  // del tasto destro, e lì l'Esc va deciso, o la voce di menu promette il contrario.
  _broadcastToViews(message) {
    for (const { wc, inVista } of vistePerAnnunci(this)) spingiAllaScheda(wc, message, { inVista });
  }

  // #1526 — chi si è preso lo schermo pieno lo dice la pillola: il frame che l'ha chiesto, letto adesso dal gestore
  // dei permessi, mai il titolo.
  _schermoPienoChiesto(tab) {
    let pagina = '';
    try { pagina = tab.view.webContents.getURL(); } catch (_) { pagina = ''; }
    const da = tab._schermoPienoDa;
    tab._schermoPienoDa = null;
    const chiede = da && Date.now() - da.alle < 10_000 ? da.url : '';
    tab._schermoPienoParti = partiDellAvviso(pagina || tab.url, chiede, tastoEsc());
  }

  // La frase per la scheda davanti finché lo schermo pieno l'ha chiesto un sito, o null. Un'altra scheda (anche una
  // che la pagina ha aperto col suo clic) sta a schermo pieno senza averlo chiesto: si nomina da sé, Filo escluso.
  _partiSchermoPieno(tab) {
    if (!tab || !this.pageFullscreen || !this.contentFullscreen || tab.id !== this.activeId) return null;
    if (tab.id === this.pageFullscreenTabId) return tab._schermoPienoParti || null;
    let url = '';
    try { url = tab.view.webContents.getURL(); } catch (_) { url = ''; }
    url = url || tab.url || '';
    if (/^filo:/i.test(url)) return null;
    tab._schermoPienoParti = partiDellAvviso(url, '', tastoEsc());
    return tab._schermoPienoParti;
  }

  _avvisaSchermoPieno() {
    const parti = this._partiSchermoPieno(this.tabs.find((t) => t.id === this.activeId));
    if (parti) this.schermoPieno.mostra(parti);
    else this.schermoPieno.nascondi();
  }

  // Col puntatore sul bordo alto la pillola torna, o se è già lì riparte il suo tempo.
  _ricompariSchermoPieno(tab) {
    const parti = this._partiSchermoPieno(tab);
    if (parti) this.schermoPieno.ricompari(parti);
  }

  // La scheda davanti che non l'ha chiesto va altrove (quella aperta dalla pagina nasce vuota e poi carica il suo
  // sito): se cambia chi si nomina, la pillola lo dice.
  _schermoPienoNavigata(tab) {
    const prima = JSON.stringify(tab._schermoPienoParti || null);
    const parti = this._partiSchermoPieno(tab);
    if (parti && JSON.stringify(parti) !== prima) this.schermoPieno.mostra(parti);
  }

  // La scheda davanti prende la tastiera se questa era su una scheda che non si
  // vede più, o su niente perché la view chiusa se l'è portata via: senza, dopo
  // Ctrl+W, Alt+cifra o Alt+S i tasti non arrivano a nessuno finché non si
  // clicca (#838). La barra che ha la tastiera la tiene; Filo dietro non la ruba.
  // Una scheda coperta dall'avviso del sito pericoloso dà la tastiera all'avviso, mai alla pagina (#813.5).
  // Quello che l'utente vede sotto le viste posate sulla pagina (barra, avvisi): l'avviso del sito quando copre la
  // scheda, sennò la scheda. I gesti del loro vuoto vanno qui, mai alla pagina che l'avviso nasconde.
  vistaSottoIlVuoto() {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (!tab) return null;
    return this._copertaDa(tab) || (this.riquadri ? this.riquadri.vistaSopra(tab.view.webContents) : null) || tab.view || null;
  }

  // La vista che nasconde la pagina all'utente (la conferma aperta, l'avviso del sito pericoloso), o null. I riquadri di
  // Filo sopra la pagina non la nascondono: la pagina resta lei, con i suoi comandi e il suo Aiuto (#1509.3).
  _copertaDa(tab) {
    const domanda = this.conferme && this.conferme.mostrata ? this.conferme.vista : null;
    const avviso = this.avvisoSito && this.avvisoSito.coperta() === tab && this.avvisoSito.webContents() ? this.avvisoSito.vista : null;
    return domanda || avviso || null;
  }

  paginaScoperta(tab) {
    return !!tab && !this._copertaDa(tab);
  }

  // Dalla fila delle schede la tastiera non si toglie (chi ci ha cliccato la vuole lì), salvo `ancheDallaShell`: il
  // giro di Ctrl+Tab partito da una pagina, che l'aveva portata lì solo per vedere il rilascio di Ctrl.
  _tastieraAllaSchedaAttiva({ ancheDallaShell = false } = {}) {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (!tab || this.win.isDestroyed() || !this.win.isFocused()) return;
    const avviso = this.avvisoSito.coperta() === tab ? this.avvisoSito.webContents() : null;
    const dest = this.barraIndirizzo.webContents() || avviso || this.riquadri.tastieraPer(tab.view.webContents)
      || (this.scriviOvunque && this.scriviOvunque.tastieraPer(tab)) || tab.view.webContents;
    const col = require('electron').webContents.getFocusedWebContents();
    if ((col === this.win.webContents && !ancheDallaShell) || col === dest) return;
    try { dest.focus(); } catch (_) {}
  }
}

module.exports = { CorniceSchede };
