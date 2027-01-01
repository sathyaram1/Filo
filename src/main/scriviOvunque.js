// Scrivere fuori da una casella apre la barra di Filo in basso (#4303): di chi è la prima lettera, dove vanno le altre e
// quando la barra si chiude. Una per finestra. La barra è la casella della chat accanto (chatAccanto.js), in una striscia.
// Regole: patterns/la-barra-dei-tasti-chiede-alla-pagina.md. Prove: tests/scrivi-ovunque.spec.mjs.

'use strict';

const { MODIFICATORI, carattere, alPremere } = require('./scriviNellaFila');
const { staRegistrandoTasti } = require('./shortcuts');
const { alPostoDellAiuto, batti } = require('./chatAccanto');
const { riquadroArrivato } = require('./services/riquadroArrivato');
const { RE_CON_PRELOAD } = require('../preload/vie-dei-riquadri.js');
const O = require('../shared/scriviOvunque.js');

// Una pagina che non risponde (bloccata, senza gli script di Filo) riha i suoi tasti dopo questo tempo.
const VERDETTO_MS = 300;
// Il fuoco che passa alla chat già aperta: i tasti arrivati alla pagina intanto sono ancora suoi.
const PASSAGGIO_MS = 400;
// Chiusa tre volte dopo una o due lettere, la barra lì dà solo fastidio: propone di spegnersi.
const CHIUSE_PER_PROPORRE = 3;
const LETTERA = /[\p{L}\p{N}]/u;
const PREFERENZE = 'filo://preferences/preferences.html#sec-scrivi-ovunque';

const vivo = (wc) => { try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; } };
const chiaveFrame = (f) => (f ? `${f.processId}:${f.routingId}` : '');
const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));

// Il posto della casella della home su una pagina larga `w` e alta `h`, le stesse misure di dashboard.css (.dash): la prova
// «nello stesso posto della home» le confronta.
function postoDellaCasella(w, h) {
  const [gap, lato, colonna, sotto] = w > 980 ? [24, 40, 260, 28] : w > 720 ? [16, 20, 200, 20] : [12, 12, 170, 16];
  const dentro = w - lato - 14 - 2 * gap;
  const centro = Math.max(Math.min(240, (w - lato - 14) / 2), dentro - 2 * colonna);
  const larga = Math.min(720, centro);
  return { x: lato + (dentro - centro) / 2 + gap + (centro - larga) / 2, larga, sotto, h };
}

class ScriviOvunque {
  constructor(win, tm) {
    this.win = win;
    this.tm = tm;
    this.o = O.opzioni(null);
    this.testoGrande = 1;
    // Le barre aperte, una per scheda: { tastiera, vuota, frame }. `tastiera`: le lettere sono sue.
    this.barre = new Map();
    this.attesa = null;
    this.scritti = null;
    this.altezza = 0;
    this.passaggio = 0;
    // La domanda in corso nella chat già aperta è nata da una lettera battuta sulla pagina: dopo Invio si torna lì.
    this.daFuori = false;
    this.chiuse = new Map();
    this.proposte = new Set();
  }

  get chat() { return this.tm.chatAccanto; }

  impostazioni(s) {
    this.o = O.opzioni(s && s.scriviOvunque);
    this.testoGrande = Number(s && s.textScale) || 1;
    for (const [id] of this.barre) {
      const t = this.tm.tabs.find((x) => x.id === id);
      if (!t || !this._ammessa(t.url)) this.chiudi(id);
    }
  }

  _davanti() { return this.tm.tabs.find((t) => t.id === this.tm.activeId && t.view && vivo(t.view.webContents)) || null; }
  _barra() { return this.barre.get(this.tm.activeId) || null; }

  _ammessa(url) {
    return this.o.acceso && /^(?:https?|filo|file):/i.test(String(url || '')) && alPostoDellAiuto(url) && !O.vociPer(url, this.o.siti).length;
  }

  possibile() { const t = this._davanti(); return !!t && this._ammessa(t.url); }

  // Dove sta la barra adesso, nei px della finestra; null se qui non si vede.
  posto() {
    const t = this._davanti();
    const tm = this.tm;
    if (!t || !this._barra() || !this._ammessa(t.url) || tm.pageFullscreen || tm._attivaNascosta || tm.avvisoSito.coperta() === t) return null;
    const a = tm._areaPagina();
    const wc = this.chat.webContents();
    const z = this.testoGrande * (wc ? wc.getZoomFactor() : 1);
    const p = postoDellaCasella(a.width / z, a.height / z);
    const alta = Math.min(a.height - (p.sotto - 6) * z, this.altezza || 90 * z);
    // Sei px attorno per l'ombra e il bordo acceso.
    return {
      x: Math.round(a.x + (p.x - 6) * z), y: Math.round(a.y + a.height - (p.sotto - 6) * z - alta),
      width: Math.round((p.larga + 12) * z), height: Math.round(alta), sopra: t.view,
    };
  }

  // ── I tasti di una scheda ────────────────────────────────────────────────

  // Dopo tutti gli altri che si prendono un tasto: qui arriva solo ciò che sarebbe della pagina.
  segui(tab, wc) {
    tab._siScrive = new Set();
    try {
      wc.ipc.on('filo:si-scrive', (e, d) => this._siScrive(tab, e.senderFrame, d || {}));
      wc.ipc.on('filo:prima-lettera', (e, d) => { if (this.attesa && this.attesa.wc === wc && !this.attesa.libera) this._verdetto(d || {}, e.senderFrame); });
      wc.ipc.on('filo:segreto-in-vista', (e, si) => this._segretoAltrove(wc, e.senderFrame, si === true));
    } catch (_) {}
    wc.on('did-frame-navigate', (_e, _url, _c, _t, principale, processId, routingId) => {
      if (principale) tab._siScrive.clear(); else tab._siScrive.delete(`${processId}:${routingId}`);
      if (principale && tab.id === this.tm.activeId) this.chat.posa();
    });
    wc.once('destroyed', () => {
      if (this.tm.tabs.some((t) => t.id === tab.id && t.view && vivo(t.view.webContents))) return;
      this.barre.delete(tab.id);
      this.chat.barra({ op: 'scordata', id: tab.id });
    });
    alPremere(wc, () => {
      if (tab.id !== this.tm.activeId) return;
      const sua = this._sua(tab);
      this.passaggio = 0;
      const b = this._barra();
      if (b) b.tastiera = false;
      if (b && b.vuota) this.chiudi(tab.id, { fuoco: false });
      // Un clic o un dito arrivato dopo che la chat si era ripresa il fuoco: ciò che si batte adesso è della pagina.
      if (sua && vivo(wc) && !wc.isFocused()) wc.focus();
    });
    // Una pagina che si riprende il fuoco mentre si scrive leggerebbe il resto della domanda.
    wc.on('focus', () => {
      if (!this._sua(tab)) return;
      setTimeout(() => { if (this._sua(tab)) this.chat._fuoco(); }, 20);
    });
    wc.on('before-input-event', (event, input) => this._tasto(event, input, tab, wc));
  }

  // Chi tiene la tastiera quando questa scheda torna davanti: la sua barra, se ci si stava scrivendo.
  tastieraPer(tab) {
    const b = tab.id === this.tm.activeId ? this._barra() : null;
    return b && b.tastiera && this.chat.barraVisibile() ? this.chat.webContents() : null;
  }

  _sua(tab) {
    if (tab.id !== this.tm.activeId) return false;
    return Date.now() < this.passaggio || !!this.tastieraPer(tab);
  }

  _tasto(event, input, tab, wc) {
    if (input.type !== 'keyDown' || event.defaultPrevented || this._rimetto || tab.id !== this.tm.activeId || MODIFICATORI.has(input.key)) return;
    if (staRegistrandoTasti(wc)) return;
    if (this._sua(tab)) { event.preventDefault(); this._scrivi([input]); return; }
    if (this.attesa) { event.preventDefault(); this.attesa.trattenuti.push(input); return; }
    if (input.isAutoRepeat || input.isComposing || !LETTERA.test(carattere(input)) || tab._siScrive.size || !this._pronta(tab, wc)) return;
    const ora = Date.now();
    // La pagina usa i tasti: quelli battuti di seguito sono ancora suoi.
    if (ora < (tab._tastiSuoi || 0)) { tab._tastiSuoi = ora + this.o.pausaMs; return; }
    this.attesa = { tab, wc, primo: input, trattenuti: [], timer: setTimeout(() => this._verdetto({ esito: 'muta' }), VERDETTO_MS) };
  }

  _pronta(tab, wc) {
    const tm = this.tm;
    if (!this._ammessa(wc.getURL()) || this.win.isDestroyed() || !this.win.isFocused()) return false;
    if (tm.pageFullscreen || tm.avvisoSito.coperta() === tab || (tm.scrivi && tm.scrivi.scrive())) return false;
    if ((tm.barraIndirizzo && tm.barraIndirizzo.aperta) || (tm.strato && tm.strato.aperto)) return false;
    if (require('./lettereDiFilo').spentoSu(wc)) return false;
    return this.chat.aiutoAcceso();
  }

  _verdetto(d, frame = null) {
    const a = this.attesa;
    if (!a) return;
    if (d.esito === 'libera' && !a.libera) {
      a.libera = () => this._verdetto(d, frame);
      if (this._chiediAgliAltri(a, frame)) return;
    }
    this.attesa = null;
    clearTimeout(a.timer);
    if (d.esito === 'libera' && a.tab.id === this.tm.activeId) {
      this._apri(a.tab, [a.primo, ...a.trattenuti], { frame, solo: d.solo === true, selezione: typeof d.selezione === 'string' ? d.selezione : '' });
      return;
    }
    if (d.esito !== 'campo') a.tab._tastiSuoi = Date.now() + this.o.pausaMs;
    if (!vivo(a.wc)) return;
    // `before-input-event` arriva dentro sendInputEvent: così i tasti rimessi non ripassano di qui.
    batti(a.wc, a.trattenuti, { manda: (ev) => { this._rimetto = true; try { a.wc.sendInputEvent(ev); } finally { this._rimetto = false; } } });
  }

  // Una password in un riquadro di un altro sito si vede come le altre, e chi ha ricevuto la lettera non lo sa.
  _chiediAgliAltri(a, frame) {
    a.chiesti = new Set();
    try {
      for (const f of a.wc.mainFrame.framesInSubtree) {
        if (chiaveFrame(f) === chiaveFrame(frame) || !riquadroArrivato(f) || (f !== a.wc.mainFrame && !RE_CON_PRELOAD.test(f.url))) continue;
        f.send('filo:segreto-in-vista');
        a.chiesti.add(chiaveFrame(f));
      }
    } catch (_) {}
    return a.chiesti.size > 0;
  }

  _segretoAltrove(wc, frame, si) {
    const a = this.attesa;
    if (!a || a.wc !== wc || !a.libera) return;
    if (si) { this._verdetto({ esito: 'segreto' }); return; }
    a.chiesti.delete(chiaveFrame(frame));
    if (!a.chiesti.size) a.libera();
  }

  // `on`: qui le lettere sono della pagina. `casella`: ci si può anche mettere il testo della barra.
  _siScrive(tab, frame, { on, casella }) {
    const k = chiaveFrame(frame);
    if (on !== true) { tab._siScrive.delete(k); return; }
    tab._siScrive.add(k);
    const b = tab.id === this.tm.activeId ? this._barra() : null;
    // Con del testo nella barra, chi clicca in una casella forse lo voleva lì.
    if (!b || b.tastiera || casella !== true) return;
    b.frame = frame;
    this.chat.barra({ op: 'casella', si: true });
  }

  // ── La barra ─────────────────────────────────────────────────────────────

  _apri(tab, tasti, { frame, solo, selezione }) {
    const colonna = this.chat.visibile();
    if (!this.chat._vista()) return;
    if (colonna) {
      this.daFuori = true;
      this.passaggio = Date.now() + PASSAGGIO_MS;
    } else {
      const nuova = !this._barra();
      this.barre.set(tab.id, { tastiera: true, vuota: false, frame });
      if (nuova) {
        const voce = O.voceDi(tab.url);
        const proponi = (this.chiuse.get(voce) || 0) >= CHIUSE_PER_PROPORRE && !this.proposte.has(voce);
        if (proponi) this.proposte.add(voce);
        this.chat.barra({ op: 'aperta', casella: solo, proponi: proponi ? this._nomeSpegni(tab.url) : '' });
      }
      this.chat.posa();
    }
    if (selezione.trim()) this.chat._manda({ riferimento: { titolo: 'Selezione', testo: selezione } });
    this.chat._fuoco();
    this._scrivi(tasti);
  }

  _scrivi(tasti) {
    const wc = this.chat.webContents();
    if (wc) this.scritti = batti(wc, tasti, { prima: this.scritti });
  }

  chiudi(id = this.tm.activeId, { fuoco = true } = {}) {
    if (!this.barre.delete(id)) return;
    const qui = id === this.tm.activeId;
    this.chat.barra({ op: 'chiusa', id });
    if (!qui) return;
    this.chat.posa();
    if (fuoco) this.tm._tastieraAllaSchedaAttiva();
  }

  // La chat si è aperta a colonna: la casella è la stessa, la striscia non serve più.
  allaColonna() { this.barre.delete(this.tm.activeId); }

  // ── Quello che dice la barra ─────────────────────────────────────────────

  dice(d) {
    const op = d && d.op;
    if (op === 'inviata') { this._inviata(); return; }
    const t = this._davanti();
    const b = this._barra();
    if (!t || !b) return;
    if (op === 'stato') {
      b.vuota = d.vuota === true;
      const wc = this.chat.webContents();
      const alta = Math.ceil(num(d.altezza, 20000) * (wc ? wc.getZoomFactor() : 1));
      if (alta !== this.altezza) { this.altezza = alta; this.chat.posa(); }
    } else if (op === 'tastiera') b.tastiera = true;
    else if (op === 'esc') {
      if (num(d.lettere, 1000) <= 2) this._contaChiusa(O.voceDi(t.url));
      this.chiudi();
    } else if (op === 'chiudi') this.chiudi();
    else if (op === 'mostra-casella') this._allaCasella(b, { op: d.si === true ? 'mostra' : 'via' });
    else if (op === 'metti') {
      const frame = b.frame;
      this.chiudi();
      this._allaCasella({ frame }, { op: 'metti', testo: typeof d.testo === 'string' ? d.testo : '' });
    } else if (op === 'spegni') this.spegni(t.url);
    else if (op === 'menu') this._menu(d, t);
  }

  _inviata() {
    const colonna = this.chat.visibile();
    if (colonna && !this.daFuori) return;
    this.daFuori = false;
    this.passaggio = 0;
    if (!colonna) {
      const t = this._davanti();
      if (!t || !this._barra()) return;
      try { t.view.webContents.mainFrame.send('filo:tieni-la-riga'); } catch (_) {}
      this.chat.apri({ fuoco: false });
    }
    this.tm._tastieraAllaSchedaAttiva();
  }

  _contaChiusa(voce) { if (voce) this.chiuse.set(voce, (this.chiuse.get(voce) || 0) + 1); }

  _allaCasella(b, dati) {
    try { if (b.frame && !b.frame.detached) b.frame.send('filo:casella', dati); } catch (_) {}
  }

  _nomeSpegni(url) { return O.ePagina(O.voceDi(url)) ? 'Non aprirla in questa pagina' : 'Non aprirla su questo sito'; }

  spegni(url) {
    const voce = O.voceDi(url);
    this.chiudi();
    if (voce) require('./services/scriviOvunque').imposta({ voce, spenta: true, win: this.win, avvisa: true }).catch((e) => console.error('[Filo] barra dai tasti', e));
  }

  // Il menu esce dalla striscia, che è più bassa di lui: lo disegna la finestra dei menu.
  _menu(d, t) {
    const wc = this.chat.webContents();
    const v = this.chat.vista.getBounds();
    const z = wc.getZoomFactor();
    const p = { x: Math.round(v.x + num(d.x, 20000) * z), y: Math.round(v.y + num(d.y, 20000) * z) };
    const voci = [];
    if (d.su === 'citazione') voci.push({ label: 'Copia', verbo: 'copy', action: 'ovunque:copia' }, { label: 'Togli', action: 'ovunque:togli' });
    else if (d.su === 'lasciato') voci.push({ label: 'Copia', verbo: 'copy', action: 'ovunque:copia' }, { label: 'Dimentica', action: 'ovunque:togli' });
    else {
      voci.push({ type: 'griglia', oggetto: 'campo' });
      if (d.selezione === true) voci.push({ label: 'Copia', verbo: 'copy', action: 'ovunque:copy' }, { label: 'Taglia', verbo: 'cut', action: 'ovunque:cut' });
      voci.push({ label: 'Incolla', verbo: 'paste', action: 'ovunque:paste' });
    }
    // Righe di testo anche nel menu a icone: chi vuole togliere la barra la cerca qui, e un'icona non lo direbbe.
    voci.push({ type: 'separator' }, { label: this._nomeSpegni(t.url), action: 'ovunque:spegni', dato: true }, { label: 'Preferenze della barra', action: 'ovunque:preferenze', dato: true });
    require('./popup-menu').showPopupMenu(this.win, voci, p.x, p.y, (scelta) => {
      const cosa = (/^@action:ovunque:([a-z]+)$/.exec(String(scelta || '')) || [])[1];
      if (cosa === 'spegni') this.spegni(t.url);
      else if (cosa === 'preferenze') this.tm.openTab(PREFERENZE, { daGesto: true });
      else if (['copy', 'cut', 'paste'].includes(cosa)) { try { wc[cosa](); } catch (_) {} }
      else if (cosa) this.chat.barra({ op: 'azione', su: d.su, cosa });
    });
    require('./popup-menu').quandoChiuso(this.win, () => {
      if (!this._barra() || this.win.isDestroyed()) return;
      try { this.win.focus(); } catch (_) {}
      this.chat._fuoco();
    });
  }
}

module.exports = { ScriviOvunque, postoDellaCasella };
