// I trascinamenti fra la barra laterale, l'elenco del «+» e la fila del tasto destro (#1434, #4318), e le scelte sulla
// disposizione che si possono annullare.

const Layout = require('../services/layoutIcone');
const Registro = require('../services/registroCambi');
const { PANNELLO } = require('./carta');

// Dopo un trascinamento dal menu la barra resta un attimo, per vedere dove è finita l'icona.
const DOPO_POSA_MS = 900;
const FASI_FUORI = new Set(['muovi', 'rilascia', 'annulla']);
const ANNULLI = 30;

const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));
const numero = (v, min = -10000, max = 10000) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
const D = () => globalThis.SN_DISPOSIZIONE_ICONE;

module.exports = {
  // Dalla fila del tasto destro di una scheda verso la barra (#1434). La scheda ha il puntatore per tutto il
  // trascinamento, quindi le coordinate arrivano da lei (px della pagina). `zoom`: dallo strato del menu sopra la
  // scheda (#1054) i px sono già della vista, non della pagina.
  dallaScheda(msg, tabId, { zoom: zoomDato = null } = {}) {
    const fase = testo(msg.fase);
    const attiva = this._attiva();
    if (!attiva || attiva.id !== tabId) return { ok: false };
    let zoom = 1;
    try { zoom = zoomDato || attiva.view.webContents.getZoomFactor() || 1; } catch (_) { zoom = 1; }
    const yLocale = (y) => {
      const tb = attiva.view.getBounds();
      const vb = this.vista ? this.vista.getBounds() : { y: tb.y };
      return Math.round(tb.y + Number(y || 0) * zoom - vb.y);
    };
    if (fase === 'inizio') {
      const id = testo(msg.id);
      // Solo le icone della barra: un'azione dell'elemento (grassetto, salva immagine) qui non avrebbe su cosa agire.
      if (!D() || !D().noto(id)) return { ok: false };
      this._ferma('fine');
      const piena = Math.ceil((PANNELLO + 8) / zoom);
      const sinistra = msg.menuSinistra == null ? NaN : Number(msg.menuSinistra);
      // Il menu sta dove si aprirebbe la barra: aperta subito coprirebbe i posti in cui si riordina. Si apre quando il
      // puntatore va al bordo, a sinistra del menu, e si richiude se ci torna sopra.
      const rimandata = !this.aperta && Number.isFinite(sinistra) && sinistra < piena;
      this.trascinamento = { id, tabId, rimandata };
      if (!rimandata && !this.aperta) this.apri('trascina');
      else this._invia();
      const stretta = Math.max(Math.ceil(12 / zoom), Math.floor(sinistra) - 4);
      return { ok: true, larghezza: rimandata ? Math.min(piena, stretta) : piena };
    }
    if (!this.trascinamento || this.trascinamento.tabId !== tabId) return { ok: false };
    if (fase === 'sopra') {
      if (this.trascinamento.rimandata) {
        if (msg.y != null && !this.aperta) this.apri('trascina');
        else if (msg.y == null && this.aperta && this.motivo === 'trascina') this.chiudi();
      }
      this.mira = msg.y == null ? null : { y: yLocale(msg.y) };
      this._invia();
      return { ok: true };
    }
    if (fase === 'posa') {
      const id = this.trascinamento.id;
      const dove = this._posto(yLocale(msg.y), id);
      this.mira = null;
      this.trascinamento.posata = true;
      this._esito('azione');
      // Il gesto è cominciato nel menu del tasto destro: il cambio viene da lì.
      Promise.resolve().then(() => Registro.con({ via: 'interfaccia', dove: 'tasto-destro' },
        () => Layout.posa({ id, ...dove }, { incognito: this._incognito(), origine: 'icona_menu' }))).catch(() => {});
      return { ok: true };
    }
    if (fase === 'fine') {
      this._fineTrascinamento();
      return { ok: true };
    }
    return { ok: false };
  },

  _fineTrascinamento() {
    this._ferma('trascina');
    if (!this.trascinamento) return;
    const posata = !!this.trascinamento.posata;
    this.trascinamento = null;
    this.mira = null;
    this._invia();
    if (this.motivo === 'trascina' && !this.dentro) {
      this._ferma('fine');
      this.timer.fine = setTimeout(() => { this.timer.fine = null; if (!this.dentro) this.chiudi(); }, posata ? DOPO_POSA_MS : 0);
    }
  },

  // Le misure sono quelle che la barra ha mandato (px della vista).
  _posto(y, escluso) {
    const { target, beforeId } = globalThis.SN_POSTO_IN_BARRA.posto(this.misure, y, escluso);
    return { target, beforeId };
  },

  _leggiMisure(voci) {
    this.misure = (Array.isArray(voci) ? voci : []).slice(0, 200)
      .map((m) => ({
        id: testo(m && m.id), alto: numero(m && m.alto), basso: numero(m && m.basso), zona: m && m.zona === 'basso' ? 'basso' : 'bar',
        ...(m && m.vuoto === true ? { vuoto: true, nascoste: (Array.isArray(m.nascoste) ? m.nascoste : []).slice(0, 200).map(testo) } : {}),
      }))
      .filter((m) => m.id || m.vuoto);
  },

  // Dalla barra: un'icona trascinata fuori dal pannello, sopra la pagina. La barra ha il puntatore per tutto il gesto,
  // e la scheda davanti ne riceve le coordinate per il suo menu aperto, che la posa nella fila.
  _fuori(dati) {
    const fase = testo(dati && dati.fase);
    const id = testo(dati && dati.id);
    const attiva = this._attiva();
    if (!FASI_FUORI.has(fase) || !D() || !D().noto(id) || !attiva || !this.vista) return;
    let zoom = 1;
    try { zoom = attiva.view.webContents.getZoomFactor() || 1; } catch (_) { zoom = 1; }
    const vb = this.vista.getBounds();
    const tb = attiva.view.getBounds();
    const x = (vb.x + numero(dati.x) - tb.x) / zoom;
    const y = (vb.y + numero(dati.y) - tb.y) / zoom;
    const tipo = globalThis.SN_MSG?.MSG?.BARRA_FUORI || 'barra_fuori';
    // Col menu nello strato (#1054) la posa è una voce dello strato: vale per il gesto fatto qui.
    try { this.tabs.strato?.gestoDallaBarra?.(); } catch (_) {}
    try { attiva.view.webContents.mainFrame.send('filo:broadcast', { type: tipo, fase, id, x, y, frase: this._fraseDiComputer(id) }); } catch (_) {}
  },

  _zoneDiAdesso() {
    return this.layout ? Object.fromEntries(D().ZONE.map((z) => [z, [...this.layout[z]]])) : null;
  },
  // Quello che si cambia con l'elenco aperto si annulla con Ctrl/Cmd+Z.
  _ricorda() {
    const z = this._zoneDiAdesso();
    if (!z) return;
    this.annulli.push(z);
    if (this.annulli.length > ANNULLI) this.annulli.shift();
  },
  _annulla() {
    const z = this.annulli.pop();
    if (!z) return;
    Promise.resolve().then(() => Registro.con({ via: 'interfaccia', dove: 'barra' },
      () => Layout.riscrivi((l) => D().conBarra(l, z), { incognito: this._incognito() }))).catch(() => {});
  },

  // Un gesto della persona nella barra: diventa un cambio del filo «dalla barra laterale» (#867.1).
  // `opzioni`: `via` e `origine` per i contatori (#1471).
  _posa(drop, opzioni = {}) {
    this._ricorda();
    const scrivi = () => Registro.con({ via: 'interfaccia', dove: 'barra' }, () => Layout.posa(drop, { incognito: this._incognito(), ...opzioni }));
    Promise.resolve().then(scrivi).catch(() => {});
  },

  // «Disposizione di partenza», o «Rimetti la mia» con `mia`.
  _ripristina(mia) {
    this._ricorda();
    Promise.resolve().then(() => Registro.con({ via: 'interfaccia', dove: 'barra' },
      () => Layout.ripristina({ incognito: this._incognito(), mia }))).catch(() => {});
  },
};
