// Il bordo sinistro a barra chiusa (#4318): la spinta, la carta che esce vicino al bordo, il cartellino della prima volta.
// Il main sa dov'è il puntatore e decide quando la vista serve; il movimento lo fa src/renderer/cartaSinistra.js.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

const Cartellino = require('./cartellino');
const { tastoPremuto } = require('../tastoDelMouse');

// A finestra non massimizzata i primi pixel dentro il bordo li prende il sistema per ridimensionare una finestra
// senza cornice (Electron, FramelessView): lì nessuna vista riceve niente, e la sosta la guarda il main.
const BORDO = 5;
const VICINO = 24;
const SONDA_MS = 50;
// Col puntatore fuori dalla pagina (fila delle schede, fuori dalla finestra) si guarda più di rado.
const SONDA_LONTANO_MS = 150;
// A finestra staccata dal bordo dello schermo la fascia è la presa per ridimensionarla (#1292): chi ci si ferma
// la sta prendendo, e la spinta aspetta di più. Contro il bordo dello schermo resta l'attesa scelta.
const ATTESA_STACCATA_MS = 450;
// La vista piccola: il cartellino pende 22 px sotto la carta, e i margini tengono l'ombra e l'oscillazione.
const CARTA = Object.freeze({ larga: 52, alta: 92, sopra: 12, quota: 0.42 });
const INVITO = Object.freeze({ larga: 110, alta: 100, dopoMs: 900, ignoratoMs: 16_000, tiraPx: 300 });
// La larghezza della colonna, la stessa di `--larga` in src/renderer/barra.css.
const PANNELLO = 56;

// Staccata: subito a sinistra del suo bordo, all'altezza del puntatore, c'è ancora uno schermo dove il puntatore va.
function staccataDalBordo(xBordo, y, schermi) {
  const x = xBordo - 1;
  return (Array.isArray(schermi) ? schermi : []).some((d) => {
    const b = d && d.bounds;
    return !!b && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
  });
}

const carta = {
  // ── il bordo che nessuna vista vede ──────────────────────────────────────
  // Finché il puntatore non è dentro la pagina lontano dal bordo, il main lo guarda da sé: chi ci arriva di
  // corsa, o rientra da fuori della finestra, nella pagina non lascia traccia.

  // Dalla pagina: il puntatore si muove, forse verso il bordo.
  _forseBordo() {
    if (this.timer.sonda) return;
    const ora = Date.now();
    if (ora - this.ultimaSonda < 40) return;
    this.ultimaSonda = ora;
    if (this._dovePuntatore() !== 'lontano') this._guarda();
  },

  // Il puntatore potrebbe essere fuori dalla pagina: la guardia parte, e si ferma da sola quando ci rientra.
  _guarda() {
    if (this.aperta || this.timer.sonda || !this.opzioni.spinta || !this._guardabile()) return;
    this._sonda(0);
  },

  _guardabile() {
    return !!(this.win && !this.win.isDestroyed() && this.win.isVisible() && !this.win.isMinimized());
  },

  _sonda(dopo = SONDA_MS) {
    this._ferma('sonda');
    this.timer.sonda = setTimeout(() => {
      this.timer.sonda = null;
      const { dove, punto, nellaPagina } = this._puntatore();
      if (this.aperta) {
        // Aperta dal bordo: se il puntatore se ne va senza passare dal pannello, si chiude come uscendo.
        if (this.motivo !== 'spinta' || this.dentro) return;
        if (dove === 'lontano') this._programmaUscita();
        else this._sonda();
        return;
      }
      if (!this.opzioni.spinta || !this._guardabile()) { this._segnaBordo(false); return; }
      const quiete = Date.now() < this.quieteFino;
      // Finito un ridimensionamento dal bordo il puntatore è ancora lì: conta solo quando si muove di nuovo.
      if (quiete && punto) this.puntoFermo = punto;
      const fermo = !!this.trascinamento || this.tasti.scheda || this.tasti.shell || quiete;
      if (dove === 'bordo' && !fermo && this._mosso(punto)) {
        if (!this.bordoDal) this.bordoDal = Date.now();
        this._segnaBordo(true);
        if (Date.now() - this.bordoDal >= this._attesaSulBordo(punto)) { this.apri('spinta'); return; }
      } else {
        this._segnaBordo(false);
      }
      // Dentro la pagina, lontano dal bordo, il puntatore lo racconta lei.
      if (dove === 'lontano' && nellaPagina) return;
      this._sonda(dove === 'lontano' ? SONDA_LONTANO_MS : SONDA_MS);
    }, dopo);
  },

  // Solo dove la fascia è del sistema (finestra non massimizzata): lì si ridimensiona.
  _attesaSulBordo(punto) {
    const base = this.opzioni.attesaMs;
    if (!punto || !this._fasciaDelSistema()) return base;
    try {
      const cb = this.win.getContentBounds();
      return staccataDalBordo(cb.x, punto.y, require('electron').screen.getAllDisplays()) ? base + ATTESA_STACCATA_MS : base;
    } catch (_) { return base; }
  },

  _fasciaDelSistema() {
    try { return !this.tabs.contentFullscreen && !this.win.isMaximized() && !this.win.isFullScreen(); } catch (_) { return false; }
  },

  // Dopo un rilascio o una chiusura il bordo conta solo quando il puntatore si muove: chi finisce lì una
  // selezione o il trascinamento di una scheda, o chiude la barra col puntatore sul bordo, non sta spingendo.
  _mosso(p) {
    const f = this.puntoFermo;
    if (!f || !p) return true;
    if (p.x === f.x && p.y === f.y) return false;
    this.puntoFermo = null;
    return true;
  },

  // Chi trascina o seleziona arriva sul bordo con un tasto premuto: non spinge. Il movimento dice se il
  // tasto è ancora giù, anche quando il rilascio è andato a un'altra vista.
  _tasti(chi, input) {
    const t = input && input.type;
    if (t === 'mouseDown') this.tasti[chi] = true;
    else if (t === 'mouseUp') {
      this.tasti[chi] = false;
      this.puntoFermo = this._punto();
      this._guarda();
      this.destro.tastoLasciato();
    } else if (t === 'mouseMove') {
      this.tasti[chi] = Boolean(tastoPremuto(input));
    }
  },

  _inputDellaShell(input) {
    if (!input) return;
    this._tasti('shell', input);
    // Dalla fila delle schede il puntatore scende lungo il bordo senza passare dalla pagina.
    if (input.type === 'mouseMove' || input.type === 'mouseLeave') this._guarda();
    this.destro.inputDellaShell(input);
  },

  _punto() {
    try { return require('electron').screen.getCursorScreenPoint(); } catch (_) { return null; }
  },

  _dovePuntatore() { return this._puntatore().dove; },

  // dove: 'bordo' nella fascia del sistema, 'vicino' sulla pagina a due passi, 'lontano' altrove.
  // nellaPagina: sopra la scheda, sotto la fila delle schede.
  _puntatore() {
    const via = { dove: 'lontano', punto: null, nellaPagina: false };
    if (!this._guardabile()) return via;
    let p = null;
    let cb = null;
    try {
      p = require('electron').screen.getCursorScreenPoint();
      cb = this.win.getContentBounds();
    } catch (_) { return via; }
    const alto = cb.y + Math.max(0, Math.round(this.alto()));
    const dx = p.x - cb.x;
    const inAltezza = p.y >= alto && p.y < cb.y + cb.height;
    const nellaPagina = inAltezza && dx >= BORDO && dx < cb.width;
    if (!inAltezza || dx < 0 || dx >= VICINO) return { dove: 'lontano', punto: p, nellaPagina };
    return { dove: dx < BORDO ? 'bordo' : 'vicino', punto: p, nellaPagina };
  },

  _segnaBordo(v) {
    if (!v) this.bordoDal = 0;
    if (this.bordo === !!v) return;
    this.bordo = !!v;
    if (!v && !this.aperta) this._puntatoreVia();
    this._invia();
    this._seguiCarta();
  },

  // ── la carta ─────────────────────────────────────────────────────────────

  _misureCarta() {
    const [W, H] = this.win.getContentSize();
    const alto = Math.max(0, Math.round(this.alto()));
    const m = this.invito || this.invitoRientra ? INVITO : CARTA;
    return { W, x: 0, y: alto + Math.round((H - alto) * CARTA.quota) - CARTA.sopra, width: m.larga, height: m.alta };
  },

  // A tutto schermo niente resta sopra il film (#871.6): il bordo e la scorciatoia aprono ancora.
  _cartaAmmessa() {
    return !this.aperta && this.opzioni.striscia && !this.tabs.contentFullscreen && !!this._attiva();
  },

  // La vista chiusa c'è solo mentre serve: il resto del tempo la pagina non ha niente sopra.
  _seguiCarta() {
    if (this.aperta || this.timer.stringi || !this.vista || !this.win || this.win.isDestroyed()) return;
    const serve = this._cartaAmmessa() && (this.cartaVicina || this.bordo || this.invito || this._nav().risposta || this.cartaFuori);
    if (!serve) { this.cartaFuori = false; this.vista.setVisible(false); return; }
    const { x, y, width, height } = this._misureCarta();
    this.vista.setBounds({ x, y, width, height });
    this._inCima();
    this.vista.setVisible(true);
    const sotto = this.tabs.vistaSottoIlVuoto();
    if (sotto) this.vuoto.segui(sotto.webContents);
  },

  _mandaPuntatore(dati) {
    if (!this.pronta || !this.vista || this.vista.webContents.isDestroyed()) return;
    try { this.vista.webContents.send('barra:puntatore', dati); } catch (_) {}
  },

  // Il puntatore sulla pagina, nelle coordinate della vista piccola.
  _puntatoreSullaPagina(input) {
    this._ferma('via');
    if (!this._cartaAmmessa()) return;
    const m = this._misureCarta();
    const alto = Math.max(0, Math.round(this.alto()));
    const vicina = input.x <= m.W * this.opzioni.da / 100;
    if (vicina || this.cartaVicina || (this.invito && input.x <= INVITO.tiraPx)) {
      const premuto = this.tasti.scheda || !!this.trascinamento;
      this._mandaPuntatore({ x: Math.round(input.x), y: Math.round(alto + input.y - m.y), largo: m.W, premuto });
    }
    if (vicina === this.cartaVicina) return;
    this.cartaVicina = vicina;
    this._seguiCarta();
  },

  // Uscito dalla pagina: o è sulla carta, che lo sente da sé, o nella fascia del sistema, o se n'è andato.
  _puntatoreUscito() {
    if (!this.cartaVicina && !this.invito) return;
    this._ferma('via');
    this.timer.via = setTimeout(() => { this.timer.via = null; if (!this.bordo) this._puntatoreVia(); }, 150);
  },

  _puntatoreVia() {
    this.cartaVicina = false;
    this._mandaPuntatore(null);
    this._seguiCarta();
  },

  // ── il cartellino, la prima volta che si apre un sito ────────────────────

  _invitabile() {
    const t = this._attiva();
    return !!t && /^https?:\/\//i.test(t.url || '') && !t.loading && this._cartaAmmessa() && this.opzioni.cartellino && !this._tiene()
      && !this._incognito() && this._guardabile() && this.tabs.paginaScoperta(t);
  },

  _forseInvito() {
    const t = this._attiva();
    const dove = t ? `${t.id}|${t.url}` : '';
    if (this.invito || this.timer.invito) {
      if (this.invitoSu !== dove || !this._invitabile()) this._fineInvito();
      else return;
    }
    if (!this._invitabile()) return;
    const visto = Cartellino.giaVisto();
    if (visto === null) { Cartellino.pronto().then(() => { if (!Cartellino.giaVisto()) this._forseInvito(); }); return; }
    if (visto) return;
    this.invitoSu = dove;
    this.timer.invito = setTimeout(() => {
      this.timer.invito = null;
      if (!this._invitabile() || Cartellino.giaVisto()) return;
      this.invito = true;
      this._seguiCarta();
      this._invia();
      // Visto è solo chi è rimasto fuori fino in fondo: un'uscita interrotta (un altro sito, un'altra scheda) riprova.
      this.timer.ignorato = setTimeout(() => { this.timer.ignorato = null; Cartellino.segnaVisto(); this._fineInvito(); }, INVITO.ignoratoMs);
    }, INVITO.dopoMs);
  },

  _fineInvito() {
    for (const k of ['invito', 'ignorato']) this._ferma(k);
    this.invitoSu = '';
    if (!this.invito) return;
    // La vista resta grande finché il cartellino non è rientrato: lo dice chi lo muove (cartaFuori).
    this.cartaFuori = !this.aperta;
    this.invitoRientra = !this.aperta;
    this.invito = false;
    this._invia();
  },

  // Da cartaSinistra.js: qualcosa è fuori dal bordo, o è rientrato tutto.
  _cartaDetta(fuori) {
    this.cartaFuori = fuori === true;
    if (!this.cartaFuori) this.invitoRientra = false;
    this._seguiCarta();
  },
};

module.exports = { carta, staccataDalBordo, ATTESA_STACCATA_MS, PANNELLO, Cartellino };
