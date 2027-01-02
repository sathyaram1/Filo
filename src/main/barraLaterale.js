// Barra laterale dal bordo sinistro (#871, #4318), una per finestra: una vista sopra la scheda, che da chiusa c'è solo
// mentre esce la carta del bordo. Un sito non ci arriva. I pezzi: src/main/barra/.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

const path = require('node:path');
const { collegaScorciatoie } = require('./shortcuts');
const { VuotoDellaVista } = require('./vuotoDellaVista');
const Layout = require('./services/layoutIcone');
const RedteamGate = require('./services/redteamGate');
const InPausa = require('./services/inPausa');
const AzioniContate = require('./services/azioniContate');
const Strade = require('./services/contatoriStrade');
const RisposteInAttesa = require('./risposteInAttesa');
const RilascioNellaChat = require('./rilascioNellaChat');
const { BordoDestro } = require('./bordoDestro');
const { carta, staccataDalBordo, ATTESA_STACCATA_MS, PANNELLO, Cartellino } = require('./barra/carta');

const OMBRA = 24;
// Il riquadro del volume o del Bluetooth, accanto alla barra.
const RIQUADRO = 300;
// Il tempo dell'animazione di chiusura (barra.css): prima la vista resta larga, o il pannello sparisce di colpo.
const CHIUSURA_MS = 240;
// Dopo un ridimensionamento o uno spostamento della finestra il bordo non spinge: era il sistema al lavoro.
const QUIETE_MS = 600;
// Una ricarica premuta che non parte (pagina già ferma) non fa girare l'icona per sempre.
const RICARICA_MS = 3000;

const MENU_DELLA_SHELL = Object.freeze({ impostazioni: 'settings', profilo: 'account' });
const NOME_VAR = /^--[a-z][a-z0-9-]*$/;
// Quelle che portano via l'indirizzo della pagina: una pagina di Filo (tranne l'errore, che sta per il sito) non ne ha uno.
const AZIONI_CON_INDIRIZZO = new Set(['share', 'qrCode', 'saveForLater']);
// Quanto un'azione premuta su una pagina in arrivo aspetta che Filo ci sia dentro: oltre, il clic è vecchio.
const ATTESA_DELLA_PAGINA_MS = 20_000;
// Le icone che aprono una pagina di Filo senza dirlo nel registro (`url`), per le strade delle pagine (#1468).
const PAGINA_DELL_ICONA = {
  openOptions: 'filo://options/options.html', editorApp: 'filo://editor/editor.html', feedbackApp: 'filo://manage/manage.html',
  redteam: 'filo://redteam/redteam.html', home: 'filo://newtab/', newTab: 'filo://newtab/',
};
// I comandi della barra che mandano le chat (COMANDO_FINESTRA della home, l'azione «shell» dell'Aiuto), e cosa fanno.
const COMANDI_CHAT = Object.freeze({ sidebar: 'apri', sidebar_close: 'chiudi', sidebar_lock: 'blocca', sidebar_unlock: 'sblocca', sidebar_all: 'elenco', sidebar_tag: 'cartellino' });

const numero = (v, min = -10000, max = 10000) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));
const opzioniDi = (v) => (globalThis.SN_CONST && globalThis.SN_CONST.opzioniBarraLaterale
  ? globalThis.SN_CONST.opzioniBarraLaterale(v)
  : { spinta: true, attesaMs: 250, uscitaMs: 400, striscia: true, cartellino: true, sporge: 20, da: 12, bloccata: false });

class BarraLaterale {
  constructor(win, tabs, { alto = () => 0 } = {}) {
    this.win = win;
    this.tabs = tabs;
    this.alto = alto;
    this.vista = null;
    this.pronta = false;
    this.aperta = false;
    this.cimaAperta = null;
    this.motivo = null;
    this.dentro = false;
    this.layout = null;
    this.tema = {};
    this.account = null;
    this.suggerimento = false;
    // L'elenco di tutte le voci nella pagina, e il riquadro rapido di una voce ({ quale, conLaBarra }).
    this.elenco = false;
    this.riquadro = null;
    this.annulli = [];
    this.siti = {};
    // Un'icona trascinata dalla fila del tasto destro verso la barra (#1434): dove cadrebbe, e le misure per saperlo.
    this.misure = [];
    this.mira = null;
    this.trascinamento = null;
    this.timer = { uscita: null, stringi: null, fine: null, sonda: null, trascina: null, via: null, invito: null, ignorato: null };
    this.ultimoNav = '';
    this.opzioni = opzioniDi(null);
    this.bordo = false;
    this.bordoDal = 0;
    this.tasti = { scheda: false, shell: false };
    this.puntoFermo = null;
    this.quieteFino = 0;
    this.ultimaSonda = 0;
    // La carta del bordo (barra/carta.js): il puntatore è abbastanza vicino, il cartellino è fuori, qualcosa si vede.
    this.cartaVicina = false;
    this.invito = false;
    this.cartaFuori = false;
    this.etichettePagina = null;
    this.comandoInAttesa = null;
    this.inCasa = null;
    this.ultimaPagina = '';
    // Le icone della barra che si muovono: solo quelle appena premute (#4318).
    this.ricaricate = new Map();
    this.premute = new Map();
    this.chiuse = true;
    // Quanto la pagina si sposta a destra per la barra bloccata aperta (#1431), e se il lucchetto valeva all'ultimo sguardo.
    this.spazioPagina = 0;
    this.teneva = false;
    // Il bordo destro delle pagine di Filo col pannello (#1433): stessi gesti, gli stessi feed della pagina e della shell.
    this.destro = new BordoDestro(this);
    this.vuoto = new VuotoDellaVista({
      vista: () => (this.vista && !this.vista.webContents.isDestroyed() ? this.vista : null),
      scheda: () => this.tabs.vistaSottoIlVuoto(),
      canale: 'barra:cursore',
      // Un clic arrivato alla pagina chiude la barra come ogni clic sulla pagina, e la tastiera torna a lei.
      primaDelClic: (tasto) => { if (tasto === 'left') this.chiudi(); this._restituisciTastiera(); },
    });
    // Ciò che è in pausa (#896) compare solo a chi lo vede, e sparisce senza riavviare.
    this._smettiRedteam = RedteamGate.suCambio(() => this._invia());
    this._smettiPausa = InPausa.suCambio(() => this._invia());
    if (win && typeof win.once === 'function') win.once('closed', () => { this._smettiRedteam(); this._smettiPausa(); this._butta(); });
    if (win && typeof win.on === 'function') {
      const quiete = () => { this.quieteFino = Date.now() + QUIETE_MS; this.puntoFermo = this._punto(); this._segnaBordo(false); this._guarda(); };
      for (const ev of ['will-resize', 'resize', 'move']) win.on(ev, quiete);
      for (const ev of ['focus', 'show', 'restore']) win.on(ev, () => { this._guarda(); this._forseInvito(); });
      for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore']) win.on(ev, () => this.posa());
    }
    // La fila delle schede: chi trascina una scheda fino al bordo tiene premuto un tasto lì, non nella pagina.
    const shell = win && win.webContents;
    if (shell && typeof shell.on === 'function') shell.on('input-event', (_e, input) => this._inputDellaShell(input));
    Layout.leggi({ incognito: this._incognito() }).then((l) => this.disposizione(l)).catch(() => {});
    this._leggiSiti();
    try {
      const letta = globalThis.SN_STORAGE?.getSettings?.();
      if (letta && typeof letta.then === 'function') {
        letta.then((st) => { this.impostazioni(st && st.barraLaterale, st && st.appFile); this.destro.impostazioni(st && st.pannelloDestro); }).catch(() => {});
      }
    } catch (_) {}
  }

  // Preferenze → Avanzate, la chat e il tasto destro sul bordo: tutte le scritture passano da applySettingsUpdate.
  impostazioni(v, appFile = null) {
    this.opzioni = opzioniDi(v);
    // Spenta nelle preferenze, l'app File non c'è nemmeno qui.
    this.senzaFile = !!appFile && appFile.attiva === false;
    if (!this.opzioni.spinta) { this._ferma('sonda'); this._segnaBordo(false); } else this._guarda();
    this._seguiLucchetto();
    this._forseInvito();
    this._invia();
    this._seguiCarta();
  }

  // ── il lucchetto (#1431) ─────────────────────────────────────────────────
  // Bloccata, la barra resta aperta e spinge la pagina; a tutto schermo vale da sbloccata, come il pannello di destra
  // in una finestra stretta. Il tasto e la chat la chiudono lo stesso; si riapre bloccata col gesto dopo o al riavvio.

  _tiene() { return !!this.opzioni.bloccata && !this.tabs.contentFullscreen; }

  // Il margine sinistro della pagina, letto da tabs._areaPagina.
  spazio() { return this.spazioPagina; }

  // true se la pagina è stata ridisposta (la ridisposizione ha già riposato la barra).
  _spingi() {
    const s = this.aperta && this._tiene() ? PANNELLO : 0;
    if (s === this.spazioPagina) return false;
    this.spazioPagina = s;
    try { this.tabs.layout(); } catch (_) { return false; }
    this._invia();
    return true;
  }

  // Appena il lucchetto vale la barra si apre; quando smette chiude, ma non sotto il puntatore né alla tastiera.
  _seguiLucchetto() {
    const t = this._tiene();
    if (t === this.teneva) return;
    this.teneva = t;
    if (t) {
      this._ferma('uscita');
      if (!this.aperta) { this.apri('bloccata'); return; }
      if (this.motivo !== 'tasto') this.motivo = 'bloccata';
    } else if (this.aperta && this.motivo !== 'tasto' && !this.dentro) {
      this.chiudi();
      return;
    } else if (this.aperta && this.motivo !== 'tasto') {
      this.motivo = 'clic';
    }
    this._spingi();
  }

  // Subito qui, poi su disco: due clic di fila sul lucchetto non leggono lo stesso valore vecchio.
  blocca(v, prov) {
    this.impostazioni({ ...this.opzioni, bloccata: !!v });
    return this._scriviOpzioni({ bloccata: !!v }, prov);
  }

  // Da ogni chat (#1292): chiudere vale anche bloccata, come il tasto. Il lucchetto si scrive nel registro di chi chiama
  // (la chat, l'Aiuto). null se il comando non è della barra; `gia`: era già così.
  async comandoChat(comando) {
    const op = COMANDI_CHAT[String(comando || '')];
    if (!op) return null;
    if (op === 'apri') { const gia = this.aperta; this.apri('chat'); return { op, gia }; }
    if (op === 'chiudi') { const gia = !this.aperta; this.chiudi({ forza: true }); return { op, gia }; }
    if (op === 'elenco') { const gia = this.elenco; this.apri('chat'); this.mostraElenco(true); return { op, gia }; }
    // La strada delle Preferenze: con la carta o il cartellino spenti non uscirebbe niente.
    if (op === 'cartellino') { await this._scriviOpzioni({ striscia: true, cartellino: true }, null); return { op, gia: false }; }
    const v = op === 'blocca';
    const gia = !!this.opzioni.bloccata === v;
    await this.blocca(v, null);
    // Già bloccata ma chiusa col tasto: chiederlo a parole la riapre.
    const riaperta = v && this._tiene() && !this.aperta;
    if (riaperta) this.apri('bloccata');
    return { op, gia: gia && !riaperta };
  }

  // Bloccata, finita una scelta da tastiera: la tastiera torna alla pagina e la barra resta.
  _lasciaTastiera() {
    if (this.motivo !== 'tasto') return;
    this.motivo = 'bloccata';
    this._restituisciTastiera();
    this._invia();
  }

  _incognito() { return !!(this.win && this.win._filoIncognito); }

  // ── apertura e chiusura ──────────────────────────────────────────────────

  // motivo: 'spinta' | 'clic' | 'tasto' | 'chat' | 'trascina'. Da tastiera la barra prende il fuoco.
  apri(motivo = 'clic') {
    RedteamGate.aggiorna();
    this._ferma('stringi');
    this._ferma('uscita');
    this._segnaBordo(false);
    const giaAperta = this.aperta;
    this.aperta = true;
    if (!giaAperta) {
      // Aperta in qualunque modo, la barra non è più da presentare.
      Cartellino.segnaVisto();
      this.invito = false;
      this.invitoRientra = false;
      this._fineInvito();
      this.cartaVicina = false;
      this.cartaFuori = false;
      this._apertaRicerca();
      this._leggiSiti();
      this._guardaChiuse();
      // Il perché dell'apertura, per i contatori (#1471): resta quello del primo gesto anche se poi ne arriva un altro.
      this.apertura = { motivo, t0: Date.now(), esito: '' };
    }
    // Bloccata resta aperta qualunque gesto l'abbia aperta: solo la tastiera tiene il suo motivo, per il fuoco.
    const come = this._tiene() && motivo !== 'tasto' ? 'bloccata' : motivo;
    if (!giaAperta || come === 'tasto') this.motivo = come;
    if (!giaAperta) this.dentro = false;
    if (!this._spingi()) this.posa();
    this._invia({ fuoco: come === 'tasto' });
    this._seguiComputer();
    if (come === 'tasto' && this.vista) { try { this.vista.webContents.focus(); } catch (_) {} }
    if (!giaAperta) this._chiediEtichette();
    // Aperta dal bordo che la vista non vede: la sonda resta a guardare dove va il puntatore.
    if (come === 'spinta' && !giaAperta) this._sonda();
  }

  // `forza`: il tasto, la chat, una voce «Chiudi». Senza, la barra bloccata resta (uscita, clic sulla pagina, una scelta).
  chiudi({ forza = false } = {}) {
    this._ferma('uscita');
    this._ferma('fine');
    if (!this.aperta) return;
    this.mostraElenco(false);
    this._chiudiRiquadro();
    this._ferma('uscita');
    if (!forza && this._tiene()) { this._lasciaTastiera(); return; }
    // Da tastiera il fuoco l'ha preso lei: torna alla scheda anche se il sistema non lo dice ancora.
    const avevaFuoco = this._haFuoco() || this.motivo === 'tasto';
    if (this.ricerca && !this.ricerca.scelta) this._contaRicerca({ esito: 'vuota' });
    this.ricerca = null;
    this._contaApertura();
    this.aperta = false;
    this.motivo = null;
    this.dentro = false;
    this.mira = null;
    this.annulli = [];
    this._nascondiSuggerimento();
    this._spingi();
    this._invia();
    this._seguiComputer();
    this._ferma('stringi');
    this.timer.stringi = setTimeout(() => { this.timer.stringi = null; if (!this.aperta) this.posa(); }, require('./movimento').ms(CHIUSURA_MS));
    if (avevaFuoco) this._restituisciTastiera();
    // Chiusa col puntatore fermo sul bordo (scorciatoia, Esc): si riapre solo se il puntatore si muove.
    this.puntoFermo = this._punto();
    this._ferma('sonda');
    this._guarda();
  }

  // Il «+»: tutte le voci nella pagina. Finché è aperto la barra non si chiude.
  mostraElenco(v) {
    if (this.elenco === !!v || (v && !this.aperta)) return;
    this.elenco = !!v;
    if (v) {
      this.riquadro = null;
      this._ferma('uscita');
      this._contaGesto('altro_del_menu', { aperto: true });
      this._leggiSiti();
      this._guardaChiuse();
    } else this.annulli = [];
    this._nascondiSuggerimento();
    this.posa();
    this._invia({ fuoco: this.motivo === 'tasto' });
    this._seguiComputer();
    if (!v && !this.dentro && !['tasto', 'chat'].includes(this.motivo)) this._programmaUscita();
  }

  // La barra come pannello in cui si cerca una voce (#1461): dall'apertura alla prima scelta, a che posto era la voce
  // scelta fra quelle in vista, o chiusa senza scegliere. Solo esiti e numeri.
  _contaRicerca(evento) {
    try { globalThis.SN_CONTATORI_MAIN?.ricerca('barra-laterale', evento, { incognito: this._incognito() }); } catch (_) {}
  }
  _apertaRicerca() {
    this.ricerca = { t0: Date.now(), scelta: false };
    this._contaRicerca({ esito: 'aperta' });
  }
  _sceltaRicerca(posizione) {
    if (!this.ricerca || this.ricerca.scelta) return;
    this.ricerca.scelta = true;
    this._contaRicerca({ esito: 'scelta', attesaMs: Date.now() - this.ricerca.t0, posizione: posizione > 0 ? posizione : null });
  }
  // Un'apertura della barra (#1471): perché, cosa ci si è fatto (la prima cosa: un'azione, una voce di sistema, il
  // tasto destro) e quanto è rimasta aperta. Chiusa senza niente è «a vuoto».
  _esito(esito) { if (this.apertura && !this.apertura.esito) this.apertura.esito = esito; }
  // Un'icona portata fuori dalla barra e presa dal menu della pagina: l'apertura è servita a qualcosa.
  iconaPresaFuori() { this._esito('azione'); }
  _contaApertura() {
    this._lettura().via();
    const a = this.apertura;
    this.apertura = null;
    if (a) this._contaGesto('barra_aperta', { motivo: a.motivo, esito: a.esito || 'a_vuoto', apertaMs: Date.now() - a.t0 });
  }
  _contaGesto(misura, dati) {
    try { globalThis.SN_CONTATORI_MAIN?.gesto(misura, dati, { incognito: this._incognito() }); } catch (_) {}
  }
  // Il nome comparso su un'icona, e se la si sceglie subito dopo (#1471): la regola dei tempi sta in SN_GESTI.
  _lettura() {
    if (!this.letture) {
      const G = globalThis.SN_GESTI;
      this.letture = G ? G.lettore((ev) => this._contaGesto('suggerimento_letto', ev)) : { mostrato() {}, clic() {}, via() {} };
    }
    return this.letture;
  }

  // `via`: da quale strada il gesto, per le strade delle azioni (#1468); lo spunto dal bordo e la maniglia no.
  commuta(motivo = 'clic', via = '') {
    if (via) Strade.misura('azione', 'barra_laterale', via, { incognito: this._incognito() });
    if (this.aperta) { this.chiudi({ forza: true }); return; }
    // Aperta da un gesto (tasto, clic, barra dei menu): un'azione contata (#1461). Lo spunto dal bordo no.
    AzioniContate.azione('sidebar', () => this.apri(motivo), { incognito: !!(this.win && this.win._filoIncognito) });
  }

  // Tasto della barra ed Esc, da qualunque vista della finestra abbia il fuoco. true = preso.
  tasto(input) {
    if (!input || input.type !== 'keyDown') return false;
    const T = globalThis.SN_TASTI;
    if (T && T.comandoBarra(input)) {
      if (!input.isAutoRepeat) this.commuta('tasto', 'scorciatoia');
      return true;
    }
    if (T && T.comandoLucchettoBarra && T.comandoLucchettoBarra(input)) {
      if (!input.isAutoRepeat) this.blocca(!this.opzioni.bloccata);
      return true;
    }
    if (this.destro.tasto(input)) return true;
    if (!this.aperta) return false;
    const k = String(input.key || '');
    // L'elenco copre la pagina: l'ultimo cambio si annulla qui, non nel testo che c'è sotto.
    if (this.elenco && (input.control || input.meta) && !input.shift && !input.alt && k.toLowerCase() === 'z') { this._annulla(); return true; }
    if (k !== 'Escape') return false;
    if (this.elenco) { this.mostraElenco(false); return true; }
    if (this.riquadro) { this._lasciaRiquadro(); return true; }
    // Bloccata, l'Esc è della pagina; dalla barra presa da tastiera rende la tastiera alla pagina.
    if (this._tiene() && this.motivo !== 'tasto') return false;
    this.chiudi();
    return true;
  }

  // Input vero di una vista della finestra: conta solo quello di ciò che l'utente vede sotto la barra (l'avviso del
  // sito quando copre la scheda, sennò la scheda), la stessa regola del vuoto (#871 giro 6).
  inputDa(wc, input) {
    const sotto = this.tabs.vistaSottoIlVuoto();
    // Anche la pagina sotto i riquadri di Filo (#1509.3): fuori dalla loro cornice i gesti arrivano a lei.
    const t = this._attiva();
    const pagina = !!t && t.view && t.view.webContents === wc && this.tabs.paginaScoperta(t);
    if (wc && ((sotto && sotto.webContents === wc) || pagina)) this.inputAltrove(this.vuoto.comEra(wc, input));
  }

  inputAltrove(input) {
    if (!input) return;
    this._tasti('scheda', input);
    this.destro.input(input);
    // Il rilascio di un trascinamento dal menu arriva sempre qui: se la pagina non dice più «fine» (ha navigato, è
    // caduta), la barra non resta ferma ad aspettarla.
    if (this.trascinamento) {
      if (input.type === 'mouseUp') {
        this._ferma('trascina');
        this.timer.trascina = setTimeout(() => { this.timer.trascina = null; this._fineTrascinamento(); }, 500);
      }
      return;
    }
    if (!this.aperta) {
      // Uscendo dalla pagina il puntatore può andare dove la pagina non lo vede più (la fascia del sistema,
      // fuori dalla finestra): da lì lo guarda il main, anche arrivando di corsa.
      if (input.type === 'mouseLeave') { this._guarda(); this._puntatoreUscito(); } else if (input.type === 'mouseMove') { this._forseBordo(); this._puntatoreSullaPagina(input); }
      return;
    }
    if (input.type === 'mouseDown' && (input.button || 'left') === 'left') { this.chiudi(); return; }
    if (input.type !== 'mouseMove') return;
    // La pagina riceve il puntatore solo dove la barra non c'è: vale più di un'uscita persa per strada.
    this.dentro = false;
    // Aperta da tastiera o dalla chat, il mouse che si muove sulla pagina non la chiude.
    if (this.motivo !== 'tasto' && this.motivo !== 'chat') this._programmaUscita();
  }

  _programmaUscita() {
    if (this.timer.uscita || this.trascinamento || this._tiene() || this.elenco || this.riquadro) return;
    this.timer.uscita = setTimeout(() => {
      this.timer.uscita = null;
      if (!this.dentro && !this.trascinamento && !this.elenco && !this.riquadro) this.chiudi();
    }, this.opzioni.uscitaMs);
  }

  _ferma(nome) {
    if (this.timer[nome]) { clearTimeout(this.timer[nome]); this.timer[nome] = null; }
  }

  _haFuoco() {
    try { return !!(this.vista && this.vista.webContents.isFocused()); } catch (_) { return false; }
  }

  _restituisciTastiera() {
    try { this.tabs._tastieraAllaSchedaAttiva(); } catch (_) {}
  }

  // ── posa e stato ─────────────────────────────────────────────────────────

  posa() {
    if (!this.win || this.win.isDestroyed()) return;
    this._seguiLucchetto();
    if (this._spingi()) return;
    const vista = this._vista();
    if (!vista) return;
    const largo = this.aperta || this.timer.stringi;
    if (!largo) { this.cimaAperta = null; this._seguiCarta(); this.aggiornaNav(); return; }
    const [W, H] = this.win.getContentSize();
    // Aperta a schermo intero sotto le schede scese: quando la fila risale la barra resta dov'è, sotto il puntatore (#1343).
    const altoOra = Math.max(0, Math.round(this.alto()));
    const schermoIntero = !!this.tabs.contentFullscreen;
    const c = this.aperta ? this.cimaAperta : null;
    const ferma = !!c && c.schermoIntero && schermoIntero && altoOra < c.y;
    const y = ferma ? c.y : altoOra;
    this.cimaAperta = this.aperta && !ferma ? { y, schermoIntero } : c;
    // Bloccata accanto alla pagina non le sta sopra: niente ombra, e la vista finisce dove lei comincia.
    const w = this.elenco ? W : this.riquadro ? PANNELLO + RIQUADRO : PANNELLO + (this.spazioPagina ? 0 : OMBRA);
    vista.setBounds({ x: 0, y, width: Math.min(W, w), height: Math.max(0, H - y) });
    this._inCima();
    vista.setVisible(true);
    const sotto = this.aperta ? this.tabs.vistaSottoIlVuoto() : null;
    if (sotto) this.vuoto.segui(sotto.webContents);
    // Il layout cambia anche per lo schermo intero: la voce che lo dice va ridetta.
    this.aggiornaNav();
  }

  // Ogni scheda nuova entra in cima alle viste della finestra: la barra deve tornarle sopra, e sopra
  // l'avviso del sito pericoloso che copre la scheda (Indietro serve proprio lì) e la conferma a schermo sopra
  // la scheda (#592.6), che sta sopra gli avvisi; senza conferma gli avvisi restano l'ultima vista.
  _inCima() {
    if (!this.vista || !this.win || this.win.isDestroyed()) return;
    const cv = this.win.contentView;
    const figli = () => cv.children || [];
    const daCoprire = new Set(this.tabs.tabs.map((t) => t.view));
    const sito = this.tabs.avvisoSito && this.tabs.avvisoSito.vista;
    if (sito) daCoprire.add(sito);
    const conferme = this.tabs.conferme;
    try { if (conferme && conferme.vista && conferme.vista.getBounds().width > 0) daCoprire.add(conferme.vista); } catch (_) {}
    // La barra aperta copre l'email proposta sotto un campo che le sta accanto: è un gesto dell'utente, la proposta no.
    const proposta = this.tabs.propostaEmail;
    if (proposta && proposta.mostrata && proposta.vista) daCoprire.add(proposta.vista);
    const mia = figli().indexOf(this.vista);
    if (mia >= 0 && !figli().slice(mia + 1).some((v) => daCoprire.has(v))) return;
    if (mia >= 0) cv.removeChildView(this.vista);
    const avvisi = this.tabs.avvisi && this.tabs.avvisi.vista;
    const ultimaCoperta = figli().reduce((m, v, i) => (daCoprire.has(v) ? i : m), -1);
    const sotto = avvisi ? figli().indexOf(avvisi) : -1;
    if (sotto > ultimaCoperta) cv.addChildView(this.vista, sotto);
    else if (ultimaCoperta >= 0 && ultimaCoperta < figli().length - 1) cv.addChildView(this.vista, ultimaCoperta + 1);
    else cv.addChildView(this.vista);
  }

  disposizione(layout) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    if (!D || !D.valida(layout)) return;
    const l = D.migra(layout).layout;
    this.layout = Object.fromEntries(D.ZONE.map((z) => [z, l[z]]));
    // Le icone della barra portate in una fila del tasto destro: lì le esegue questa stessa barra (#1434.2).
    this.inFila = new Set(D.ZONE_FILA.flatMap((z) => l[z]).filter((id) => D.noto(id)));
    this._invia();
    this._seguiComputer();
  }

  // I siti e i programmi aggiunti alla home sono voci come le altre (src/main/services/barraSiti.js).
  async _leggiSiti() {
    try {
      const leggi = () => require('./services/barraSiti').leggi();
      const voci = await (this._incognito() ? require('./shim/storage').runIncognito(leggi) : leggi());
      const siti = Object.fromEntries(voci.map((v) => [`sito:${v.id}`, v]));
      if (JSON.stringify(siti) === JSON.stringify(this.siti)) return;
      this.siti = siti;
      globalThis.SN_DISPOSIZIONE_ICONE.chiamaSiti(Object.fromEntries(Object.entries(siti).map(([id, v]) => [id, v.nome])));
      this._invia();
    } catch (_) {}
  }

  // «Riapri» è spenta se non c'è niente da riaprire: la pila la si chiede, non si indovina.
  async _guardaChiuse() {
    try {
      const ci = await this.tabs.ciSonoChiuse();
      if (ci !== this.chiuse) { this.chiuse = ci; this._invia(); }
    } catch (_) {}
  }

  // La scheda è cambiata (navigazione, caricamento, schermo intero): si ridice solo se cambia qualcosa.
  aggiornaNav() {
    this.destro.aggiorna();
    const t = this._attiva();
    const dove = t ? `${t.id}|${t.url || ''}` : '';
    const cambiataPagina = dove !== this.ultimaPagina;
    const cambiataScheda = dove.split('|')[0] !== this.ultimaPagina.split('|')[0];
    this.ultimaPagina = dove;
    this._consegnaInAttesa();
    this._consegnaInCasa();
    this._forseInvito();
    for (const [id, r] of this.ricaricate) {
      const x = this.tabs.tabs.find((y) => y.id === id);
      if (x && x.loading && (x.url || '') === r.url) r.partita = true;
      else if (r.partita || !x || Date.now() > r.scade) this.ricaricate.delete(id);
    }
    if (cambiataPagina) {
      this.premute.clear();
      // Un sito che cambia indirizzo da sé non chiude l'elenco a chi lo sta guardando.
      if (this.elenco && cambiataScheda) { this.mostraElenco(false); return; }
      if (this.aperta) { this._chiediEtichette(); this._guardaChiuse(); }
    }
    const n = JSON.stringify(this._nav());
    if (n === this.ultimoNav && !cambiataPagina) return;
    this.ultimoNav = n;
    this._invia();
    this._seguiCarta();
  }

  _nav() {
    const t = this._attiva();
    return {
      scheda: !!t,
      // Ricarica gira solo per chi l'ha premuta, non per ogni pagina che si carica (#4318).
      ricarica: !!(t && t.loading && this.ricaricate.has(t.id)),
      // Sotto l'avviso del sito pericoloso la pagina non si vede: le sue azioni aspettano la conferma (regola del vuoto).
      pagina: !!t && this.tabs.paginaScoperta(t),
      azioniFerme: this._azioniFerme(t),
      interna: !!t && /^filo:\/\//i.test(t.url || '') && !/^filo:\/\/error\//i.test(t.url || ''),
      nonSalvabile: t && !/^filo:\/\/error\//i.test(t.url || '') ? globalThis.SN_URL_NAV.nonSiSalvaPerDopo(t.url) : '',
      indietro: !!(t && t.canBack),
      avanti: !!(t && t.canFwd),
      schermoIntero: !!this.tabs.contentFullscreen,
      aiuto: this._aiuto(t),
      risposta: !!t && RisposteInAttesa.inAttesa(t),
      inCorso: { registra: require('./registrazione').inCorso(), detta: !!(t && t.aiuto && t.aiuto.detta) },
      tastiera: require('./tastieraSchermo').aperta(this.win),
    };
  }

  // L'icona Aiuto (#1432) da quello che la scheda davanti riferisce del suo pannello. `spenta` dove la voce «Aiuto» del
  // tasto destro non c'è; sotto l'avviso del sito il clic è la domanda a Filo su quel sito, come dalla scorciatoia.
  _aiuto(t) {
    if (!t) return { spenta: 'pagina' };
    const a = t.aiuto;
    if (!this.tabs.paginaScoperta(t)) return { pannello: 'chiuso', spenta: a && a.spento === 'aiuto' ? 'aiuto' : '' };
    // Nessuna notizia dalla pagina: si sta ancora caricando, o Filo lì dentro non c'è (il visore PDF).
    if (!a) return t.loading ? { pannello: 'chiuso' } : { spenta: 'pagina' };
    if (a.spento) return { spenta: a.spento };
    return { pannello: a.pannello, voce: a.voce, risposta: RisposteInAttesa.inAttesa(t, 'aiuto') };
  }

  // La stessa notizia dell'Aiuto: Filo spento sul sito, o nessun Filo dentro la pagina (il visore PDF). Su una pagina
  // ancora in arrivo le azioni restano accese, e il clic aspetta che Filo ci sia (_consegnaInAttesa).
  _azioniFerme(t) {
    if (!t) return 'pagina';
    const a = t.aiuto;
    if (!a) return t.loading ? '' : 'pagina';
    return a.spento === 'sito' || a.spento === 'pagina' ? a.spento : '';
  }

  // Perché l'azione `id` sulla pagina non può partire adesso ('' se può): la regola unica per l'icona e per il clic.
  _motivoAzione(id, nav) {
    if (nav.azioniFerme) return nav.azioniFerme;
    if (nav.interna && AZIONI_CON_INDIRIZZO.has(id)) return 'interna';
    return id === 'saveForLater' ? nav.nonSalvabile || '' : '';
  }

  _attiva() {
    return this.tabs.tabs.find((t) => t.id === this.tabs.activeId) || null;
  }

  // Le voci che si vedono nella barra, e tutte quelle che si possono usare da qui (barra ed elenco).
  _inVista() { return this.layout ? [...this.layout.bar, ...this.layout.basso] : []; }
  _inBarra() { return this.layout ? [...this._inVista(), ...this.layout.secondary] : []; }

  // Tema e profilo li tiene la shell, come per gli avvisi: qui arrivano già calcolati.
  dallaShell(dati) {
    const vars = {};
    const v = dati && dati.tema;
    if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) if (NOME_VAR.test(k) && typeof val === 'string') vars[k] = val;
    }
    this.tema = vars;
    const a = dati && dati.account;
    this.account = a && typeof a === 'object'
      ? { dentro: a.dentro === true, foto: testo(a.foto).slice(0, 2048), etichetta: testo(a.etichetta).slice(0, 200) }
      : null;
    this._invia();
  }

  _owner() {
    try { return !!require('./auth/google-auth').isAdmin(); } catch (_) { return false; }
  }

  _stato() {
    const T = globalThis.SN_TASTI;
    return {
      aperta: this.aperta,
      tastiera: this.motivo === 'tasto',
      incognito: this._incognito(),
      icone: this._icone(),
      elenco: this.elenco ? this._gruppi() : null,
      riquadro: this.riquadro ? { ...this.riquadro, voce: this._trovaIcona(this.riquadro.quale) } : null,
      tema: this.tema,
      tasto: T ? T.etichettaBarra() : 'Ctrl+Shift+B',
      bordo: this.bordo,
      mira: this.mira,
      trascinamento: this.trascinamento ? this.trascinamento.id : '',
      invito: this.invito,
      // Una risposta di Filo da leggere nella scheda davanti (#1432): la carta resta fuori da sola.
      risposta: this._nav().risposta,
      carta: this._cartaAmmessa(),
      bloccata: !!this.opzioni.bloccata,
      spinge: this.spazioPagina > 0,
      tastoLucchetto: T && T.etichettaLucchettoBarra ? T.etichettaLucchettoBarra() : '',
      opzioni: { spinta: this.opzioni.spinta, sporge: this.opzioni.sporge, da: this.opzioni.da },
    };
  }

  _invia(extra = {}) {
    if (!this.pronta || !this.vista || this.vista.webContents.isDestroyed()) return;
    try { this.vista.webContents.send('barra:stato', { ...this._stato(), ...extra }); } catch (_) {}
  }

  // Un avviso d'errore in questa finestra: se l'ultima icona premuta è della barra, si scuote.
  errore() {
    if (!this.pronta || !this.vista || this.vista.webContents.isDestroyed()) return;
    try { this.vista.webContents.send('barra:errore'); } catch (_) {}
  }

  // ── azioni ──────────────────────────────────────────────────────────────

  // `daAltro`: scelta nell'elenco del «+», per i contatori (#1471). `y`: dov'è la voce, per ciò che le si apre accanto.
  // `via` 'fila': premuta nella fila del tasto destro della scheda davanti, dove sta un'icona della finestra (#1434.2);
  // lì è spenta come nella barra, e non conta come una scelta fatta nella barra. 'scorciatoia': la sua combinazione di
  // tasti (#2556), ovunque stia l'icona. Torna false se adesso non si può fare.
  esegui(id, { daAltro = false, via = 'barra', y = 0 } = {}) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const d = D && D.noto(id) ? D.descrizione(id) : null;
    const daiTasti = via === 'scorciatoia';
    const dallaFila = via === 'fila' || daiTasti;
    if (!d || !this.layout) return false;
    if (!(dallaFila ? d.tipo === 'finestra' && (daiTasti || (this.inFila && this.inFila.has(id))) : this._inBarra().includes(id) || this.siti[id])) return false;
    const it = this._trovaIcona(id);
    if (!it || (dallaFila && it.spenta)) return false;
    if (!dallaFila) {
      if (daAltro) this._contaGesto('altro_del_menu', { icona: id });
      this._lettura().clic(id);
      this._esito('azione');
      this._sceltaRicerca(this._icone().findIndex((i) => i.id === id) + 1);
    }
    const strada = daiTasti ? 'scorciatoia' : dallaFila ? 'tasto_destro_riga' : 'barra';
    const tabs = this.tabs;
    const attiva = this._attiva();
    const incognito = this._incognito();
    if (daAltro) this.mostraElenco(false);
    if (d.tipo === 'aiuto') { this._passoAiuto(attiva); return; }
    if (d.tipo === 'pagina') { this.eseguiSullaPagina(id); return; }
    if (d.stato) { this._eseguiStato(id); return; }
    const pagina = d.url || PAGINA_DELL_ICONA[id];
    const daTastiera = !dallaFila && this.motivo === 'tasto';
    const fai = () => {
      switch (id) {
        case 'back': tabs.navigaCronologia('indietro'); break;
        case 'forward': tabs.navigaCronologia('avanti'); break;
        case 'reload':
          if (!attiva) break;
          this.ricaricate.set(attiva.id, { url: attiva.url || '', partita: false, scade: Date.now() + RICARICA_MS });
          tabs.reload(attiva.id);
          break;
        case 'home':
          if (attiva) tabs.navigate(attiva.id, 'filo://newtab/');
          else tabs.openTab('filo://newtab/');
          break;
        case 'closeTab': if (attiva) tabs.closeTab(attiva.id, { via: strada }); break;
        case 'riapri': tabs.riapriChiusa().catch(() => {}).then(() => this._guardaChiuse()); break;
        case 'fullscreen': tabs.toggleContentFullscreen(); break;
        case 'incognito': try { require('./window').createIncognitoWindow(); } catch (_) {} break;
        case 'registra': require('./registrazione').attiva(this.win, { via: strada }); break;
        case 'tastiera': require('./tastieraSchermo').comanda(this.win, { via: strada }).catch(() => {}); break;
        case 'detta': this._detta(attiva); break;
        case 'file': this._apriInCasa(id); break;
        // In pausa la bacheca resta come elenco delle proprie segnalazioni.
        case 'bacheca': tabs.openTab(InPausa.aperti().bacheca ? pagina : globalThis.SN_APP_DI_FILO.segnalazioni.url); break;
        default:
          if (MENU_DELLA_SHELL[id]) { this._menuDellaShell(MENU_DELLA_SHELL[id], y); break; }
          if (!pagina) return false;
          tabs.openTab(pagina);
      }
      return true;
    };
    const azione = globalThis.SN_CONTATORI && globalThis.SN_CONTATORI.AZIONE_DI_ICONA[id];
    // Le strade (#1468): indietro e avanti contano anche nella cronologia, un'icona che apre una pagina anche fra le pagine;
    // la chiusura la conta la scheda che si chiude, dalla sua via.
    if (id === 'back' || id === 'forward') Strade.misura('cronologia', id === 'back' ? 'indietro' : 'avanti', strada, { incognito });
    else if (id !== 'closeTab') Strade.misura('azione', id, strada, { incognito });
    if (pagina && !dallaFila) Strade.misura('pagina', pagina, 'barra', { finestra: tabs, incognito });
    const fatto = azione ? AzioniContate.azione(azione, fai, { incognito: !!this.win._filoIncognito }) : fai();
    if (!fatto) return;
    // Da tastiera si torna a chi scriveva; col mouse la barra resta finché il puntatore ci sta sopra.
    if (daTastiera) this.chiudi();
  }

  // Le voci che leggono il computer e i siti dell'utente: il riquadro accanto, l'app nella home, o il sito.
  _eseguiStato(id) {
    const s = this.siti[id];
    if (s) {
      if (s.tipo === 'app') {
        require('./services/barraSiti').avvia(s.id).then((r) => {
          if (r && !r.ok) this.win.webContents.send('shell:toast', { text: r.error, opts: { type: 'error', tipo: 'voce_della_barra_ferma' } });
        }).catch(() => {});
      } else this.tabs.openTab(s.url);
    } else if (id === 'volume' || id === 'bluetooth') this._commutaRiquadro(id);
    else this._apriInCasa(id);
  }

  _menuDellaShell(command, y) {
    if (!this.vista) return;
    const b = this.vista.getBounds();
    try { this.win.webContents.send('shell:trigger-button', { command, anchor: { x: b.x + PANNELLO + 6, y: b.y + numero(y, 0, 10000) } }); } catch (_) {}
  }

  // Un'icona della pagina (cattura, trascrivi…), dalla barra o da una lettera del doppio Ctrl (#2377), che non chiede
  // all'icona di stare nella barra. `via`: la strada contata.
  eseguiSullaPagina(id, { via = 'barra' } = {}) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const d = D && D.noto(id) ? D.ICONE[id] : null;
    const attiva = this._attiva();
    const nav = this._nav();
    if (!d || d.tipo !== 'pagina' || !attiva || !nav.pagina || this._motivoAzione(id, nav)) return false;
    Strade.misura('azione', id, via, { incognito: this._incognito() });
    this.premute.set(id, true);
    this.chiudi();
    this._restituisciTastiera();
    this.comandoInAttesa = { tabId: attiva.id, url: attiva.url || '', iconId: id, scade: Date.now() + ATTESA_DELLA_PAGINA_MS };
    this._consegnaInAttesa();
    return true;
  }

  // Un'azione premuta su una pagina in arrivo aspetta che Filo ci sia dentro: mandata prima nessuno l'ascolterebbe.
  // Vale per la scheda e l'indirizzo su cui si è premuto, finché restano davanti.
  _consegnaInAttesa() {
    const c = this.comandoInAttesa;
    if (!c) return;
    const t = this._attiva();
    if (!t || t.id !== c.tabId || (t.url || '') !== c.url || Date.now() > c.scade) { this.comandoInAttesa = null; return; }
    if (!t.aiuto) return;
    this.comandoInAttesa = null;
    const nav = this._nav();
    if (!nav.pagina || this._motivoAzione(c.iconId, nav)) return;
    // Un gesto sull'interfaccia di Filo, come la voce di un menu: vale per gli appunti di Filo, non apre niente alla pagina.
    try { require('./services/permessiPagine').gestoDiFilo(t.view.webContents); } catch (_) {}
    const tipo = globalThis.SN_MSG?.MSG?.TOP_FRAME_COMMAND || 'top_frame_command';
    try { t.view.webContents.mainFrame.send('filo:broadcast', { type: tipo, iconId: c.iconId, daBarra: true }); } catch (_) {}
  }

  // Col mouse la barra resta aperta: il secondo clic, senza spostarsi, detta. La pagina decide dal suo stato vero, e
  // la consegna aspetta i suoi pezzi di Filo se si sta ancora caricando.
  _passoAiuto(attiva) {
    if (!attiva) return;
    const a = this._aiuto(attiva);
    if (a.spenta) return;
    const daTastiera = this.motivo === 'tasto';
    const scoperta = this.tabs.paginaScoperta(attiva);
    Strade.misura('azione', 'help', 'barra', { incognito: this._incognito() });
    Strade.misura('aiuto', scoperta ? 'barra' : 'avviso_sito', { incognito: this._incognito() });
    if (!scoperta) {
      require('./services/interruttoreAiuto').seAcceso(this.win, () => this.tabs._sbScelta(attiva, 'chiedi'));
      if (daTastiera) this.chiudi();
      return;
    }
    this._comandoAllaPagina(attiva, 'aiuto-dalla-barra');
    if (daTastiera) this.chiudi();
  }

  // Detta nel campo col cursore; senza un campo la pagina apre l'Aiuto e detta lì. Premuta di nuovo ferma.
  _detta(attiva) { if (attiva && this.tabs.paginaScoperta(attiva)) this._comandoAllaPagina(attiva, 'detta-dalla-barra'); }

  // Il clic sull'icona è un gesto sull'interfaccia di Filo per questa scheda: senza, il microfono che la pagina apre
  // nello strato si rifiuta (#2989), perché il clic è nella barra e non nella pagina. Alla pagina non dà niente.
  _comandoAllaPagina(attiva, command) {
    this._restituisciTastiera();
    require('./services/permessiPagine').gestoSulloStrato(attiva.view && attiva.view.webContents);
    try { attiva.view.webContents.send('shortcut:triggered', { command }); } catch (_) {}
  }

  // Un gesto della persona (via `interfaccia`), e in incognito resta all'incognito, come dalle Preferenze aperte lì.
  // `prov` null: la scrittura entra nel registro dei cambi di chi chiama (una chat).
  _scriviOpzioni(parziale, prov = { via: 'interfaccia', dove: 'barra' }) {
    try {
      const { applySettingsUpdate } = require('./services/handlers');
      const aggiorna = () => applySettingsUpdate({ barraLaterale: parziale });
      const scrivi = () => (prov ? require('./services/registroCambi').con(prov, aggiorna) : aggiorna());
      return Promise.resolve(this._incognito() ? require('./shim/storage').runIncognito(scrivi) : scrivi()).catch(() => {});
    } catch (_) { return Promise.resolve(); }
  }

  _mostraSuggerimento(dati) {
    const t = testo(dati && dati.testo).slice(0, 300);
    // L'etichetta è della barra aperta: chiusa, la vista si stringe sotto il puntatore senza dirgli che è uscito,
    // e un'etichetta arrivata in ritardo resterebbe sopra la pagina (#1201).
    if (!t || !this.aperta || !this.vista || !this.win || this.win.isDestroyed()) {
      // Il puntatore ha lasciato l'icona: il nome letto non è diventato un clic. Premuta, invece, il clic arriva dopo.
      if (dati && dati.lasciato === true) this._lettura().via();
      this._nascondiSuggerimento();
      return;
    }
    const b = this.vista.getBounds();
    this.suggerimento = true;
    try { require('./popup-tooltip').showTooltip(this.win, t, b.x + numero(dati.x, 0, 10000), b.y + numero(dati.y, 0, 10000)); } catch (_) {}
    if (dati.ridetto !== true) this._lettura().mostrato(testo(dati.id), 'barra');
  }

  _nascondiSuggerimento() {
    if (!this.suggerimento) return;
    this.suggerimento = false;
    try { require('./popup-tooltip').hideTooltip(); } catch (_) {}
  }

  // ── la vista ─────────────────────────────────────────────────────────────

  _messaggio(canale, dati) {
    const d = dati && typeof dati === 'object' ? dati : {};
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    switch (canale) {
      case 'barra:pronta': this.pronta = true; this._invia(); this._seguiCarta(); break;
      // `spinta`: la sosta sulla carta, che si richiude se il puntatore se ne va senza entrare.
      case 'barra:apri': if (!this.aperta) this.apri(d.spinta === true ? 'spinta' : 'clic'); break;
      case 'barra:carta': this._cartaDetta(d.fuori); break;
      case 'barra:chiudi': this.chiudi(); break;
      case 'barra:elenco': this.mostraElenco(d.aperto === true); break;
      case 'barra:riquadro': this._chiudiRiquadro(); break;
      case 'barra:comando': this._comando(d); break;
      case 'barra:app': if (D && D.noto(testo(d.id))) this._apriInCasa(testo(d.id)); break;
      case 'barra:lucchetto': this._esito('sistema'); this.dentro = true; this.blocca(!this.opzioni.bloccata); break;
      case 'barra:dentro':
        this.dentro = true;
        this._ferma('uscita');
        this._ferma('fine');
        if (this.motivo === 'tasto' && !this._haFuoco()) this.motivo = this._tiene() ? 'bloccata' : 'clic';
        break;
      case 'barra:fuori':
        this.dentro = false;
        this._lettura().via();
        this._nascondiSuggerimento();
        if (this.aperta && (this.motivo !== 'tasto' || !this._haFuoco())) this._programmaUscita();
        break;
      case 'barra:azione': this.esegui(testo(d.id), { daAltro: d.daAltro === true, y: numero(d.y, 0, 10000) }); break;
      case 'barra:menu': this._menu(d).catch(() => {}); break;
      case 'barra:suggerimento': this._mostraSuggerimento(d); break;
      case 'barra:posa': {
        const id = testo(d.id);
        const target = testo(d.target) || 'bar';
        if (!D || !D.noto(id) || !D.ZONE.includes(target)) break;
        const beforeId = d.beforeId && D.noto(testo(d.beforeId)) ? testo(d.beforeId) : null;
        this._esito('azione');
        this._posa({ id, target, beforeId }, { origine: 'icona_barra' });
        break;
      }
      // Un'icona presa nella barra e lasciata andare (Esc, gesto interrotto): un trascinamento finito nel vuoto (#1471).
      case 'barra:annullato':
        if (D && D.noto(testo(d.id))) this._contaGesto('trascinamento', { da: 'icona_barra', a: 'nessuna', esito: 'annullato' });
        break;
      case 'barra:misure': this._leggiMisure(d.icone); break;
      case 'barra:trascina-fuori': this._fuori(d); break;
      case 'barra:inoltra': this.vuoto.inoltra(d); break;
      // #1623 — un'immagine lasciata sulla barra va alla chat della scheda davanti.
      case 'barra:rilascio': RilascioNellaChat.consegna(this.win, d.voci).catch(() => {}); break;
      case 'barra:chiedi': this._chiediEtichette(); break;
      default: break;
    }
  }

  _vista() {
    if (this.vista && !this.vista.webContents.isDestroyed()) return this.vista;
    if (!this.win || this.win.isDestroyed()) return null;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'barra-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    vista.setBackgroundColor('#00000000');
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    // Già nella finestra, nascosta: chi le sta sotto (il menu del tasto destro) la conosce anche prima che si apra.
    vista.setVisible(false);
    this.win.contentView.addChildView(vista);
    this.vista = vista;
    this.pronta = false;
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    // Il fuoco è della barra solo quando la si apre da tastiera: un clic lo rende a chi scriveva.
    wc.on('focus', () => setTimeout(() => { if (this.motivo !== 'tasto') this._restituisciTastiera(); }, 0));
    wc.on('before-input-event', (event, input) => {
      if (this.tasto(input)) { event.preventDefault(); return; }
      // I tasti del browser valgono anche col fuoco qui, sulla scheda attiva; poi la tastiera torna a lei.
      const attiva = this._attiva();
      if (attiva && typeof this.tabs.tastoDelBrowser === 'function' && this.tabs.tastoDelBrowser(input, attiva)) {
        event.preventDefault();
        this.chiudi();
        return;
      }
      // Cmd+freccia su Mac vale qui come Cmd+[ (#685.1): naviga se nella barra non si scrive.
      const verso = input.type === 'keyDown' && globalThis.SN_TASTI?.comandoNavigazioneFuoriDalCampo?.(input);
      if (attiva && verso && typeof this.tabs._navigaSeNonScrive === 'function') {
        this.tabs._navigaSeNonScrive(wc, verso, attiva.id).then((fatto) => { if (fatto) this.chiudi(); }, () => {});
      }
    });
    collegaScorciatoie(wc, this.win);
    wc.on('ipc-message', (_e, canale, dati) => this._messaggio(canale, dati));
    wc.on('render-process-gone', () => this._butta({ rinasci: true }));
    wc.loadURL('filo://shell/barra.html' + (this._incognito() ? '?incognito=1' : ''));
    return vista;
  }

  _butta({ rinasci = false } = {}) {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    for (const k of Object.keys(this.timer)) this._ferma(k);
    this._nascondiSuggerimento();
    if (vista) {
      try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
      try { if (!vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
    }
    this.aperta = false;
    this.elenco = false;
    this.riquadro = null;
    this.invito = false;
    this.cartaFuori = false;
    this.motivo = null;
    this.apertura = null;
    this.teneva = false;
    clearInterval(this.richiamoComputer);
    this.richiamoComputer = null;
    if (this.spazioPagina) { this.spazioPagina = 0; try { if (this.win && !this.win.isDestroyed()) this.tabs.layout(); } catch (_) {} }
    if (rinasci && this.win && !this.win.isDestroyed()) setTimeout(() => this.posa(), 0);
  }
}

Object.assign(BarraLaterale.prototype, carta, require('./barra/voci'),require('./barra/menu'), require('./barra/trascina'), require('./barra/sistema'));

module.exports = { BarraLaterale, PANNELLO, COMANDI_CHAT, ATTESA_STACCATA_MS, staccataDalBordo };
