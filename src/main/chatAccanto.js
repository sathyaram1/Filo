// La chat della home accanto alla pagina (#2259): Spiegazione e Aiuto sono questa chat, una per finestra, che stringe la
// scheda invece di coprirla. Non è un'altra chat: è la pagina della home, con i suoi strumenti, conferme e filo.
// Regole: patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md

'use strict';

const INDIRIZZO = 'filo://newtab/?accanto=1';
const LARGHEZZA = 440;
// Sotto questa larghezza della finestra la pagina resterebbe una striscia: il pannello prende al massimo metà.
const QUOTA_MASSIMA = 0.5;
const SPIEGA = 'Spiegami questo testo.';
const TITOLO_MAX = 120;

const testo = (v, max) => (typeof v === 'string' ? v : '').slice(0, max);
const msg = () => (globalThis.SN_MSG && globalThis.SN_MSG.MSG) || {};
const TRATTENUTI_MAX = 500;
// Dopo il caricamento della pagina, che ha la precedenza.
const PREPARA_MS = 1500;
const NOMI_TASTO = { Enter: 'Return', ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' };

// Un tasto visto da before-input-event come lo rimanda sendInputEvent: una lettera porta anche il suo carattere.
function eventiDi(t) {
  const key = String(t.key || '');
  const keyCode = NOMI_TASTO[key] || key;
  const modifiers = [t.shift && 'shift', t.control && 'control', t.alt && 'alt', t.meta && 'meta'].filter(Boolean);
  if (t.type === 'keyUp') return [{ type: 'keyUp', keyCode, modifiers }];
  const out = [{ type: 'keyDown', keyCode, modifiers }];
  if (key.length === 1 && !t.control && !t.meta) out.push({ type: 'char', keyCode: key, modifiers });
  return out;
}

// Ridà i tasti a una pagina, in ordine. sendInputEvent non sa scrivere ciò che non è ASCII («è», «д») né AltGr: quelli
// entrano come testo, e chi viene dopo li aspetta. `prima`: la promessa dell'invio precedente alla stessa pagina.
async function batti(wc, tasti, { prima = null, manda = (ev) => wc.sendInputEvent(ev) } = {}) {
  if (prima) await prima;
  for (const t of tasti) {
    const k = [...String(t.key || '')];
    const altGr = t.control && t.alt;
    try {
      if (k.length === 1 && !t.meta && (altGr || (!t.control && k[0] > '~'))) { if (t.type !== 'keyUp') await wc.insertText(k[0]); }
      else for (const ev of eventiDi(t)) manda(ev);
    } catch (_) {}
  }
}

class ChatAccanto {
  constructor(win, tm) {
    this.win = win;
    this.tm = tm;
    this.vista = null;
    this.pronta = false;
    this.aperta = false;
    this.quieta = false;
    this.inAttesa = [];
    // 'colonna' accanto alla pagina o 'barra' sopra, e la scheda di cui la casella tiene il testo quando è una barra.
    this.modo = '';
    this.scheda = null;
    // L'interruttore dell'Aiuto (#841) saputo subito: col tasto i caratteri battuti dopo devono già trovare la chat.
    this.acceso = null;
    let smetti = () => {};
    try {
      const I = require('./services/interruttoreAiuto');
      I.accesoPer(win).then((si) => { if (this.acceso === null) this.acceso = si; }, () => {});
      smetti = require('./shim/storage').onChanged((c) => {
        if (!c || !c.settings) return;
        this.acceso = win && win._filoIncognito ? null : I.acceso(c.settings.newValue);
        // Spento l'Aiuto, la chat aperta come Aiuto se ne va come se ne andava il pannello (#841.r1).
        if (this.acceso === false && this.aperta) this.chiudi();
      });
    } catch (_) {}
    if (win && typeof win.once === 'function') win.once('closed', () => { smetti(); this._butta(); });
  }

  // Il tasto, la barra dei menu, il menu della scheda: con l'Aiuto spento lo dice la cornice, e la chat non si apre.
  comanda(op = 'apri') {
    const I = require('./services/interruttoreAiuto');
    const fai = () => (op === 'alterna' ? this.alterna() : this.apri());
    if (this.acceso === true) {
      fai();
      I.accesoPer(this.win).then((si) => { this.acceso = si; if (!si) this.chiudi(); }, () => {});
      return;
    }
    I.seAcceso(this.win, () => { this.acceso = true; fai(); });
  }

  // La scheda davanti è la home: lì la chat c'è già, il pannello si fa da parte senza chiudersi.
  _sullaHome() {
    const t = this.tm && this.tm.tabs ? this.tm.tabs.find((x) => x.id === this.tm.activeId) : null;
    let u = t ? String(t.url || '') : '';
    try { if (t && t.view && !t.view.webContents.isDestroyed()) u = t.view.webContents.getURL() || u; } catch (_) {}
    return u.startsWith('filo://newtab');
  }

  // Un sito a schermo intero (un video) prende tutto: la chat torna quando ne esce.
  visibile() { return this.aperta && !this._sullaHome() && !this.tm.pageFullscreen; }

  // Quanto toglie alla pagina, su una finestra larga `w`.
  spazio(w) {
    if (!this.visibile()) return 0;
    return Math.max(0, Math.min(LARGHEZZA, Math.floor((Number(w) || 0) * QUOTA_MASSIMA)));
  }

  possiede(wc) { return !!wc && !!this.vista && this.vista.webContents === wc; }

  webContents() { return this.vista && !this.vista.webContents.isDestroyed() ? this.vista.webContents : null; }

  // ── La barra (#4303): la sola casella, in una striscia trasparente sopra la pagina. Chi la apre: scriviOvunque.js ──

  // Saputo adesso o niente: in incognito si legge la memoria della finestra, e vale dal tasto dopo.
  aiutoAcceso() {
    if (this.acceso === null) require('./services/interruttoreAiuto').accesoPer(this.win).then((si) => { this.acceso = si; }, () => {});
    return this.acceso === true;
  }

  barraVisibile() { return this.modo === 'barra' && !!this.vista && this.vista.getVisible(); }

  barra(dati) {
    const wc = this.pronta ? this.webContents() : null;
    if (wc) { try { wc.send('filo:broadcast', { type: msg().CHAT_ACCANTO_BARRA, ...dati }); } catch (_) {} }
    else if (dati.op === 'aperta') this.inAttesa.push({ barra: dati });
  }

  // Carica la chat prima che serva: la prima lettera trova la casella già pronta.
  prepara() {
    if (this.vista || this._prepara || process.env.FILO_RISERVA_NUOVA_SCHEDA === '0') return;
    // Chi intanto è passato alla home o a un'altra scheda senza barra non la paga.
    this._prepara = setTimeout(() => { this._prepara = null; if (this.tm.scriviOvunque.possibile() && this.aiutoAcceso()) this._vista(); }, PREPARA_MS);
    this._prepara.unref?.();
  }

  // La pagina e il colore della vista cambiano insieme: a colonna è una pagina, da barra lascia vedere quella sotto.
  _misura(modo) {
    const scheda = modo === 'barra' ? this.tm.activeId : null;
    if (this.modo !== modo) {
      this.modo = modo;
      this.vista._filoTrasparente = modo === 'barra';
      require('./sfondoDelTema').applica(this.vista);
      this.barra({ op: 'modo', barra: modo === 'barra' });
    }
    if (scheda !== this.scheda) { this.scheda = scheda; if (scheda) this.barra({ op: 'scheda', id: scheda }); }
  }

  _posaBarra() {
    const b = this.vista && !this.visibile() && this.tm.scriviOvunque ? this.tm.scriviOvunque.posto() : null;
    if (this.vista && !this.visibile() && !this.tm._attivaNascosta) this._misura('barra');
    if (!b || !this.pronta) return false;
    const { sopra, ...dove } = b;
    this.vista.setBounds(dove);
    // Subito sopra la pagina: avvisi, menu e riquadri di Filo restano davanti.
    const cv = this.win.contentView;
    const figli = (cv.children || []).filter((v) => v !== this.vista);
    const posto = figli.indexOf(sopra) + 1;
    if ((cv.children || []).indexOf(this.vista) !== posto) cv.addChildView(this.vista, posto);
    this.vista.setVisible(true);
    return true;
  }

  posa() {
    if (!this.win || this.win.isDestroyed()) return;
    const vista = this.vista;
    if (vista && vista.webContents.isDestroyed()) return;
    if (this._posaBarra()) return;
    // Un menu della barra che scende sulla pagina nasconde anche la chat, che gli starebbe sopra; il posto resta suo.
    if (!this.visibile() || this.tm._attivaNascosta) {
      if (vista) { vista.setVisible(false); vista.setBounds({ x: 0, y: 0, width: 0, height: 0 }); }
      else if (this.tm.scriviOvunque && this.tm.scriviOvunque.possibile()) this.prepara();
      return;
    }
    if (!vista) return;
    this._misura('colonna');
    const [w] = this.win.getContentSize();
    const pagina = this.tm._areaPagina();
    const x = pagina.x + pagina.width;
    vista.setBounds({ x, y: pagina.y, width: Math.max(0, w - x), height: pagina.height });
    const cv = this.win.contentView;
    if (!(cv.children || []).includes(vista)) cv.addChildView(vista);
    vista.setVisible(true);
  }

  // { riferimento: { titolo, testo }, spiega, invia }: la selezione entra come riferimento, testo di altri; `spiega` la
  // manda, `invia` manda una domanda che l'utente ha scritto altrove (la casella del lettore video), intera come dalla
  // chat: la decide il main. `domanda`, col gettone `scheda`: scritta dall'utente nella casella del lettore PDF (#3490),
  // parte da sola.
  apri({ riferimento = null, spiega = false, invia = '', domanda = '', scheda = null, fuoco = true } = {}) {
    const vista = this._vista();
    if (!vista) return { ok: false };
    const prima = this.aperta;
    this.aperta = true;
    if (this.tm.scriviOvunque) this.tm.scriviOvunque.allaColonna();
    this.tm.layout();
    const r = riferimento && typeof riferimento === 'object' && testo(riferimento.testo, 1).trim()
      ? { titolo: testo(riferimento.titolo, TITOLO_MAX) || 'Selezione', testo: testo(riferimento.testo, 90000), carta: testo(riferimento.carta, 200) } : null;
    if (domanda) this._manda({ riferimento: r, domanda, scheda });
    else if (r || spiega) this._manda({ riferimento: r, invia: testo(invia) ||(r && spiega ? SPIEGA : '') });
    if (fuoco) this._fuoco();
    return { ok: true, aperta: true, gia: prima };
  }

  // Com'era prima di un aggiornamento fatto da solo (#4296): a vista, con la tastiera dov'è.
  riapri() {
    if (!this._vista()) return;
    this.aperta = true;
    this.quieta = true;
    this.tm.layout();
  }

  chiudi() {
    if (!this.aperta) return { ok: true, aperta: false, gia: true };
    const vista = this.vista;
    let aveva = false;
    try { aveva = !!vista && require('electron').webContents.getFocusedWebContents() === vista.webContents; } catch (_) {}
    this.aperta = false;
    this.tm.layout();
    if (aveva) { try { this.tm._tastieraAllaSchedaAttiva(); } catch (_) {} }
    return { ok: true, aperta: false };
  }

  // Aperta ma con la tastiera altrove (la pagina), il tasto la riporta alla chat invece di chiuderla.
  alterna() {
    if (!this.aperta || !this.visibile()) return this.apri();
    let qui = false;
    try { qui = require('electron').webContents.getFocusedWebContents() === this.webContents(); } catch (_) {}
    if (!qui) { this._fuoco(); return { ok: true, aperta: true, gia: true }; }
    return this.chiudi();
  }

  _fuoco() {
    this.quieta = false;
    const wc = this.webContents();
    if (!wc || !this.win || this.win.isDestroyed()) return;
    try { wc.focus(); } catch (_) {}
    if (this.pronta) { try { wc.send('filo:broadcast', { type: msg().CHAT_ACCANTO_FUOCO }); } catch (_) {} }
  }

  _manda(dati) {
    if (!this.pronta) { this.inAttesa.push(dati); return; }
    if (dati.barra) { this.barra(dati.barra); return; }
    const wc = this.webContents();
    if (!wc) return;
    try { wc.send('filo:broadcast', { type: msg().CHAT_ACCANTO_PREPARA, ...dati }); } catch (_) {}
  }

  _vista() {
    if (this.vista && !this.vista.webContents.isDestroyed()) return this.vista;
    if (!this.win || this.win.isDestroyed() || !this.tm || typeof this.tm._makeView !== 'function') return null;
    const vista = this.tm._makeView(INDIRIZZO, this.tm._partitionFor(INDIRIZZO));
    vista.setVisible(false);
    this.vista = vista;
    this.pronta = false;
    const wc = vista.webContents;
    // Un collegamento della chat apre una scheda: il pannello resta la chat.
    const apri = (url) => { if (/^(https?|filo):/i.test(String(url || ''))) { try { this.tm.openTab(String(url), { daGesto: true }); } catch (_) {} } };
    wc.setWindowOpenHandler(({ url }) => { apri(url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (String(url || '') === INDIRIZZO) return; e.preventDefault(); apri(url); });
    try { require('./shortcuts').collegaScorciatoie(wc, this.win); } catch (_) {}
    // I tasti battuti mentre la chat nasce sono suoi (come per l'Aiuto, #1509.10): trattenuti qui, arrivano alla casella.
    const trattenuti = [];
    wc.on('before-input-event', (e, input) => {
      if (this.pronta || !input || (input.type !== 'keyDown' && input.type !== 'keyUp') || trattenuti.length >= TRATTENUTI_MAX) return;
      e.preventDefault();
      trattenuti.push(input);
    });
    wc.once('did-finish-load', () => {
      this.pronta = true;
      this.barra({ op: 'modo', barra: this.modo === 'barra' });
      if (this.scheda) this.barra({ op: 'scheda', id: this.scheda });
      for (const d of this.inAttesa.splice(0)) this._manda(d);
      this.posa();
      if ((this.visibile() && !this.quieta) || this.barraVisibile()) this._fuoco();
      batti(wc, trattenuti.splice(0));
    });
    wc.on('render-process-gone', () => { const era = this.aperta; this.tm.scriviOvunque?.barre.clear(); this._butta(); if (era) this.apri(); });
    // Chi clicca nella chat ci resta: la domanda che manda adesso non ridà la tastiera alla pagina.
    wc.on('input-event', (_e, i) => {
      const S = this.tm.scriviOvunque;
      if (i.type !== 'mouseDown' || !S) return;
      S.daFuori = false;
      S.dice({ op: 'tastiera' });
    });
    wc.loadURL(INDIRIZZO);
    return vista;
  }

  _butta() {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    this.inAttesa = [];
    this.modo = '';
    this.scheda = null;
    clearTimeout(this._prepara);
    if (!vista) return;
    try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (!vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
  }
}

// Dove si apre la chat al posto del vecchio Aiuto: ovunque tranne la home (è già lei), l'Editor, i documenti (#3494) e la
// pagina di un archivio o di un file (#3496), dove l'Aiuto è la chat di ciò che è aperto.
function alPostoDellAiuto(url) {
  return !/^filo:\/\/(newtab|editor|documento|contenuto)/.test(String(url || ''));
}

module.exports = { ChatAccanto, alPostoDellAiuto, eventiDi, batti, INDIRIZZO, SPIEGA, LARGHEZZA };
