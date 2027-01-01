// La scheda del sì per portare le password da un altro browser (#4261), in alto sopra la pagina da cui si è partiti: una
// vista di Filo, che la pagina non legge e non preme. È grande quanto il riquadro: il resto della pagina resta usabile.
// Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md
'use strict';

const path = require('node:path');
const { collegaScorciatoie } = require('./shortcuts');
const { temaDi } = require('./confermeSopraPagina');

const LARGHEZZA = 440;
const STACCO = 12;
// Un clic o un Invio partiti prima di leggerla non valgono un sì.
const ARMA_MS = 500;
const PAGINA = 'filo://shell/porta-password.html';
const FAI = new Set(['scelta', 'si', 'no', 'riprova', 'riapri', 'scegli', 'file', 'quali', 'indietro']);
const QUALI = new Set(['nuove', 'uguali', 'diverse']);

const aperte = new Map();

class Scheda {
  constructor(win, { gesto, persa }) {
    this.win = win;
    this.gesto = gesto;
    this.persa = persa;
    this.tabs = win._filoTabs;
    this.idScheda = this.tabs.activeId;
    this.vista = null;
    this.pronta = false;
    this.altezza = 0;
    this.stato = null;
    this.vistaDa = 0;
    aperte.set(win, this);
    this._chiusaFinestra = () => this._persa();
    win.once('closed', this._chiusaFinestra);
  }

  _tab() { return this.tabs.tabs.find((t) => t.id === this.idScheda) || null; }

  _pagina() { const t = this._tab(); return (t && t.view && t.view.webContents) || null; }

  mostra(stato) {
    if (this.chiusa) return;
    const nuova = !this.stato || this.stato.fase !== stato.fase;
    this.stato = stato;
    if (nuova) this.vistaDa = 0;
    this._vista();
    this._invia();
    this.posa();
  }

  async _invia() {
    if (!this.pronta || !this.stato) return;
    let s = {};
    try { s = (await globalThis.SN_STORAGE.getSettings()) || {}; } catch (_) {}
    if (!this.chiusa && this.vista && !this.vista.webContents.isDestroyed()) this.vista.webContents.send('porta-password:stato', { ...this.stato, tema: temaDi(s) });
  }

  seguiTema(s) {
    try { if (this.pronta) this.vista.webContents.send('porta-password:stato', { ...this.stato, tema: temaDi(s) }); } catch (_) {}
  }

  // Dal layout delle schede: si vede solo sopra la sua, e se quella è stata chiusa il giro finisce.
  posa() {
    if (this.chiusa || this.win.isDestroyed()) return;
    const t = this._tab();
    if (!t) { this._persa(); return; }
    if (!this.pronta || !this.altezza) return;
    const a = this.tabs.activeId === this.idScheda && t.view ? t.view.getBounds() : null;
    if (!a || a.width < 120 || a.height < 80) { this.vista.setVisible(false); this.vistaDa = 0; return; }
    const width = Math.min(LARGHEZZA, a.width - 2 * STACCO);
    this.vista.setBounds({ x: Math.round(a.x + (a.width - width) / 2), y: a.y + STACCO, width, height: Math.min(this.altezza, a.height - 2 * STACCO) });
    this.inCima();
    this.vista.setVisible(true);
    if (!this.vistaDa) { this.vistaDa = Date.now(); this._tastiera(); }
  }

  inCima() {
    if (this.chiusa || !this.vista || !this.pronta) return;
    const cv = this.win.contentView;
    if ((cv.children || []).at(-1) !== this.vista) cv.addChildView(this.vista);
    try { if (this.tabs.barra) this.tabs.barra._inCima(); } catch (_) {}
  }

  // La domanda prende la tastiera (Esc dice «Non ora»); a importazione finita torna alla pagina, che ripropone la voce.
  _tastiera() {
    if (!this.win.isFocused()) return;
    try { if (this.stato.fase === 'esito') this._restituisci(); else this.vista.webContents.focus(); } catch (_) {}
  }

  _restituisci() {
    const wc = this._pagina();
    if (wc && !wc.isDestroyed() && this.tabs.activeId === this.idScheda) { try { wc.focus(); } catch (_) {} }
  }

  richiama() {
    if (this.chiusa) return;
    if (this.tabs.activeId !== this.idScheda) this.tabs.activateTab(this.idScheda);
    this.davanti();
  }

  // Filo torna davanti sulla scheda da cui si era partiti.
  davanti() {
    if (this.chiusa || this.win.isDestroyed()) return;
    try {
      if (this.win.isMinimized()) this.win.restore();
      if (!require('./test-window-mode').nascoste?.()) { this.win.show(); this.win.focus(); }
      if (process.platform === 'darwin') require('electron').app.focus({ steal: true });
    } catch (_) {}
  }

  apriElenco(quali) {
    const wc = this._pagina();
    const url = `filo://password/password.html#portate=${quali}`;
    if (wc && /^filo:\/\/password\//.test(wc.getURL())) wc.loadURL(url).catch(() => {});
    else this.tabs.openTab(url);
  }

  _vista() {
    if (this.vista) return;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'porta-password-preload.js'),
        contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false,
      },
    });
    this.vista = vista;
    vista.setBackgroundColor('#00000000');
    vista.setVisible(false);
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    collegaScorciatoie(wc, this.win);
    wc.on('ipc-message', (_e, canale, d) => {
      if (canale === 'porta-password:misura') {
        const h = Math.ceil(Number(d) || 0);
        if (h > 0 && h < 4000 && h !== this.altezza) { this.altezza = h; this.posa(); }
      } else if (canale === 'porta-password:gesto') this._gesto(d);
    });
    wc.once('did-finish-load', () => { this.pronta = true; this._invia(); });
    wc.on('render-process-gone', () => this._persa());
    // Carica fuori dalla finestra (ci entra alla prima posa): dentro si prenderebbe la tastiera di chi scrive.
    wc.loadURL(PAGINA).catch(() => {});
  }

  _gesto(d) {
    if (!d || !FAI.has(d.fai) || !this.vistaDa || d.fase !== this.stato.fase) return;
    if (d.fai !== 'no' && Date.now() - this.vistaDa < ARMA_MS) return;
    this.gesto({
      fai: d.fai, i: Number.isInteger(d.i) ? d.i : -1, quali: QUALI.has(d.quali) ? d.quali : '',
      file: d.fai === 'file' && typeof d.file === 'string' ? d.file.slice(0, 4096) : '',
    });
  }

  _persa() {
    if (this.chiusa) return;
    this.chiudi();
    this.persa();
  }

  chiudi() {
    if (this.chiusa) return;
    this.chiusa = true;
    aperte.delete(this.win);
    const vista = this.vista;
    this.vista = null;
    if (this.win.isDestroyed()) return;
    this.win.removeListener('closed', this._chiusaFinestra);
    let suo = false;
    try { suo = !!vista && require('electron').webContents.getFocusedWebContents() === vista.webContents; } catch (_) {}
    try { if (vista) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (vista && !vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
    if (suo) this._restituisci();
  }
}

const apri = (win, opz) => new Scheda(win, opz);
const posa = (win) => { const s = aperte.get(win); if (s) s.posa(); };
const inCima = (win) => { const s = aperte.get(win); if (s) s.inCima(); };
const seguiTema = (s) => { for (const x of aperte.values()) x.seguiTema(s || {}); };

module.exports = { apri, posa, inCima, seguiTema, LARGHEZZA };
