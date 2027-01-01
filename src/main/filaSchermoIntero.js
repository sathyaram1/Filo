// La fila delle schede a schermo intero (#2097): una vista sopra la pagina, così scendendo dal bordo alto non la sposta
// e il sito non rifà l'impaginazione. Quando scende lo decide schedeInAlto.js; i menu del tasto destro sono della shell.
// Regole: patterns/la-shell-non-disegna-sopra-la-pagina.md

const path = require('node:path');

const ALTEZZA = 40;
const MAX_TITOLO = 300;
const coord = (v) => Math.max(-10000, Math.min(10000, Math.round(Number(v) || 0)));
const testo = (v, max = MAX_TITOLO) => (typeof v === 'string' ? v : String(v == null ? '' : v)).slice(0, max);

class FilaSchermoIntero {
  // tm: il TabManager della finestra. Le voci sono le stesse strade della fila della shell (tabs.js, ipc.js).
  constructor(win, tm, { dopoInCima = () => {}, restituisciTastiera = () => {}, suInput = () => {} } = {}) {
    this.win = win;
    this.tm = tm;
    this.dopoInCima = dopoInCima;
    this.restituisciTastiera = restituisciTastiera;
    this.suInput = suInput;
    this.vista = null;
    this.pronta = false;
    this.tema = null;
    this.iconeInviate = new Map();
    if (win&& typeof win.once === 'function') win.once('closed', () => this._butta());
  }

  // Deve: la cornice è salita e le schede sono scese dal bordo alto.
  _deve() {
    const tm = this.tm;
    return !!(tm && tm.schedeInAlto && tm.schedeInAlto.visibili && tm._corniceSalita && tm._corniceSalita());
  }

  // Quanto copre in cima alla pagina adesso: chi si apre sotto (la barra laterale) parte da qui.
  altezza() {
    return this._deve() ? ALTEZZA : 0;
  }

  mostrata() {
    return !!(this.vista && !this.vista.webContents.isDestroyed() && this.vista.getBounds().height > 0);
  }

  // Entrando a schermo intero la vista si carica subito: quando il puntatore arriva in alto la fila è già pronta.
  prepara() {
    this._vista();
  }

  // Chiamata dal layout delle schede.
  posa() {
    if (!this._deve()) { this._togli(); return; }
    const vista = this._vista();
    if (!vista || !this.pronta) return;
    let a = null;
    try { a = this.tm._areaPagina(); } catch (_) { a = null; }
    if (!a || !(a.width > 0)) { this._togli(); return; }
    const entra = !this.mostrata();
    // Il tema si rilegge a ogni discesa: un cambio in Preferenze vale dalla prossima.
    if (entra) this._leggiTema().then(() => this.aggiorna()).catch(() => {});
    vista.setBounds({ x: a.x, y: a.y, width: a.width, height: Math.min(ALTEZZA, Math.max(0, a.height)) });
    this._inCima();
    vista.setVisible(true);
    this.aggiorna({ entra });
  }

  // Le schede sono cambiate (sessione.js, _broadcast): la fila in vista si ridisegna.
  aggiorna({ entra = false } = {}) {
    if (!this.mostrata() || !this.pronta) return;
    try {
      this.vista.webContents.send('fila-schermo-intero:stato', {
        snap: this.tm._snapshotPerFila(this.iconeInviate), tema: this.tema, incognito: !!this.tm.incognito, esci: this._nomeUscita(), entra,
      });
    } catch (_) {}
  }

  _nomeUscita() {
    // Il nome dell'uscita è quello dell'azione, scritto in un posto solo (#2817.3): qui nessuna copia di riserva.
    if (!globalThis.SN_DISPOSIZIONE_ICONE) require('../shared/disposizioneIcone.js');
    try { return globalThis.SN_I18N.t(globalThis.SN_DISPOSIZIONE_ICONE.ICONE.fullscreen.uscita.etichetta); } catch (_) { return ''; }
  }

  // Quello che la shell legge dalle impostazioni per la sua fila; chiaro e scuro li dà a tutte e due nativeTheme.
  async _leggiTema() {
    let s = {};
    try { s = (await globalThis.SN_STORAGE?.getSettings?.()) || {}; } catch (_) { s = {}; }
    this.tema = { tokens: s.themeTokens || {}, tabColor: s.tabColor || null };
  }

  _togli() {
    const vista = this.vista;
    if (!vista || vista.webContents.isDestroyed()) return;
    let aveva = false;
    try { aveva = require('electron').webContents.getFocusedWebContents() === vista.webContents; } catch (_) {}
    // Il nome di un tasto della fila non resta a galleggiare sulla pagina.
    if (this.mostrata()) { try { require('./popup-tooltip').hideTooltip(); } catch (_) {} }
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    if (aveva) this.restituisciTastiera();
  }

  _inCima() {
    const cv = this.win.contentView;
    const figli = cv.children || [];
    if (figli[figli.length - 1] !== this.vista) cv.addChildView(this.vista);
    try { this.dopoInCima(); } catch (_) {}
  }

  // Un gesto arrivato dalla fila: id e coordinate passano da qui, mai un indirizzo o un comando.
  _gesto(canale, dati) {
    const tm = this.tm;
    const id = dati && typeof dati.id === 'string' ? dati.id : '';
    const scheda = id ? (tm.tabs || []).find((t) => String(t.id) === id) : null;
    if (canale === 'fila-schermo-intero:attiva') { if (scheda) tm.activate(scheda.id); return; }
    // Le strade della fila della shell (tabs/gestiFila.js), con lo stesso `via` per la X e per il clic centrale.
    if (canale === 'fila-schermo-intero:chiudi') {
      if (scheda) require('./tabs/gestiFila').chiudi(tm, scheda.id, dati && dati.via === 'clic_centrale' ? 'clic_centrale' : 'pulsante_x');
      return;
    }
    if (canale === 'fila-schermo-intero:sblocca') { if (scheda) tm.bloccaScheda(scheda.id, false); return; }
    if (canale === 'fila-schermo-intero:muta') { if (scheda) tm.toggleMute(scheda.id); return; }
    if (canale === 'fila-schermo-intero:ascolto') { if (scheda) require('./services/lettoreAudioAscolto').comandaScheda(scheda, 'alterna'); return; }
    if (canale === 'fila-schermo-intero:osserva') { if (scheda) this._allaShell('osserva', scheda); return; }
    if (canale === 'fila-schermo-intero:nuova') { require('./tabs/gestiFila').apri(tm, 'filo://newtab/', 'pulsante_scheda'); return; }
    if (canale === 'fila-schermo-intero:esci') { tm.setContentFullscreen(false); return; }
    if (canale === 'fila-schermo-intero:menu') { this._menu(dati, scheda); return; }
    if (canale === 'fila-schermo-intero:link') {
      if (!dati || typeof dati !== 'object') return;
      const d = { url: testo(dati.url, require('./linkSuScheda').MAX_URL) };
      if (scheda) d.id = scheda.id;
      else if (Number.isInteger(dati.indice) && dati.indice >= 0) d.indice = dati.indice;
      require('./linkSuScheda').ricevi(tm, d);
      return;
    }
    if (canale === 'fila-schermo-intero:suggerimento') {
      const b = this.vista.getBounds();
      const { showTooltip, hideTooltip } = require('./popup-tooltip');
      if (dati && dati.testo) showTooltip(this.win, testo(dati.testo), b.x + coord(dati.x), b.y + coord(dati.y));
      else hideTooltip();
    }
  }

  // Il tasto destro lo apre la shell, coi menu della linguetta e della fila: un solo posto per le voci (shell.js).
  _menu(dati, scheda) {
    const cosa = dati && ['nuova', 'finestra'].includes(dati.cosa) ? dati.cosa : 'fila';
    this._allaShell(scheda ? 'scheda' : cosa, scheda, dati);
  }

  _allaShell(cosa, scheda, dati) {
    const shell = this.win && this.win.webContents;
    if (!shell || shell.isDestroyed() || !this.mostrata()) return;
    const b = this.vista.getBounds();
    try { shell.send('shell:menu-da-fuori', { cosa, id: scheda ? scheda.id : '', x: b.x + coord(dati && dati.x), y: b.y + coord(dati && dati.y) }); } catch (_) {}
  }

  _vista() {
    if (this.vista && !this.vista.webContents.isDestroyed()) return this.vista;
    if (!this.win || this.win.isDestroyed()) return null;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'fila-schermo-intero-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    vista.setBackgroundColor('#00000000');
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    this.vista = vista;
    this.pronta = false;
    this.iconeInviate = new Map();
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    // La tastiera resta alla pagina: un clic sulla fila gliela restituisce al giro dopo, come la pillola. Non mentre si
    // scrive nello spazio a destra del «+» (#4023), dove anche Esc è del testo.
    const Scrivi = this.tm.scrivi;
    if (Scrivi) Scrivi.seguiFila(wc);
    wc.on('focus', () => setTimeout(() => { if (!Scrivi || !(Scrivi.scrive() || Scrivi.sulloSpazio())) this.restituisciTastiera(); }, 0));
    wc.on('before-input-event', (e, input) => {
      if (Scrivi && Scrivi.scrive()) return;
      if (input && input.type === 'keyDown' && String(input.key || '') === 'Escape') { e.preventDefault(); this.tm.setContentFullscreen(false); }
    });
    try { require('./shortcuts').collegaScorciatoie(wc, this.win); } catch (_) {}
    wc.on('input-event', (_e, input) => { try { this.suInput(input); } catch (_) {} });
    wc.on('ipc-message', (_e, canale, dati) => {
      if (!this.mostrata()) return;
      try { this._gesto(canale, dati); } catch (_) {}
    });
    wc.once('did-finish-load', async () => {
      await this._leggiTema();
      this.pronta = true;
      this.posa();
    });
    wc.on('render-process-gone', () => this._butta());
    wc.loadURL('filo://shell/fila-schermo-intero.html');
    return vista;
  }

  _butta() {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    if (!vista) return;
    try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (!vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
  }
}

module.exports = { FilaSchermoIntero, ALTEZZA };
