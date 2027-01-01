// Scrivere nello spazio vuoto a destra del «+» (#4023): di chi è il tasto battuto col puntatore lì sopra, dove porta il
// testo e cosa apre Invio. Uno per finestra. Il campo sta in src/renderer/scrivi-nella-fila.js, nella fila della shell e
// in quella a schermo intero. Prove: tests/scrivi-nella-fila.spec.mjs.

const { modifica } = require('./stratoDeiRiquadri');
const { staRegistrandoTasti } = require('./shortcuts');

const MODIFICATORI = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Dead', 'Process']);
const HOME = /^filo:\/\/newtab\/?(?:[?#]|$)/;
const CHIAVE_BOZZA = 'sn_scrivi_fila';
const INDICE_VALE_MS = 60 * 1000;
// La stessa pausa della casella della home (dashboard.casella.js, PAUSA_BOZZA_MS).
const PAUSA_MS = 400;
// La fila non risponde più: i tasti tornano a chi ha il fuoco invece di sparire.
const CONFERMA_MS = 2000;
const MAC = process.platform === 'darwin';

const vivo = (wc) => { try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; } };
const aFuoco = () => { try { return require('electron').webContents.getFocusedWebContents(); } catch (_) { return null; } };
const coord = (v) => Math.max(-10000, Math.min(10000, Math.round(Number(v) || 0)));
const testoDi = (v) => (typeof v === 'string' ? v : '').replace(/[\r\n]+/g, ' ');
const chiaveFrame = (f) => (f ? `${f.processId}:${f.routingId}` : '');
const Nav = () => globalThis.SN_URL_NAV;
const nomeIntero = (d) => (d.host ? `${d.nome} · ${d.host}` : d.nome);

// Il carattere che il tasto scrive, o ''. AltGr (e Opzione su Mac) scrivono un simbolo, Ctrl e Cmd no.
function carattere(i) {
  const k = String(i.key || '');
  if ([...k].length !== 1 || i.meta) return '';
  if (i.control && !(i.alt && !MAC)) return '';
  if (i.alt && !i.control && !MAC) return '';
  return k;
}

// Chi preme nella pagina vuole scrivere lì. Il riquadro di un altro sito (accesso, pagamenti) non passa da `input-event`,
// e un dito nemmeno da qui: quello lo dice il preload (prima-lettera.js).
function alPremere(wc, fn) {
  wc.on('before-mouse-event', (_e, i) => { if (i && i.type === 'mouseDown') fn(); });
  try { wc.ipc.on('filo:dito', () => fn()); } catch (_) {}
}

let bozzaRipresa = false;

class ScriviNellaFila {
  constructor(win, tm) {
    this.win = win;
    this.tm = tm;
    this.modo = 'puntatore';
    this.blocklist = [];
    // Il puntatore è sul «+» o nello spazio; `altro`: da quando è lì la tastiera è servita ad altro.
    this.sopra = '';
    this.altro = false;
    // Le lettere sono dello spazio, qualunque vista prenda il fuoco intanto.
    this.attivo = false;
    this.menu = 0;
    this.battuti = 0;
    this.confermati = 0;
    this.testo = '';
    this.daFuori = false;
    this.ultimo = null;
    this.svuotato = false;
    this.giro = 0;
    this.siti = [];
    this.sitiAlle = 0;
    // La home aperta col «+» e non ancora usata: Invio usa lei.
    this.nata = null;
    const shell = win && win.webContents;
    if (!shell || typeof shell.on !== 'function') return;
    this._ascolta(shell);
    shell.on('before-input-event', (e, input) => this._dallaCornice(e, input));
  }

  impostazioni(s) {
    this.modo = globalThis.SN_CONST.scriviNellaFila(s && s.scriviNellaFila);
    this.blocklist = Array.isArray(s && s.blocklist) ? s.blocklist : [];
    if (this.modo === 'spento') this._smetti();
    this._manda('scrivi:modo', { modo: this.modo });
  }

  // Chi sta scrivendo qui: la fila a schermo intero non risale e non restituisce la tastiera.
  scrive() { return this.attivo || !!this.menu; }

  // Un clic lì dentro sta per arrivare: la fila a schermo intero non ridà la tastiera alla pagina.
  sulloSpazio() { return this.sopra === 'spazio' && this.modo !== 'spento'; }

  // Il «+» ha appena aperto la scheda davanti (tabs/gestiFila.js): da qui si riparte.
  natoDalPiu() {
    this.nata = this.tm.activeId;
    this.altro = false;
  }

  // ── Le due file ──────────────────────────────────────────────────────────

  _ascolta(wc) {
    wc.on('ipc-message', (_e, canale, dati) => {
      if (typeof canale !== 'string' || !canale.startsWith('scrivi:') || this.win.isDestroyed()) return;
      try { this._detto(canale, dati && typeof dati === 'object' ? dati : {}, wc); } catch (e) { console.error('[Filo] scrivi nella fila', e); }
    });
  }

  // La fila a schermo intero, quando nasce.
  seguiFila(wc) {
    this._ascolta(wc);
    wc.on('before-input-event', (e, input) => this._dallaCornice(e, input));
  }

  _fila() {
    const f = this.tm.filaSchermoIntero;
    return f && f.mostrata() ? f.vista.webContents : this.win.webContents;
  }

  _manda(canale, dati, wc = null) {
    const f = this.tm.filaSchermoIntero;
    const tutte = wc ? [wc] : [this.win.isDestroyed() ? null : this.win.webContents, f && f.vista && f.vista.webContents];
    for (const w of tutte) if (vivo(w)) { try { w.send(canale, dati); } catch (_) {} }
  }

  _detto(canale, d, wc) {
    if (canale === 'scrivi:pronta') { this._pronta(wc); return; }
    if (canale === 'scrivi:sopra') {
      const dove = ['piu', 'spazio'].includes(d.dove) ? d.dove : '';
      if (dove && !this.sopra) { this.altro = false; this._aggiornaSiti(); }
      this.sopra = dove;
    } else if (canale === 'scrivi:fuoco') this._fuocoDellaFila(d.on === true, d.documento === true, wc);
    else if (canale === 'scrivi:battuto') this._confermato(Number(d.n) || 0, wc);
    else if (canale === 'scrivi:testo') this._testoNuovo(testoDi(d.testo), d.daFuori === true, Number(d.giro) || 0, wc);
    else if (canale === 'scrivi:invio') this._invio(testoDi(d.testo), d.daFuori === true);
    else if (canale === 'scrivi:esci') this._esci(d.svuotato === true);
    else if (canale === 'scrivi:alternative') this._alternative(d, wc);
    else if (canale === 'scrivi:menu') this._menuDelCampo(d, wc);
    else if (canale === 'scrivi:menu-dove') this._menuDellaDestinazione(d, wc);
  }

  async _pronta(wc) {
    this._manda('scrivi:modo', { modo: this.modo }, wc);
    if (!this.testo && !this.tm.incognito && !bozzaRipresa) {
      bozzaRipresa = true;
      let b = null;
      try { b = await globalThis.SN_STORAGE.getRaw(CHIAVE_BOZZA, null); } catch (_) {}
      if (b && typeof b.testo === 'string' && !this.testo) { this.testo = b.testo; this.daFuori = b.daFuori === true; }
    }
    if (!this.testo) return;
    this._aggiornaSiti();
    this._manda('scrivi:bozza', { testo: this.testo, daFuori: this.daFuori }, wc);
  }

  _fuocoDellaFila(on, documento, wc) {
    if (on) {
      this.attivo = this.modo !== 'spento';
      this._aggiornaSiti();
      if (this.attivo && aFuoco() !== wc) this._fuoco();
      return;
    }
    if (this.menu) return;
    // Il campo ha perso il cursore dentro la fila: l'ha voluto l'utente. Se se n'è andata la finestra intera, può
    // averlo preso una scheda che si carica: lì decide chi ce l'ha adesso.
    if (documento) { this._smetti(); return; }
    setTimeout(() => {
      if (!this.attivo || this.menu || this.win.isDestroyed()) return;
      // Passato a un altro programma: al ritorno si riprende da dov'era.
      if (!this.win.isFocused()) return;
      const col = aFuoco();
      if (col === this._fila()) return;
      const t = this._davanti();
      if (t && t.view.webContents === col) this._fuoco();
      else this._smetti();
    }, 60);
  }

  _smetti() {
    if (!this.attivo) return;
    this.attivo = false;
    this.confermati = this.battuti;
    this._manda('scrivi:lascia', {});
    const altra = this._fila() === this.win.webContents ? null : this.win.webContents;
    if (altra) this._manda('scrivi:bozza', { testo: this.testo, daFuori: this.daFuori }, altra);
  }

  _fuoco() {
    const wc = this._fila();
    if (!vivo(wc) || this.win.isDestroyed() || !this.win.isFocused()) return;
    try { wc.focus(); } catch (_) {}
  }

  _davanti() { return this.tm.tabs.find((t) => t.id === this.tm.activeId && t.view && vivo(t.view.webContents)) || null; }

  // ── Di chi è un tasto ────────────────────────────────────────────────────

  // Per ogni vista di una scheda, dopo chi in _wireEvents si prende i tasti di Filo.
  segui(tab, wc) {
    tab._campiInUso = new Set();
    try {
      wc.ipc.on('filo:campo-in-uso', (e, d) => {
        const k = chiaveFrame(e.senderFrame);
        if (d && d.on === true) tab._campiInUso.add(k); else tab._campiInUso.delete(k);
      });
    } catch (_) {}
    wc.on('did-frame-navigate', (_e, _url, _c, _t, principale, processId, routingId) => {
      if (principale) tab._campiInUso.clear(); else tab._campiInUso.delete(`${processId}:${routingId}`);
    });
    wc.on('input-event', (_e, input) => {
      if (input.type === 'mouseMove' && tab.id === this.tm.activeId && !this.attivo) this.sopra = '';
    });
    alPremere(wc, () => {
      if (tab.id !== this.tm.activeId) return;
      this.svuotato = false;
      if (this.nata === tab.id) this.nata = null;
      this._smetti();
    });
    wc.on('focus', () => {
      if (!this.attivo || this.menu || tab.id !== this.tm.activeId) return;
      // Una scheda che si carica si prende la tastiera a metà parola. Un clic nella pagina lo dice prima di qui.
      setTimeout(() => { if (this.attivo && !this.menu) this._fuoco(); }, 20);
    });
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || tab.id !== this.tm.activeId || staRegistrandoTasti(wc)) return;
      if (event.defaultPrevented) { this._altroTasto(input); return; }
      if (this.attivo) {
        if (this._battuto(input)) event.preventDefault(); else this._altroTasto(input);
        return;
      }
      if (this._comincia(tab, wc, input)) { event.preventDefault(); return; }
      if (MODIFICATORI.has(input.key)) return;
      this._altroTasto(input);
      if (this.nata === tab.id && !input.control && !input.meta) this.nata = null;
    });
  }

  _altroTasto(input) {
    if (MODIFICATORI.has(input.key)) return;
    this.svuotato = false;
    if (this.sopra) this.altro = true;
    if (input.control || input.meta) this.attivo = false;
  }

  // Fra la prima lettera e il campo pronto, i tasti che arrivano alla fila prendono la stessa strada: niente si scambia.
  _dallaCornice(event, input) {
    if (input.type !== 'keyDown' || event.defaultPrevented) return;
    if (this.attivo && this.battuti !== this.confermati) { if (this._battuto(input)) event.preventDefault(); return; }
    if (MODIFICATORI.has(input.key)) return;
    if ((input.control || input.meta) && !carattere(input) && !modifica(input)) this._altroTasto(input);
  }

  _spento(wc) {
    if (!this.blocklist.length) return false;
    try { return require('./services/handlers/filoSpento').vociCheSpengono(this.blocklist, [String(wc.getURL() || '')]).length > 0; } catch (_) { return false; }
  }

  _comincia(tab, wc, input) {
    if (this.modo !== 'puntatore' || !this.sopra || this.win.isDestroyed() || !this.win.isFocused()) return false;
    const comando = modifica(input);
    // Dopo Esc la tastiera è della pagina, ma il testo appena svuotato si riprende ancora.
    if (this.svuotato && comando === 'undo') { this._batti([], 'undo'); return true; }
    if (this.altro || tab._campiInUso.size || input.isAutoRepeat || input.isComposing) return false;
    const c = carattere(input);
    const incolla = comando === 'paste' || comando === 'pasteAndMatchStyle';
    if (!incolla && !/[\p{L}\p{N}]/u.test(c)) return false;
    const barra = this.tm.barraIndirizzo;
    if (this.tm.pageFullscreen || (barra && barra.aperta) || this._spento(wc)) return false;
    if (this.tm.contentFullscreen && !(this.tm.filaSchermoIntero && this.tm.filaSchermoIntero.mostrata())) return false;
    this._batti(incolla ? [] : [c], incolla ? 'paste' : '', true);
    return true;
  }

  // Un tasto battuto mentre si scrive, arrivato altrove. false: non è del campo.
  _battuto(input) {
    const c = carattere(input);
    if (c) { this._batti([c]); return true; }
    if (['Backspace', 'Enter', 'Escape'].includes(input.key)) { this._batti([input.key]); return true; }
    return false;
  }

  // `daCapo`: un testo lasciato a metà lascia il posto a quello nuovo, e Ctrl/Cmd+Z lo riporta.
  _batti(tasti, poi = '', daCapo = false) {
    this.attivo = true;
    this.svuotato = false;
    this.battuti += 1;
    const n = this.battuti;
    if (poi) this.poi = { n, comando: poi };
    this._manda('scrivi:batti', { n, tasti, daCapo },this._fila());
    this._fuoco();
    setTimeout(() => { if (this.confermati < n) this.confermati = this.battuti; }, CONFERMA_MS);
  }

  _confermato(n, wc) {
    this.confermati = Math.max(this.confermati, Math.min(n, this.battuti));
    const p = this.poi;
    if (!p || this.confermati < p.n) return;
    this.poi = null;
    if (!this.attivo) return;
    try { wc[p.comando](); } catch (_) {}
    if (p.comando !== 'paste') return;
    // Negli appunti non c'era testo ma un'immagine o un file: è della pagina.
    setTimeout(() => {
      const t = this._davanti();
      if (this.testo || !this.attivo || !t) return;
      this._esci(false);
      try { t.view.webContents.paste(); } catch (_) {}
    }, 250);
  }

  // ── Dove porta il testo ──────────────────────────────────────────────────

  _dentro(fn) {
    const D = require('./shim/storage');
    return this.tm.incognito ? D.runIncognito(fn) : D.runNormale(fn);
  }

  // I siti cambiano piano e la proposta non deve cambiare sotto le dita: si rilegge al passaggio, mai mentre c'è testo.
  _aggiornaSiti() {
    if (this.modo === 'spento' || this._leggo || (this.testo && this.siti.length) || Date.now() - this.sitiAlle < INDICE_VALE_MS) return;
    this._leggo = true;
    this._dentro(async () => {
      const [app, pagine] = await Promise.all([
        require('./services/barraSiti').leggi().catch(() => []),
        require('./services/ilFilo').pagine(null).catch(() => []),
      ]);
      const schede = this.tm.tabs.map((t) => ({ url: t.url, titolo: t.title }));
      return globalThis.SN_SITI_NOTI.elenco({
        app: app.filter((v) => v.url), pagine, schede, comuni: globalThis.SN_SITI_COMUNI.SITI,
      });
    }).then((siti) => {
      this.siti = siti;
      this.sitiAlle = Date.now();
      if (this.testo) this._mostraDove(this._fila());
    }, (e) => console.error('[Filo] scrivi nella fila, siti', e)).finally(() => { this._leggo = false; });
  }

  _dove(testo) {
    const t = String(testo || '').trim();
    if (!t) return null;
    // Nella home un sito si scrive «/example.com»; un percorso del computer si apre com'è.
    const nudo = t.startsWith('/') && Nav().looksLikeAddress(t.slice(1)) ? t.slice(1) : t;
    if (Nav().looksLikeAddress(nudo) || /^(?:file|filo):\/\//i.test(t) || /^[a-z]:[\\/]/i.test(t)) {
      const url = Nav().normalizeUrl(nudo);
      let nome = url;
      try { nome = new URL(url).host || url; } catch (_) {}
      return { tipo: 'indirizzo', url, nome };
    }
    const [s] = globalThis.SN_SITI_NOTI.cerca(t, this.siti, { quanti: 1 });
    if (s) return this._diSito(s);
    return { tipo: 'filo', nome: 'Chiedi a Filo' };
  }

  // Un nome preso dal titolo di una pagina lo ha scelto il sito: accanto si legge chi è davvero.
  _diSito(s) { return { tipo: 'sito', url: s.url, nome: s.nome, host: s.daTitolo ? s.host.replace(/^www\./, '') : '' }; }

  _testoNuovo(testo, daFuori, giro, wc) {
    this.testo = testo;
    this.daFuori = daFuori;
    this.giro = giro;
    if (testo) this.svuotato = false;
    this._mostraDove(wc);
    this._salvaBozza();
  }

  _mostraDove(wc) {
    const d = this._dove(this.testo);
    // Una lettera sola non dice ancora niente.
    const visto = d && (d.tipo !== 'filo' || this.testo.trim().length > 1) ? d : null;
    const giro = this.giro;
    this._manda('scrivi:dove', { giro, dove: visto }, wc);
    this._prepara(d);
    if (!visto || !/^https?:/i.test(visto.url || '')) return;
    this._icona(visto.url).then((icona) => { if (icona && giro === this.giro) this._manda('scrivi:dove', { giro, dove: { ...visto, icona } }, wc); }, () => {});
  }

  // Solo copie già in casa: una proposta non deve contattare il sito prima di Invio.
  _icona(url) {
    return this._dentro(() => require('./services/iconeSiti').cercaIconaSito(url, {
      ses: this.win.webContents.session,
      schede: this.tm.tabs,
      voci: async () => [...await globalThis.SN_SAVED_PAGES.list(), ...await globalThis.SN_ARCHIVED_TABS.list()],
      incognito: !!this.tm.incognito,
      soloCopie: true,
    }));
  }

  // La home che riceverà la domanda comincia a leggerla a ogni pausa, coi limiti della sua casella (services/bozzaChat.js).
  _prepara(d) {
    clearTimeout(this._pausa);
    const testo = this.testo.trim();
    const wc = this._homePronta();
    if (!wc) return;
    const Bozza = require('./services/bozzaChat');
    if (!d || d.tipo !== 'filo' || this.daFuori || testo.length < 2 || testo.startsWith('/')) { Bozza.scarta(wc); return; }
    this._pausa = setTimeout(() => { this._dentro(() => Bozza.prepara(wc, testo)).catch(() => {}); }, PAUSA_MS);
  }

  _homePronta() {
    const t = this._homeVuota();
    return t ? t.view.webContents : (this.tm.riserva && this.tm.riserva.webContents()) || null;
  }

  _homeVuota() {
    const t = this._davanti();
    return t && t.id === this.nata && HOME.test(String(t.url || '')) ? t : null;
  }

  _salvaBozza() {
    if (this.tm.incognito) return;
    clearTimeout(this._salva);
    this._salva = setTimeout(() => {
      const v = this.testo ? { testo: this.testo, daFuori: this.daFuori } : null;
      try { globalThis.SN_STORAGE.setRaw(CHIAVE_BOZZA, v).catch(() => {}); } catch (_) {}
    }, 300);
  }

  // ── Invio, Esc, i menu ───────────────────────────────────────────────────

  _invio(testo, daFuori, scelta = null) {
    const t = testo.trim();
    if (!t) return;
    const d = scelta || this._dove(t);
    this.ultimo = { testo, daFuori };
    this._svuota();
    // Da qui la tastiera è della scheda nuova, anche col puntatore ancora fermo lì.
    this.altro = true;
    this._smetti();
    if (d.tipo === 'scheda') { this.tm.activate(d.id); this.tm._tastieraAllaSchedaAttiva({ ancheDallaShell: true }); return; }
    const casa = this._homeVuota();
    this.nata = null;
    if (d.tipo === 'filo') this._chiedi(t, daFuori, casa);
    else if (casa) this.tm.navigate(casa.id, d.url);
    else this.tm.openTab(d.url, { allowDuplicate: true, origine: { tipo: 'filo', gesto: true } });
    this.tm._tastieraAllaSchedaAttiva({ ancheDallaShell: true });
  }

  _chiedi(testo, daFuori, casa) {
    if (!casa) { this.tm.apriCasaCon('scrivi', testo, { daFuori }); return; }
    casa._richiestaCasa = { tipo: 'scrivi', testo, daFuori };
    try { casa.view.webContents.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.CASA_RICHIESTA_PRONTA }); } catch (_) {}
  }

  _svuota() {
    this.testo = '';
    this.daFuori = false;
    this.giro += 1;
    clearTimeout(this._pausa);
    this._manda('scrivi:svuota', {});
    this._salvaBozza();
  }

  _esci(svuotato) {
    this.svuotato = svuotato;
    this.altro = true;
    this._smetti();
    this.tm._tastieraAllaSchedaAttiva({ ancheDallaShell: true });
  }

  _apriMenu(voci, d, wc, scegli) {
    const f = this.tm.filaSchermoIntero;
    const b = f && f.vista && f.vista.webContents === wc ? f.vista.getBounds() : { x: 0, y: 0 };
    const Menu = require('./popup-menu');
    const mio = this.menu = (this._giriMenu = (this._giriMenu || 0) + 1);
    const torna = () => {
      if (this.menu !== mio) return;
      this.menu = 0;
      if (this.attivo) { try { this.win.focus(); } catch (_) {} this._fuoco(); }
    };
    Menu.showPopupMenu(this.win, voci, b.x + coord(d.x), b.y + coord(d.y), (scelta) => {
      const m = /^@action:scrivi:([a-z]+):?(\d*)$/.exec(String(scelta || ''));
      if (!m) return;
      torna();
      scegli(m[1], Number(m[2]) || 0);
    });
    Menu.quandoChiuso(this.win, torna);
  }

  _alternative(d, wc) {
    let testo = testoDi(d.testo);
    let daFuori = d.daFuori === true;
    // Freccia su nello spazio vuoto: l'ultimo testo, con le alternative già aperte.
    if (d.ultimo === true) {
      if (!this.ultimo) return;
      ({ testo, daFuori } = this.ultimo);
      this._manda('scrivi:bozza', { testo, daFuori, cursore: true }, wc);
      this.testo = testo;
    }
    const t = testo.trim();
    if (!t) return;
    const adesso = this._dove(t);
    const siti = globalThis.SN_SITI_NOTI.cerca(t, this.siti, { quanti: 4 });
    const ospite = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch (_) { return ''; } };
    const scelte = [];
    const primo = adesso.url ? ospite(adesso.url) : '';
    const aperta = primo && this.tm.tabs.find((x) => x.id !== this.tm.activeId && ospite(x.url) === primo);
    if (aperta) scelte.push({ tipo: 'scheda', id: aperta.id, icona: 'eye', etichetta: `Vai alla scheda aperta: ${aperta.title || adesso.nome}` });
    for (const s of siti) {
      if (s.url === adesso.url || scelte.length >= 3) continue;
      const v = this._diSito(s);
      scelte.push({ ...v, icona: 'globe', etichetta: nomeIntero(v) });
    }
    scelte.push({ tipo: 'indirizzo', url: Nav().indirizzoRicerca(t), icona: 'search', etichetta: `Cerca «${t}»` });
    scelte.push({ tipo: 'filo', icona: 'help', etichetta: 'Chiedi a Filo' });
    this._apriMenu(scelte.map((s, i) => ({ label: s.etichetta, icon: s.icona, action: `scrivi:scelta:${i}` })), d, wc, (_a, i) => {
      if (scelte[i]) this._invio(testo, daFuori, scelte[i]);
    });
  }

  _menuDelCampo(d, wc) {
    this._apriMenu([
      { type: 'griglia', oggetto: 'campo' },
      ...(d.selezione === true ? [
        { label: 'Copia', verbo: 'copy', action: 'scrivi:copy' },
        { label: 'Taglia', verbo: 'cut', action: 'scrivi:cut' },
      ] : []),
      { label: 'Incolla', verbo: 'paste', action: 'scrivi:paste' },
    ], d, wc, (cosa) => { if (['copy', 'cut', 'paste'].includes(cosa)) { try { wc[cosa](); } catch (_) {} } });
  }

  _menuDellaDestinazione(d, wc) {
    const testo = testoDi(d.testo);
    const dove = this._dove(testo);
    if (!dove) return;
    this._apriMenu([
      { type: 'griglia', oggetto: 'sito', di: nomeIntero(dove) },
      { label: 'Apri', verbo: 'openTab', action: 'scrivi:apri' },
      ...(dove.url ? [{ label: 'Copia l\'indirizzo', verbo: 'copy', action: 'scrivi:copia' }] : []),
    ], d, wc, (cosa) => {
      if (cosa === 'apri') this._invio(testo, d.daFuori === true, dove);
      else if (cosa === 'copia') require('./services/copiaUnica').copia({ testo: dove.url }, this.win);
    });
  }
}

module.exports = { ScriviNellaFila, MODIFICATORI, carattere, alPremere };
