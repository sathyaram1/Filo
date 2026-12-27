// La barra dell'indirizzo che Ctrl/Cmd+L fa comparire sopra la scheda (#1476.1, scelta dell'owner): solo l'indirizzo, in
// alto, e la pagina sotto non si muove. Una per finestra, in una vista sua che la pagina non legge e non preme.
// Regole: patterns/la-shell-non-disegna-sopra-la-pagina.md

const path = require('node:path');
const { collegaScorciatoie } = require('./shortcuts');
const { eventiDi } = require('./chatAccanto');
const { modifica } = require('./stratoDeiRiquadri');
const Strade = require('./services/contatoriStrade');

const LARGHEZZA = 720;
const ALTEZZA = 44;
const MARGINE = 8;
// Sotto questa larghezza nel campo non si legge un indirizzo.
const LARGHEZZA_MIN = 120;
const TRATTENUTI_MAX = 2000;
const MODIFICATORI = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock']);

const vivo = (wc) => { try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; } };
const coord = (v) => Math.max(-10000, Math.min(10000, Math.round(Number(v) || 0)));
const aFuoco = () => { try { return require('electron').webContents.getFocusedWebContents(); } catch (_) { return null; } };
const temaDi = (s) => require('./confermeSopraPagina').temaDi(s);

// Nella home un sito si scrive «/example.com»: chi ne ha l'abitudine qui non finisce in una ricerca. Un percorso resta un file.
function senzaBarraDellaHome(t) {
  const nav = globalThis.SN_URL_NAV;
  return t.startsWith('/') && nav.looksLikeAddress(t.slice(1)) && !/^file:/i.test(nav.normalizeUrl(t)) ? t.slice(1) : t;
}

// Dove sta la barra nell'area della scheda, o null se non c'è posto.
function posto(a) {
  if (!a || a.width < LARGHEZZA_MIN || a.height < ALTEZZA + MARGINE) return null;
  const width = Math.min(LARGHEZZA, a.width - 2 * MARGINE);
  return { x: a.x + Math.round((a.width - width) / 2), y: a.y + MARGINE, width, height: ALTEZZA };
}

const istanze = new Set();

class BarraIndirizzo {
  // area(): dove sta nella finestra la scheda davanti, null se non si vede. dopoInCima: chi deve restarle sopra
  // (la barra laterale, il menu del tasto destro) ci risale.
  constructor(win, tm, { area = () => null, dopoInCima = () => {} } = {}) {
    this.win = win;
    this.tm = tm;
    this.area = area;
    this.dopoInCima = dopoInCima;
    this.vista = null;
    this.pronta = false;
    this.tema = null;
    this.giro = 0;
    // { scheda, url, scritta, usata, tasto, t0, giro } mentre è aperta; `giro`: il primo stato mandato per questa apertura.
    this.aperta = null;
    this.trattenuti = null;
    this.menu = false;
    this.ingoiato = '';
    istanze.add(this);
    if (win && typeof win.once === 'function') win.once('closed', () => { istanze.delete(this); this._butta(); });
    // Tornando da un'altra applicazione (a copiare un indirizzo) il campo riprende la tastiera.
    if (win && typeof win.on === 'function') win.on('focus', () => setTimeout(() => {
      if (this.aperta) this._fuoco();
      else if (this._mia(aFuoco())) this.tm._tastieraAllaSchedaAttiva();
    }, 0));
  }

  webContents() { return this.aperta && this.vista && vivo(this.vista.webContents) ? this.vista.webContents : null; }

  possiede(wc) { return !!wc && this.webContents() === wc; }

  _mia(wc) { return !!wc && !!this.vista && this.vista.webContents === wc; }

  _scheda() { return this.tm.tabs.find((t) => t.id === this.tm.activeId) || null; }

  // La home è il posto dove si comincia, non un indirizzo da copiare: lì il campo è vuoto.
  _indirizzo(tab) {
    const u = String(this.tm._urlUtente(this.tm._indirizzoDaRicordare(tab), tab.view && tab.view.webContents) || '');
    return /^filo:\/\/newtab\//.test(u) || u === 'about:blank' ? '' : u;
  }

  // `tasto`: 'ctrl_l' se l'ha chiesta il tasto, per il conto delle aspettative mancate. Già aperta, riseleziona.
  apri({ tasto = '' } = {}) {
    const tab = this._scheda();
    if (!tab || !this._vista()) return false;
    const prima = this.aperta;
    if (!prima) {
      this.aperta = { scheda: tab.id, url: this._indirizzo(tab), scritta: false, usata: false, tasto, t0: Date.now() };
      this.ingoiato = '';
      // Dal tasto a quando il campo ha l'indirizzo passano dei ms (la prima volta di più): quello che si batte lì è suo.
      this.trattenuti = [];
      this._invia({ apertura: true });
    } else {
      this._manda('barra-indirizzo:seleziona');
    }
    this.posa();
    this._fuoco();
    return true;
  }

  // `restituisci`: la tastiera torna alla scheda. `tasto`: chi l'ha chiusa, il cui rilascio non è della pagina.
  chiudi({ restituisci = true, tasto = '' } = {}) {
    const a = this.aperta;
    if (!a) return;
    const aveva = this._mia(aFuoco());
    this.aperta = null;
    this.trattenuti = null;
    this.menu = false;
    this.ingoiato = tasto;
    if (a.tasto && !a.usata) Strade.misura('mancata', a.tasto, Date.now() - a.t0, { incognito: this.tm.incognito });
    if (restituisci || aveva) this.tm._tastieraAllaSchedaAttiva();
    this._manda('barra-indirizzo:svuota');
    this._nascondi();
  }

  // Un clic nella pagina o in un riquadro sopra di lei.
  clicFuori() { this.chiudi(); }

  // Il rilascio del tasto che l'ha chiusa arriva alla scheda: un sito che ascolta il rilascio di Esc chiuderebbe il suo
  // riquadro. true = non è della pagina.
  rilascio(input) {
    if (!this.ingoiato || !input) return false;
    const suo = input.type === 'keyUp' && input.key === this.ingoiato;
    if (suo || input.type === 'keyDown') this.ingoiato = '';
    return suo;
  }

  // Dal layout: segue la finestra; un'altra scheda davanti la chiude.
  posa() {
    if (!this.aperta) return;
    if (this.aperta.scheda !== this.tm.activeId) { this.chiudi({ restituisci: false }); return; }
    let b = null;
    try { b = posto(this.area()); } catch (_) { b = null; }
    if (!b) { this._nascondi(); return; }
    const vista = this._vista();
    if (!vista) return;
    vista.setBounds(b);
    this._inCima();
    if (!this.visibile) {
      this.visibile = true;
      vista.setVisible(true);
      this._fuoco();
    }
  }

  // La scheda ha cambiato indirizzo: il campo lo segue finché l'utente non ci ha scritto.
  aggiorna() {
    const a = this.aperta;
    const tab = a && this._scheda();
    if (!tab || tab.id !== a.scheda || a.scritta) return;
    const url = this._indirizzo(tab);
    if (url === a.url) return;
    a.url = url;
    this._invia();
  }

  inCima() { if (this.aperta && this.visibile && this.webContents()) this._inCima(); }

  _inCima() {
    const cv = this.win.contentView;
    const figli = cv.children || [];
    if (figli[figli.length - 1] !== this.vista) cv.addChildView(this.vista);
    try { this.dopoInCima(); } catch (_) {}
  }

  _nascondi() {
    this.visibile = false;
    const vista = this.vista;
    if (!vista || !vivo(vista.webContents)) return;
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  }

  _fuoco() {
    const wc = this.webContents();
    if (!wc || !this.visibile || this.menu || this.win.isDestroyed() || !this.win.isFocused() || aFuoco() === wc) return;
    try { wc.focus(); } catch (_) {}
  }

  // Il campo ha perso la tastiera. La prende una scheda da sola (una pagina che si carica): si riprende, il clic
  // dell'utente passa da clicFuori. La prende un altro pezzo di Filo: l'utente è andato lì, e la barra se ne va.
  _perso() {
    if (!this.aperta || this.menu || this.win.isDestroyed() || !this.win.isFocused()) return;
    const col = aFuoco();
    if (!col || this._mia(col)) return;
    const avviso = this.tm.avvisoSito && this.tm.avvisoSito.webContents();
    if (col === avviso || this.tm.tabs.some((t) => t.view && t.view.webContents === col)) this._fuoco();
    else this.chiudi({ restituisci: false });
  }

  _manda(canale, dati) {
    const wc = this.pronta && this.vista && this.vista.webContents;
    if (vivo(wc)) { try { wc.send(canale, dati); } catch (_) {} }
  }

  _invia({ apertura = false } = {}) {
    if (!this.aperta) return;
    if (apertura) this.aperta.daAprire = true;
    if (!this.pronta || !this.tema) return;
    let vars = {};
    try { vars = require('./movimento').variabili(); } catch (_) {}
    this.giro++;
    const a = this.aperta;
    if (a.daAprire) a.giro = this.giro;
    this._manda('barra-indirizzo:stato', { giro: this.giro, url: a.url, apertura: !!a.daAprire, tema: this.tema, vars });
    a.daAprire = false;
  }

  _temaNuovo(tema) {
    this.tema = tema;
    let vars = {};
    try { vars = require('./movimento').variabili(); } catch (_) {}
    this._manda('barra-indirizzo:tema', { tema, vars });
  }

  // Il campo ha l'indirizzo selezionato: i tasti battuti intanto ci arrivano adesso, nell'ordine.
  _rilascia() {
    const wc = this.webContents();
    const tasti = this.trattenuti;
    this.trattenuti = null;
    if (!wc || !tasti) return;
    for (const t of tasti) {
      const comando = modifica(t);
      if (comando) { try { wc[comando](); } catch (_) {} continue; }
      if (t.meta || (t.control && !t.alt)) continue;
      // AltGr (Ctrl+Alt) e Opzione scrivono un simbolo: al campo arriva quello.
      const scritto = String(t.key || '').length === 1 ? { ...t, control: false, alt: false } : t;
      for (const ev of eventiDi(scritto)) { try { wc.sendInputEvent(ev); } catch (_) {} }
    }
  }

  _tasto(event, input) {
    if (!this.aperta || !input || event.defaultPrevented) return;
    if (input.type === 'keyDown' && input.key === 'Escape' && !input.isComposing) {
      event.preventDefault();
      this.chiudi({ tasto: 'Escape' });
      return;
    }
    const tab = this._scheda();
    if (this.tm.barra.tasto(input) || (tab && this.tm.tastoDelBrowser(input, tab))) { event.preventDefault(); return; }
    if (!this.trattenuti || (input.type !== 'keyDown' && input.type !== 'keyUp') || MODIFICATORI.has(input.key)) return;
    event.preventDefault();
    if (this.trattenuti.length < TRATTENUTI_MAX) this.trattenuti.push(input);
  }

  _vai(testo) {
    const a = this.aperta;
    const tab = this._scheda();
    if (!a || !tab || tab.id !== a.scheda) return;
    const t = senzaBarraDellaHome(String(testo || '').trim());
    a.usata = true;
    if (t) {
      // Il testo scritto e non inviato vive solo in quella pagina, e Indietro non lo rimette: si apre accanto.
      if (this.tm._testoNonInviato(tab)) this.tm.openTab(globalThis.SN_URL_NAV.normalizeUrl(t));
      else this.tm.navigate(tab.id, t);
    }
    this.chiudi({ tasto: 'Enter' });
  }

  _apriMenu(d) {
    const wc = this.webContents();
    if (!wc) return;
    const b = this.vista.getBounds();
    const Menu = require('./popup-menu');
    const giro = this.aperta;
    const sel = !!(d && d.selezione === true);
    this.menu = true;
    Menu.showPopupMenu(this.win, [
      { type: 'griglia', oggetto: 'campo' },
      ...(sel ? [
        { label: 'Copia', verbo: 'copy', action: 'barra-indirizzo:copy' },
        { label: 'Taglia', verbo: 'cut', action: 'barra-indirizzo:cut' },
      ] : []),
      { label: 'Incolla', verbo: 'paste', action: 'barra-indirizzo:paste' },
    ], b.x + coord(d && d.x), b.y + coord(d && d.y), (scelta) => {
      const m = /^@action:barra-indirizzo:(copy|cut|paste)$/.exec(String(scelta || ''));
      if (!m || this.aperta !== giro || !this.webContents()) return;
      this.menu = false;
      this._fuoco();
      try { this.webContents()[m[1]](); } catch (_) {}
    });
    Menu.quandoChiuso(this.win, () => {
      if (this.aperta !== giro) return;
      this.menu = false;
      this._fuoco();
    });
  }

  _vista() {
    if (this.vista && vivo(this.vista.webContents)) return this.vista;
    if (!this.win || this.win.isDestroyed()) return null;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'barra-indirizzo-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    vista.setBackgroundColor('#00000000');
    vista.setVisible(false);
    this.vista = vista;
    this.pronta = false;
    this.visibile = false;
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    collegaScorciatoie(wc, this.win);
    wc.on('before-input-event', (e, input) => this._tasto(e, input));
    wc.on('blur', () => setTimeout(() => this._perso(), 0));
    wc.on('ipc-message', (_e, canale, dati) => {
      // Un messaggio dell'apertura di prima non vale per questa.
      if (!this.aperta || !this.aperta.giro || !(Number(dati && dati.giro) >= this.aperta.giro)) return;
      if (canale === 'barra-indirizzo:pronta') this._rilascia();
      else if (canale === 'barra-indirizzo:usata') { this.aperta.usata = true; if (dati.scritta === true) this.aperta.scritta = true; }
      else if (canale === 'barra-indirizzo:vai') this._vai(dati.testo);
      else if (canale === 'barra-indirizzo:menu') this._apriMenu(dati);
    });
    wc.once('did-finish-load', () => { this.pronta = true; this._invia(); this._fuoco(); });
    wc.on('render-process-gone', () => { this.chiudi(); this._butta(); });
    if (!this.tema) {
      Promise.resolve(this.tm._readSettings()).catch(() => null).then((s) => {
        if (!this.tema) this.tema = temaDi(s);
        this._invia();
      });
    }
    wc.loadURL('filo://shell/barra-indirizzo.html');
    return vista;
  }

  _butta() {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    this.visibile = false;
    this.aperta = null;
    this.trattenuti = null;
    if (!vista) return;
    try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (vivo(vista.webContents)) vista.webContents.close(); } catch (_) {}
  }
}

function seguiTema(merged) {
  for (const b of istanze) if (b.vista) b._temaNuovo(temaDi(merged));
}

module.exports = { BarraIndirizzo, seguiTema, posto };
