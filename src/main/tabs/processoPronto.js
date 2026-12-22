// Una vista vuota col processo già nato, per la prossima pagina di Filo: farlo nascere costava più del caricamento.
// Non è una pagina pronta (quella è riservaNuovaScheda.js): niente contenuto, niente annunci, niente scheda finché non serve.
// Prova: tests/processo-pronto.spec.mjs

const VUOTA = 'about:blank';
const DOPO_AVVIO_MS = 2_000;
const DOPO_USO_MS = 1_000;
const DOPO_CROLLO_MS = 5_000;

class ProcessoPronto {
  constructor(manager) {
    this.m = manager;
    this.vista = null;
    this.spento = process.env.FILO_PROCESSO_PRONTO === '0';
    this.voluto = true;
    this._timer = null;
  }

  imposta(v) {
    this.voluto = !(v && v.attivo === false);
    if (!this.voluto) this._ferma();
    else if (!this.vista) this.avvio();
  }

  // Alla riapertura il processore serve alle schede: si aspetta che siano tornate.
  avvio() {
    this.m.codaRiapertura.finita().then(() => this.prepara(DOPO_AVVIO_MS));
  }

  // Con la finestra dell'avvio: il processo della prima pagina nasce mentre Filo finisce di prepararsi.
  subito() { this._crea(); }

  prepara(fra = DOPO_USO_MS) {
    if (this.spento || !this.voluto || this.vista || this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this._crea(); }, fra);
    this._timer.unref?.();
  }

  _crea() {
    const { m } = this;
    if (this.spento || !this.voluto || this.vista || !m.win || m.win.isDestroyed()) return;
    const url = 'filo://newtab/';
    const vista = m._makeView(url, m._partitionFor(url));
    this.vista = vista;
    vista.setVisible(false);
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('render-process-gone', () => { if (this.vista === vista) { this._butta(); this.prepara(DOPO_CROLLO_MS); } });
    wc.loadURL(VUOTA).catch(() => {});
  }

  /** La vista per una pagina di Filo nella sessione `ses`, o null; da lì in poi è di chi la prende. */
  prendi(ses) {
    const wc = this.vista?.webContents;
    if (this.spento || !wc || wc.isDestroyed() || wc.isCrashed() || wc.session !== ses) return null;
    const { vista } = this;
    this.vista = null;
    // La pagina vuota di prima non è un «Indietro».
    const pulisci = (_e, url) => {
      if (url === VUOTA) return;
      wc.removeListener('did-navigate', pulisci);
      try { wc.navigationHistory.clear(); } catch (_) {}
    };
    wc.on('did-navigate', pulisci);
    this.prepara();
    return vista;
  }

  _butta() {
    const { vista } = this;
    this.vista = null;
    try { if (vista && !vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
  }

  spegni() {
    this.spento = true;
    this._ferma();
  }

  _ferma() {
    clearTimeout(this._timer);
    this._timer = null;
    this._butta();
  }
}

module.exports = { ProcessoPronto };
