// Barra laterale dal bordo sinistro (#871), una per finestra: una vista sopra la scheda, stretta
// quanto la striscia d'indizio da chiusa e quanto il pannello da aperta. Un sito non ci arriva.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

const path = require('node:path');
const { collegaScorciatoie } = require('./shortcuts');
const { VuotoDellaVista } = require('./vuotoDellaVista');
const Layout = require('./services/layoutIcone');
const Registro = require('./services/registroCambi');
const RedteamGate = require('./services/redteamGate');
const AzioniContate = require('./services/azioniContate');
const Strade = require('./services/contatoriStrade');
const { tastoPremuto } = require('./tastoDelMouse');
const RisposteInAttesa = require('./risposteInAttesa');
const RilascioNellaChat = require('./rilascioNellaChat');
const { BordoDestro } = require('./bordoDestro');

const STRISCIA = 4;
const PANNELLO = 56;
const OMBRA = 16;
// Il tempo dell'animazione di chiusura (barra.css): prima la vista resta larga, o il pannello sparisce di colpo.
const CHIUSURA_MS = 220;
// A finestra non massimizzata i primi pixel dentro il bordo li prende il sistema per ridimensionare una finestra
// senza cornice (Electron, FramelessView): lì la vista non riceve niente. La sosta la guarda il main, e la parte
// viva della striscia (clic, tasto destro) comincia dopo la fascia.
const BORDO = 5;
const VICINO = 24;
const SONDA_MS = 50;
// Col puntatore fuori dalla pagina (fila delle schede, fuori dalla finestra) si guarda più di rado.
const SONDA_LONTANO_MS = 150;
// Dopo un ridimensionamento o uno spostamento della finestra il bordo non spinge: era il sistema al lavoro.
const QUIETE_MS = 600;
// Dopo un trascinamento dal menu la barra resta un attimo, per vedere dove è finita l'icona.
const DOPO_POSA_MS = 900;
// A finestra staccata dal bordo dello schermo la fascia è la presa per ridimensionarla (#1292): chi ci si ferma
// la sta prendendo, e la spinta aspetta di più. Contro il bordo dello schermo resta l'attesa scelta.
const ATTESA_STACCATA_MS = 450;
// Le pagine elencate dal tasto destro su Indietro e Avanti; le altre si contano in fondo, non spariscono.
const PAGINE_NEL_MENU = 15;

const FISSE = new Set(['history', 'apps', 'redteam', 'settings', 'account']);
const MENU_DELLA_SHELL = new Set(['apps', 'settings', 'account']);
const PAGINE_FISSE = {
  // Il quaderno delle memorie ha preso il posto della Cronologia (#872): il comando tiene il suo nome per le disposizioni salvate.
  history: 'filo://quaderno/quaderno.html',
  redteam: 'filo://redteam/redteam.html',
};
const NOME_VAR = /^--[a-z][a-z0-9-]*$/;
const FASI_FUORI = new Set(['muovi', 'rilascia', 'annulla']);
// Le icone che un'azione della pagina può cambiare (lo stesso bottone traduce o riporta all'originale).
const ICONE_DELLA_PAGINA = { translate: new Set(['translate', 'showOriginal']) };
// Perché l'icona Aiuto è spenta, nel suggerimento: chiavi i18n per i motivi che la pagina riferisce.
const MOTIVI_AIUTO_SPENTO = { aiuto: 'aiuto_spento_barra', sito: 'aiuto_spento_sito', pagina: 'aiuto_spento_pagina' };
// Le azioni sulla pagina le esegue Filo dentro la pagina: dove non c'è si spengono dicendo perché (#1343 r1).
const MOTIVI_AZIONI_SPENTE = { sito: 'aiuto_spento_sito', pagina: 'azioni_spente_pagina', interna: 'azioni_spente_interna', non_web: 'azioni_spente_non_web' };
// Quelle che portano via l'indirizzo della pagina: una pagina di Filo (tranne l'errore, che sta per il sito) non ne ha uno.
const AZIONI_CON_INDIRIZZO = new Set(['share', 'qrCode', 'saveForLater']);
// Quanto un'azione premuta su una pagina in arrivo aspetta che Filo ci sia dentro: oltre, il clic è vecchio.
const ATTESA_DELLA_PAGINA_MS = 20_000;
// Le icone che aprono una pagina di Filo, per le strade delle pagine (#1468).
const PAGINA_DELL_ICONA = {
  openOptions: 'filo://options/options.html', editorApp: 'filo://editor/editor.html', feedbackApp: 'filo://manage/manage.html',
  home: 'filo://newtab/', newTab: 'filo://newtab/',
};
// I comandi della barra che mandano le chat (COMANDO_FINESTRA della home, l'azione «shell» dell'Aiuto), e cosa fanno.
const COMANDI_CHAT = Object.freeze({ sidebar: 'apri', sidebar_close: 'chiudi', sidebar_lock: 'blocca', sidebar_unlock: 'sblocca' });
const PAGINE_DAL_MENU = {
  ai: 'filo://history/history.html',
  preferenze: 'filo://preferences/preferences.html',
  regola: 'filo://preferences/preferences.html#sec-barra',
};

// Staccata: subito a sinistra del suo bordo, all'altezza del puntatore, c'è ancora uno schermo dove il puntatore va.
function staccataDalBordo(xBordo, y, schermi) {
  const x = xBordo - 1;
  return (Array.isArray(schermi) ? schermi : []).some((d) => {
    const b = d && d.bounds;
    return !!b && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
  });
}

const numero = (v, min = -10000, max = 10000) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));
const opzioniDi = (v) => (globalThis.SN_CONST && globalThis.SN_CONST.opzioniBarraLaterale
  ? globalThis.SN_CONST.opzioniBarraLaterale(v)
  : { spinta: true, attesaMs: 250, uscitaMs: 400, striscia: true, bloccata: false });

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
    // Un'icona trascinata dalla fila del tasto destro verso la barra (#1434): dove cadrebbe, e le misure per saperlo.
    this.misure = [];
    this.mira = null;
    this.trascinamento = null;
    this.timer = { uscita: null, stringi: null, fine: null, sonda: null, trascina: null };
    this.ultimoNav = '';
    this.opzioni = opzioniDi(null);
    this.bordo = false;
    this.bordoDal = 0;
    this.tasti = { scheda: false, shell: false };
    this.puntoFermo = null;
    this.quieteFino = 0;
    this.ultimaSonda = 0;
    this.etichettePagina = null;
    this.comandoInAttesa = null;
    this.ultimaPagina = '';
    this.strisciaPx = STRISCIA;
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
    // Il Red Team in pausa (#896) compare in fondo alla barra solo a chi lo vede, e sparisce senza riavviare.
    this._smettiRedteam = RedteamGate.suCambio(() => this._invia());
    if (win && typeof win.once === 'function') win.once('closed', () => { this._smettiRedteam(); this._butta(); });
    if (win && typeof win.on === 'function') {
      const quiete = () => { this.quieteFino = Date.now() + QUIETE_MS; this.puntoFermo = this._punto(); this._segnaBordo(false); this._guarda(); };
      for (const ev of ['will-resize', 'resize', 'move']) win.on(ev, quiete);
      for (const ev of ['focus', 'show', 'restore']) win.on(ev, () => this._guarda());
      for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore']) win.on(ev, () => this.posa());
    }
    // La fila delle schede: chi trascina una scheda fino al bordo tiene premuto un tasto lì, non nella pagina.
    const shell = win && win.webContents;
    if (shell && typeof shell.on === 'function') shell.on('input-event', (_e, input) => this._inputDellaShell(input));
    Layout.leggi({ incognito: this._incognito() }).then((l) => this.disposizione(l)).catch(() => {});
    try {
      const letta = globalThis.SN_STORAGE?.getSettings?.();
      if (letta && typeof letta.then === 'function') {
        letta.then((st) => { this.impostazioni(st && st.barraLaterale); this.destro.impostazioni(st && st.pannelloDestro); }).catch(() => {});
      }
    } catch (_) {}
  }

  // Preferenze → Avanzate, la chat e il tasto destro sulla striscia: tutte le scritture passano da applySettingsUpdate.
  impostazioni(v) {
    this.opzioni = opzioniDi(v);
    if (!this.opzioni.spinta) { this._ferma('sonda'); this._segnaBordo(false); } else this._guarda();
    this._seguiLucchetto();
    this._invia();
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
    if (!giaAperta) this._apertaRicerca();
    // Il perché dell'apertura, per i contatori (#1471): resta quello del primo gesto anche se poi ne arriva un altro.
    if (!giaAperta) this.apertura = { motivo, t0: Date.now(), esito: '' };
    // Bloccata resta aperta qualunque gesto l'abbia aperta: solo la tastiera tiene il suo motivo, per il fuoco.
    const come = this._tiene() && motivo !== 'tasto' ? 'bloccata' : motivo;
    if (!giaAperta || come === 'tasto') this.motivo = come;
    if (!giaAperta) this.dentro = false;
    if (!this._spingi()) this.posa();
    this._invia({ fuoco: come === 'tasto' });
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
    this._nascondiSuggerimento();
    this._spingi();
    this._invia();
    this._ferma('stringi');
    this.timer.stringi = setTimeout(() => { this.timer.stringi = null; if (!this.aperta) this.posa(); }, require('./movimento').ms(CHIUSURA_MS));
    if (avevaFuoco) this._restituisciTastiera();
    // Chiusa col puntatore fermo sul bordo (scorciatoia, Esc): si riapre solo se il puntatore si muove.
    this.puntoFermo = this._punto();
    this._ferma('sonda');
    this._guarda();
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

  // Le voci fisse stanno sotto le icone, in quest'ordine (src/renderer/barra.js); il red-team solo se si vede.
  _posizioneFissa(comando) {
    const fisse = ['history', 'apps', 'redteam', 'account', 'settings'].filter((c) => c !== 'redteam' || RedteamGate.visibile());
    const i = fisse.indexOf(comando);
    return i < 0 ? 0 : this._icone().length + i + 1;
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
    if (this.aperta && String(input.key || '') === 'Escape') {
      // Bloccata, l'Esc è della pagina; dalla barra presa da tastiera rende la tastiera alla pagina.
      if (this._tiene() && this.motivo !== 'tasto') return false;
      this.chiudi();
      return true;
    }
    return false;
  }

  // Input vero di una vista della finestra: conta solo quello di ciò che l'utente vede sotto la barra (l'avviso del
  // sito quando copre la scheda, sennò la scheda), la stessa regola del vuoto (#871 giro 6).
  inputDa(wc, input) {
    const sotto = this.tabs.vistaSottoIlVuoto();
    // Anche la pagina sotto i riquadri di Filo (#1509.3): fuori dalla loro cornice i gesti arrivano a lei.
    const t = this._attiva();
    const pagina = !!t && t.view && t.view.webContents === wc && this.tabs.paginaScoperta(t);
    if (wc && ((sotto && sotto.webContents === wc) || pagina)) this.inputAltrove(input);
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
      if (input.type === 'mouseLeave') this._guarda();
      else if (input.type === 'mouseMove') this._forseBordo();
    }
    if (!this.aperta) return;
    if (input.type === 'mouseDown' && (input.button || 'left') === 'left') { this.chiudi(); return; }
    if (input.type !== 'mouseMove') return;
    // La pagina riceve il puntatore solo dove la barra non c'è: vale più di un'uscita persa per strada.
    this.dentro = false;
    // Aperta da tastiera o dalla chat, il mouse che si muove sulla pagina non la chiude.
    if (this.motivo !== 'tasto' && this.motivo !== 'chat') this._programmaUscita();
  }

  _programmaUscita() {
    if (this.timer.uscita || this.trascinamento || this._tiene()) return;
    this.timer.uscita = setTimeout(() => {
      this.timer.uscita = null;
      if (!this.dentro && !this.trascinamento) this.chiudi();
    }, this.opzioni.uscitaMs);
  }

  // ── il bordo che la vista non vede ───────────────────────────────────────
  // Finché il puntatore non è dentro la pagina lontano dal bordo, il main lo guarda da sé: chi ci arriva di
  // corsa, o rientra da fuori della finestra, nella pagina non lascia traccia.

  // Dalla pagina: il puntatore si muove, forse verso il bordo.
  _forseBordo() {
    if (this.timer.sonda) return;
    const ora = Date.now();
    if (ora - this.ultimaSonda < 40) return;
    this.ultimaSonda = ora;
    if (this._dovePuntatore() !== 'lontano') this._guarda();
  }

  // Il puntatore potrebbe essere fuori dalla pagina: la guardia parte, e si ferma da sola quando ci rientra.
  _guarda() {
    if (this.aperta || this.timer.sonda || !this.opzioni.spinta || !this._guardabile()) return;
    this._sonda(0);
  }

  _guardabile() {
    return !!(this.win && !this.win.isDestroyed() && this.win.isVisible() && !this.win.isMinimized());
  }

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
  }

  // Solo dove la fascia è del sistema (finestra non massimizzata): lì si ridimensiona.
  _attesaSulBordo(punto) {
    const base = this.opzioni.attesaMs;
    if (!punto || this._larghezzaChiusa() === STRISCIA) return base;
    try {
      const cb = this.win.getContentBounds();
      return staccataDalBordo(cb.x, punto.y, require('electron').screen.getAllDisplays()) ? base + ATTESA_STACCATA_MS : base;
    } catch (_) { return base; }
  }

  // Dopo un rilascio o una chiusura il bordo conta solo quando il puntatore si muove: chi finisce lì una
  // selezione o il trascinamento di una scheda, o chiude la barra col puntatore sul bordo, non sta spingendo.
  _mosso(p) {
    const f = this.puntoFermo;
    if (!f || !p) return true;
    if (p.x === f.x && p.y === f.y) return false;
    this.puntoFermo = null;
    return true;
  }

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
  }

  _inputDellaShell(input) {
    if (!input) return;
    this._tasti('shell', input);
    // Dalla fila delle schede il puntatore scende lungo il bordo senza passare dalla pagina.
    if (input.type === 'mouseMove' || input.type === 'mouseLeave') this._guarda();
    this.destro.inputDellaShell(input);
  }

  _punto() {
    try { return require('electron').screen.getCursorScreenPoint(); } catch (_) { return null; }
  }

  _dovePuntatore() { return this._puntatore().dove; }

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
  }

  _segnaBordo(v) {
    if (!v) this.bordoDal = 0;
    if (this.bordo === !!v) return;
    this.bordo = !!v;
    this._invia();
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
    const [, H] = this.win.getContentSize();
    // Aperta a schermo intero sotto le schede scese: quando la fila risale la barra resta dov'è, sotto il puntatore (#1343).
    const altoOra = Math.max(0, Math.round(this.alto()));
    const schermoIntero = !!this.tabs.contentFullscreen;
    const c = this.aperta ? this.cimaAperta : null;
    const ferma = !!c && c.schermoIntero && schermoIntero && altoOra < c.y;
    const y = ferma ? c.y : altoOra;
    this.cimaAperta = this.aperta && !ferma ? { y, schermoIntero } : c;
    const largo = this.aperta || this.timer.stringi;
    const chiusa = this._larghezzaChiusa();
    // Bloccata accanto alla pagina non le sta sopra: niente ombra, e la vista finisce dove lei comincia.
    const w = largo ? PANNELLO + (this.spazioPagina ? 0 : OMBRA) : chiusa;
    vista.setBounds({ x: 0, y, width: w, height: Math.max(0, H - y) });
    this._inCima();
    vista.setVisible(true);
    const sotto = this.aperta ? this.tabs.vistaSottoIlVuoto() : null;
    if (sotto) this.vuoto.segui(sotto.webContents);
    if (chiusa !== this.strisciaPx) { this.strisciaPx = chiusa; this._invia(); }
    // Il layout cambia anche per lo schermo intero: la voce che lo dice va ridetta.
    this.aggiornaNav();
  }

  // Dove il sistema si prende la fascia del bordo, la striscia chiusa è larga anche oltre: lì si clicca.
  _larghezzaChiusa() {
    let fascia = false;
    try { fascia = !this.tabs.contentFullscreen && !this.win.isMaximized() && !this.win.isFullScreen(); } catch (_) {}
    return fascia ? BORDO + STRISCIA : STRISCIA;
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
    this.layout = { bar: l.bar, secondary: l.secondary };
    // Le icone della barra portate in una fila del tasto destro: lì le esegue questa stessa barra (#1434.2).
    this.inFila = new Set(D.ZONE_FILA.flatMap((z) => l[z]).filter((id) => D.noto(id)));
    this._invia();
  }

  // La scheda è cambiata (navigazione, caricamento, schermo intero): si ridice solo se cambia qualcosa.
  aggiornaNav() {
    this.destro.aggiorna();
    const t = this._attiva();
    const dove = t ? `${t.id}|${t.url || ''}` : '';
    const cambiataPagina = dove !== this.ultimaPagina;
    this.ultimaPagina = dove;
    this._consegnaInAttesa();
    if (cambiataPagina && this.aperta) this._chiediEtichette();
    const n = JSON.stringify(this._nav());
    if (n === this.ultimoNav && !cambiataPagina) return;
    this.ultimoNav = n;
    this._invia();
  }

  _nav() {
    const t = this._attiva();
    return {
      scheda: !!t,
      carica: !!(t && t.loading),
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
      registrando: require('./registrazione').inCorso(),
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

  // Le icone che la barra mostra: quelle in vista e quelle di «Altro…».
  _inBarra() {
    return this.layout ? [...this.layout.bar, ...this.layout.secondary] : [];
  }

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

  _icone() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    if (!D || !this.layout) return [];
    const nav = this._nav();
    const owner = this._owner();
    const dallaPagina = this._etichetteAttive();
    const out = [];
    const zone = [...this.layout.bar.map((id) => [id, false]), ...this.layout.secondary.map((id) => [id, true])];
    for (const [id, riserva] of zone) {
      const it = this._descrivi(id, { nav, owner, dallaPagina });
      if (it) out.push({ ...it, riserva });
    }
    return out;
  }

  // Un'icona come la vede chi la usa adesso, nella barra e nella fila del tasto destro: disegno, nome, spenta e perché.
  // null per chi non la vede.
  _descrivi(id, { nav, owner, dallaPagina = null }) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const I18n = globalThis.SN_I18N;
    const d = D.ICONE[id];
    if (!d || (d.soloOwner && !owner)) return null;
    if (d.tipo === 'aiuto') return this._iconaAiuto(id, nav.aiuto);
    let icona = d.icona;
    let chiave = d.etichetta;
    // A schermo intero l'icona fa uscire: disegno e nome dall'azione dichiarata, gli stessi della pillola (#2555.6).
    if (d.uscita && nav.schermoIntero) { icona = D.VERBI[d.uscita.verbo].icona; chiave = d.uscita.etichetta; }
    if (d.inCorso && nav.registrando) { icona = d.inCorso.icona; chiave = d.inCorso.etichetta; }
    let etichetta = I18n ? I18n.t(chiave) : id;
    const sp = dallaPagina && dallaPagina[id];
    if (sp) { icona = sp.icona; if (sp.etichetta) etichetta = sp.etichetta; }
    const ferma = d.tipo === 'pagina' && nav.pagina ? this._motivoAzione(id, nav) : '';
    const spenta = (id === 'back' && !nav.indietro) || (id === 'forward' && !nav.avanti)
      || ((id === 'reload' || id === 'closeTab') && !nav.scheda) || (d.tipo === 'pagina' && (!nav.pagina || !!ferma));
    const motivo = ferma && I18n ? I18n.t(MOTIVI_AZIONI_SPENTE[ferma]) : '';
    const T = globalThis.SN_TASTI;
    const tasto = !T ? '' : id === 'fullscreen' ? T.etichettaSchermoIntero() : id === 'tastiera' ? T.etichettaTastiera() : '';
    return {
      id, icona, etichetta, tasto, spenta, motivo, pagina: d.tipo === 'pagina',
      accesa: (id === 'fullscreen' && nav.schermoIntero) || (!!d.inCorso && nav.registrando) || (id === 'tastiera' && nav.tastiera),
      inCorso: (id === 'reload' && nav.carica) || (!!sp && sp.inCorso === true),
    };
  }

  // Le icone della finestra per la fila del tasto destro della scheda davanti, per id: quelle che questa persona vede.
  iconeFila() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    if (!D) return {};
    const nav = this._nav();
    const owner = this._owner();
    const out = {};
    for (const id of Object.keys(D.ICONE)) {
      if (D.ICONE[id].tipo !== 'finestra') continue;
      const it = this._descrivi(id, { nav, owner });
      if (it) out[id] = { icona: it.icona, etichetta: it.etichetta, tasto: it.tasto, spenta: !!it.spenta, accesa: !!it.accesa, inCorso: !!it.inCorso };
    }
    return out;
  }

  _iconaAiuto(id, a) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const I18n = globalThis.SN_I18N;
    const t = (k) => (I18n ? I18n.t(k) : k);
    const aspetto = D.aspettoAiuto(a);
    const spenta = !!a.spenta;
    const T = globalThis.SN_TASTI;
    const tasto = !spenta && aspetto.icona === 'filoLogo' && T ? T.etichettaFilo(T.scorciatoiaFilo('open-help-sidebar')) : '';
    return {
      id, icona: aspetto.icona, etichetta: t(aspetto.etichetta), tasto, spenta,
      motivo: spenta ? t(MOTIVI_AIUTO_SPENTO[a.spenta] || MOTIVI_AIUTO_SPENTO.pagina) : '',
      accesa: !spenta && aspetto.ascolta, ascolta: !spenta && aspetto.ascolta, inCorso: !spenta && aspetto.ascolta, risposta: !spenta && !!a.risposta, pagina: false,
    };
  }

  // ── le azioni della pagina, col nome che hanno sulla pagina ──────────────

  _etichetteAttive() {
    const e = this.etichettePagina;
    const t = this._attiva();
    return e && t && e.tabId === t.id && e.url === (t.url || '') ? e.voci : null;
  }

  _chiediEtichette() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const t = this._attiva();
    if (!D || !t || !this.layout) return;
    const ids = this._inBarra().filter((id) => D.ICONE[id] && D.ICONE[id].tipo === 'pagina');
    if (!ids.length) return;
    const tipo = globalThis.SN_MSG?.MSG?.BARRA_ETICHETTE_CHIEDI || 'barra_etichette_chiedi';
    try { t.view.webContents.mainFrame.send('filo:broadcast', { type: tipo, ids }); } catch (_) {}
  }

  // Dalla scheda davanti (handler barra.js): nomi e icone di adesso, solo per le sue azioni che stanno nella barra.
  etichette(tabId, voci) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const t = this._attiva();
    if (!D || !t || t.id !== tabId || !this.layout) return;
    const prima = this.etichettePagina && this.etichettePagina.tabId === tabId && this.etichettePagina.url === (t.url || '')
      ? this.etichettePagina.voci : {};
    const mappa = { ...prima };
    for (const v of (Array.isArray(voci) ? voci : []).slice(0, 50)) {
      const id = testo(v && v.id);
      const d = D.noto(id) ? D.ICONE[id] : null;
      if (!d || d.tipo !== 'pagina' || !this._inBarra().includes(id)) continue;
      const ammesse = ICONE_DELLA_PAGINA[id];
      const icona = ammesse && ammesse.has(testo(v.icona)) ? testo(v.icona) : d.icona;
      mappa[id] = { etichetta: testo(v.etichetta).slice(0, 200), icona, inCorso: v.inCorso === true };
    }
    this.etichettePagina = { tabId, url: t.url || '', voci: mappa };
    this._invia();
  }

  _stato() {
    const T = globalThis.SN_TASTI;
    return {
      aperta: this.aperta,
      tastiera: this.motivo === 'tasto',
      incognito: this._incognito(),
      icone: this._icone(),
      owner: this._owner(),
      redteam: RedteamGate.visibile(),
      account: this.account,
      tema: this.tema,
      tasto: T ? T.etichettaBarra() : 'Ctrl+Shift+B',
      bordo: this.bordo,
      mira: this.mira,
      trascinamento: !!this.trascinamento,
      // Una risposta di Filo da leggere nella scheda davanti (#1432).
      risposta: this._nav().risposta,
      // A tutto schermo la striscia non resta sopra il film (#871.6, D-11): spenta come da Preferenze, il bordo vivo.
      schermoIntero: !!this.tabs.contentFullscreen,
      strisciaPx: this.strisciaPx || STRISCIA,
      bloccata: !!this.opzioni.bloccata,
      spinge: this.spazioPagina > 0,
      tastoLucchetto: T && T.etichettaLucchettoBarra ? T.etichettaLucchettoBarra() : '',
      opzioni: { spinta: this.opzioni.spinta, attesaMs: this.opzioni.attesaMs, striscia: this.opzioni.striscia },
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

  // `daAltro`: scelta dentro «Altro…», per i contatori (#1471).
  // `via` 'fila': premuta nella fila del tasto destro della scheda davanti, dove sta un'icona della finestra (#1434.2);
  // lì è spenta come nella barra, e non conta come una scelta fatta nella barra. 'scorciatoia': la sua combinazione di
  // tasti (#2556), ovunque stia l'icona. Torna false se adesso non si può fare.
  esegui(id, { daAltro = false, via = 'barra' } = {}) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const d = D && D.noto(id) ? D.ICONE[id] : null;
    const daiTasti = via === 'scorciatoia';
    const dallaFila = via === 'fila' || daiTasti;
    if (!d || !this.layout) return false;
    if (d.soloOwner && !this._owner()) return false;
    if (!(dallaFila ? d.tipo === 'finestra' && (daiTasti || (this.inFila && this.inFila.has(id))) : this._inBarra().includes(id))) return false;
    if (dallaFila) {
      const it = this._descrivi(id, { nav: this._nav(), owner: this._owner() });
      if (!it || it.spenta) return false;
    } else {
      if (daAltro && Array.isArray(this.layout.secondary) && this.layout.secondary.includes(id)) this._contaGesto('altro_del_menu', { icona: id });
      this._lettura().clic(id);
      this._esito('azione');
      this._sceltaRicerca(this._icone().findIndex((i) => i.id === id) + 1);
    }
    const strada = daiTasti ? 'scorciatoia' : dallaFila ? 'tasto_destro_riga' : 'barra';
    const tabs = this.tabs;
    const attiva = this._attiva();
    const incognito = this._incognito();
    if (d.tipo === 'aiuto') { this._passoAiuto(attiva); return; }
    if (d.tipo === 'pagina') { this.eseguiSullaPagina(id); return; }
    const daTastiera = !dallaFila && this.motivo === 'tasto';
    const fai = () => {
      switch (id) {
        case 'back': tabs.navigaCronologia('indietro'); break;
        case 'forward': tabs.navigaCronologia('avanti'); break;
        case 'reload': if (attiva) tabs.reload(attiva.id); break;
        case 'home':
          if (attiva) tabs.navigate(attiva.id, 'filo://newtab/');
          else tabs.openTab('filo://newtab/');
          break;
        case 'newTab': tabs.openTab('filo://newtab/'); break;
        case 'closeTab': if (attiva) tabs.closeTab(attiva.id, { via: strada }); break;
        case 'fullscreen': tabs.toggleContentFullscreen(); break;
        case 'incognito': try { require('./window').createIncognitoWindow(); } catch (_) {} break;
        case 'openOptions': tabs.openTab('filo://options/options.html'); break;
        case 'editorApp': tabs.openTab('filo://editor/editor.html'); break;
        case 'feedbackApp': tabs.openTab(PAGINA_DELL_ICONA.feedbackApp); break;
        case 'registra': require('./registrazione').attiva(this.win, { via: strada }); break;
        case 'tastiera': require('./tastieraSchermo').comanda(this.win, { via: strada }).catch(() => {}); break;
        default: return false;
      }
      return true;
    };
    const azione = globalThis.SN_CONTATORI && globalThis.SN_CONTATORI.AZIONE_DI_ICONA[id];
    // Le strade (#1468): indietro e avanti contano anche nella cronologia, un'icona che apre una pagina anche fra le pagine;
    // la chiusura la conta la scheda che si chiude, dalla sua via.
    if (id === 'back' || id === 'forward') Strade.misura('cronologia', id === 'back' ? 'indietro' : 'avanti', strada, { incognito });
    else if (id !== 'closeTab') Strade.misura('azione', id, strada, { incognito });
    if (PAGINA_DELL_ICONA[id] && !dallaFila) Strade.misura('pagina', PAGINA_DELL_ICONA[id], 'barra', { finestra: tabs, incognito });
    const fatto = azione ? AzioniContate.azione(azione, fai, { incognito: !!this.win._filoIncognito }) : fai();
    if (!fatto) return;
    // Da tastiera si torna a chi scriveva; col mouse la barra resta finché il puntatore ci sta sopra.
    if (daTastiera) this.chiudi();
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
    this._restituisciTastiera();
    // Il clic sull'icona è un gesto sull'interfaccia di Filo per questa scheda: senza, il microfono che l'Aiuto apre
    // nello strato si rifiuta (#2989), perché il clic è nella barra e non nella pagina. Alla pagina non dà niente.
    require('./services/permessiPagine').gestoSulloStrato(attiva.view && attiva.view.webContents);
    try { attiva.view.webContents.send('shortcut:triggered', { command: 'aiuto-dalla-barra' }); } catch (_) {}
    if (daTastiera) this.chiudi();
  }

  sistema(comando, dati) {
    if (!FISSE.has(comando)) return;
    if (comando === 'redteam' && !RedteamGate.visibile()) return;
    this._lettura().clic(comando);
    this._esito('sistema');
    this._sceltaRicerca(this._posizioneFissa(comando));
    if (PAGINE_FISSE[comando]) {
      // L'azione della pagina la conta l'apertura della scheda (src/main/tabs.js).
      Strade.misura('pagina', PAGINE_FISSE[comando], 'barra', { finestra: this.tabs, incognito: this._incognito() });
      this.tabs.openTab(PAGINE_FISSE[comando]);
      if (this.motivo === 'tasto') this.chiudi();
      return;
    }
    if (!MENU_DELLA_SHELL.has(comando) || !this.vista) return;
    const b = this.vista.getBounds();
    const anchor = { x: b.x + PANNELLO + 6, y: b.y + numero(dati && dati.y, 0, 10000) };
    try { this.win.webContents.send('shell:trigger-button', { command: comando, anchor }); } catch (_) {}
  }

  // Tasto destro su un'icona della barra: la sua azione, e la strada fra la barra e il suo «Altro…».
  _menu(dati) {
    if (!this.vista || !this.win || this.win.isDestroyed()) return;
    const d = dati && typeof dati === 'object' ? dati : {};
    let voci = null;
    let scegli = null;
    let riposo = { oggetto: 'icona' };
    if (d.striscia || d.lucchetto) {
      ({ voci, scegli } = this._vociDelBordo());
      riposo = { oggetto: 'barra' };
    } else if (d.ora) {
      ({ voci, scegli } = this._vociDellOra());
      riposo = { oggetto: 'ora' };
    } else if (FISSE.has(testo(d.comando))) {
      if (testo(d.comando) === 'redteam' && !RedteamGate.visibile()) return;
      ({ voci, scegli } = this._vociFisse(testo(d.comando), d));
    } else {
      const id = testo(d.id);
      const icona = this._icone().find((i) => i.id === id);
      if (!icona) return;
      riposo = { oggetto: 'icona', di: icona.etichetta };
      voci = [];
      const scheda = this._attiva();
      // Indietro e Avanti: le pagine a cui si può andare, dalla più vicina, come in ogni browser.
      const pagine = (id === 'back' || id === 'forward') && scheda && typeof this.tabs.vociCronologia === 'function'
        ? this.tabs.vociCronologia(id === 'back' ? 'indietro' : 'avanti', scheda.id) : [];
      for (const p of pagine.slice(0, PAGINE_NEL_MENU)) {
        voci.push({ label: (p.titolo || p.url).slice(0, 200), action: `barra:voce:${p.indice}`, dato: true });
      }
      if (pagine.length > PAGINE_NEL_MENU) {
        const altre = pagine.length - PAGINE_NEL_MENU;
        voci.push({ label: `…e ${altre === 1 ? 'un\'altra pagina' : `altre ${altre} pagine`} ${id === 'back' ? 'più indietro' : 'più avanti'}`, disabled: true, info: true });
      }
      // L'icona stessa è la prima cella, col suo disegno; spenta, il perché sta scritto.
      if (!pagine.length && !icona.spenta) {
        voci.push({ label: icona.etichetta, icon: icona.icona, action: 'barra:esegui', ...globalThis.SN_DISPOSIZIONE_ICONE.voceDellIcona(id, icona.etichetta) });
      }
      else if (!pagine.length && icona.motivo) voci.push({ label: icona.motivo, disabled: true, info: true });
      // Come l'aeroplanino della pagina: solo dove Condividi non copia già (menuIcons.js).
      if (id === 'share' && !icona.spenta && scheda && globalThis.SN_TASTI.suMac()) {
        voci.push({ label: globalThis.SN_I18N.t('menu_copy_link'), verbo: 'copy', oggetto: 'l\'indirizzo', action: 'barra:copia-indirizzo' });
      }
      voci.push(icona.riserva
        ? { label: 'Porta fra le icone in vista', verbo: 'move', action: 'barra:in-vista' }
        : { label: 'Sposta in «Altro…»', verbo: 'move', action: 'barra:in-altro' });
      scegli = (a) => {
        if (a === 'barra:esegui') this.esegui(id, { daAltro: !!icona.riserva });
        else if (a === 'barra:copia-indirizzo') this._copiaIndirizzo(scheda);
        else if (a === 'barra:in-altro') this._posa({ id, target: 'secondary', beforeId: null }, { via: 'rimessa_nel_menu' });
        else if (a === 'barra:in-vista') this._posa({ id, target: 'bar', beforeId: null }, { via: 'rimessa_nel_menu' });
        else if (a.startsWith('barra:voce:') && scheda) {
          const indice = Number(a.slice('barra:voce:'.length));
          // Il posto della pagina nell'elenco, dalla più vicina (#1468): dice se le quindici servono.
          const posto = pagine.findIndex((p) => p.indice === indice) + 1;
          Strade.misura('cronologia', id === 'back' ? 'indietro' : 'avanti', 'barra_lista', { posizione: posto, incognito: this._incognito() });
          this.tabs.vaiAllaVoce(scheda.id, indice);
          if (this.motivo === 'tasto') this.chiudi();
        }
      };
    }
    if (!voci || !voci.length) return;
    if (this.aperta && !d.striscia && !d.lucchetto) { this._esito('tasto_destro'); this._lettura().via(); }
    const b = this.vista.getBounds();
    this._nascondiSuggerimento();
    this._ferma('uscita');
    this.dentro = true;
    this._apriMenu(voci, b.x + numero(d.x, 0, 10000), b.y + numero(d.y, 0, 10000), scegli, riposo);
  }

  // Della pagina d'errore, l'indirizzo del sito che non si è aperto.
  _copiaIndirizzo(scheda) {
    const C = require('./services/copiaUnica');
    const errore = globalThis.SN_NET_ERROR.parse(scheda.url);
    const url = (errore && errore.target) || scheda.url;
    require('./services/condividi').copiaDicendolo(() => C.copia(C.link(url, errore ? '' : scheda.title), this.win), { win: this.win }).catch(() => {});
  }

  // Tasto destro sulla linguetta nella fila delle schede: le stesse scelte della striscia (coordinate della finestra).
  menuDellaManiglia(dati) {
    if (!this.win || this.win.isDestroyed()) return;
    const d = dati && typeof dati === 'object' ? dati : {};
    const { voci, scegli } = this._vociDelBordo();
    this._apriMenu(voci, numero(d.x, 0, 10000), numero(d.y, 0, 10000), scegli, { oggetto: 'barra' });
  }

  // A icone come il resto del tasto destro (#2555.2): i verbi dall'elenco unico, i dati e i perché restano scritti.
  // `riposo`: di cosa parla il menu, nella riga del nome ({ oggetto, di }, popup-menu.js).
  _apriMenu(voci, x, y, scegli, riposo) {
    const { showPopupMenu } = require('./popup-menu');
    showPopupMenu(this.win, [{ type: 'griglia', ...riposo }, ...voci], x, y, (scelta) => {
      const s = testo(scelta);
      if (s.startsWith('@action:')) { try { scegli(s.slice(8)); } catch (_) {} }
    });
  }

  _vociDelBordo() {
    const o = this.opzioni;
    const voci = [
      this.aperta
        ? { label: 'Chiudi la barra laterale', verbo: 'close', action: 'barra:chiudi' }
        : { label: 'Apri la barra laterale', verbo: 'openPanel', action: 'barra:apri' },
      o.bloccata
        ? { label: 'Sblocca la barra laterale', verbo: 'lock', icon: 'lockOpen', action: 'barra:lucchetto' }
        : { label: 'Tieni aperta la barra laterale', verbo: 'lock', action: 'barra:lucchetto' },
      o.striscia
        ? { label: 'Nascondi la striscia sul bordo', verbo: 'hide', action: 'barra:striscia' }
        : { label: 'Mostra la striscia sul bordo', verbo: 'show', action: 'barra:striscia' },
      o.spinta
        ? { label: 'Non aprirla spingendo sul bordo', verbo: 'switchOff', action: 'barra:spinta' }
        : { label: 'Aprila spingendo sul bordo', verbo: 'switchOn', action: 'barra:spinta' },
      { label: 'Regola la barra laterale…', verbo: 'settings', icon: 'sidebar', action: 'barra:regola' },
    ];
    const scegli = (a) => {
      if (a === 'barra:apri') this.apri('clic');
      else if (a === 'barra:chiudi') this.chiudi({ forza: true });
      else if (a === 'barra:lucchetto') this.blocca(!this.opzioni.bloccata);
      else if (a === 'barra:striscia') this._scriviOpzioni({ striscia: !this.opzioni.striscia });
      else if (a === 'barra:spinta') this._scriviOpzioni({ spinta: !this.opzioni.spinta });
      else if (a === 'barra:regola') this._apriPagina('regola');
    };
    return { voci, scegli };
  }

  _vociDellOra() {
    const ora = new Date();
    const data = ora.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const orario = ora.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const voci = [
      { label: `${data.charAt(0).toUpperCase()}${data.slice(1)}, ${orario}`, disabled: true, info: true },
      { label: 'Copia data e ora', verbo: 'copy', action: 'barra:copia-ora' },
    ];
    const scegli = (a) => {
      if (a === 'barra:copia-ora') {
        require('./services/copiaUnica').copia({ testo: `${data} ${orario}` }, this.win).catch(() => {});
      }
    };
    return { voci, scegli };
  }

  _vociFisse(comando, d) {
    const apriQui = { label: '', action: 'barra:sistema' };
    const voci = [];
    // La prima cella è l'icona stessa, col suo disegno (#2555.2).
    if (comando === 'history') {
      voci.push({ ...apriQui, label: 'Apri il quaderno delle memorie', icon: 'memory' },
        { label: 'Cronologia AI', verbo: 'history', action: 'barra:pagina:ai' });
    } else if (comando === 'redteam') {
      voci.push({ ...apriQui, label: 'Apri Red-team', icon: 'redteam' });
    } else if (comando === 'apps') {
      voci.push({ ...apriQui, label: 'Apri il menu App', icon: 'apps' });
    } else if (comando === 'account') {
      const a = this.account;
      if (a && a.dentro && a.etichetta) voci.push({ label: a.etichetta, disabled: true, info: true });
      voci.push({ ...apriQui, label: a && a.dentro ? 'Apri il menu del profilo' : 'Accedi', verbo: 'openTab', icon: 'user' });
    } else if (comando === 'settings') {
      // L'ingranaggio è di Preferenze, come sulla home: il menu Impostazioni ha la freccia di un menu che si apre.
      voci.push({ ...apriQui, label: 'Apri il menu Impostazioni', icon: 'caretDown' },
        { label: 'Preferenze', verbo: 'settings', action: 'barra:pagina:preferenze' },
        { label: 'Regola la barra laterale…', verbo: 'settings', icon: 'sidebar', action: 'barra:pagina:regola' });
    }
    const scegli = (a) => {
      if (a === 'barra:sistema') this.sistema(comando, { y: d.y });
      else if (a.startsWith('barra:pagina:')) this._apriPagina(a.slice('barra:pagina:'.length));
    };
    return { voci, scegli };
  }

  _apriPagina(chiave) {
    const url = PAGINE_DAL_MENU[chiave];
    if (!url) return;
    Strade.misura('pagina', url, 'barra', { finestra: this.tabs, incognito: this._incognito() });
    try { this.tabs.openTab(url); } catch (_) {}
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

  // ── trascinamenti ────────────────────────────────────────────────────────

  // Dalla fila del tasto destro di una scheda verso la barra (#1434). La scheda ha il puntatore per tutto il
  // trascinamento, quindi le coordinate arrivano da lei (px della pagina). `zoom`: dallo strato del menu sopra la
  // scheda (#1054) i px sono già della vista, non della pagina.
  dallaScheda(msg, tabId, { zoom: zoomDato = null } = {}) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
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
      if (!D || !D.noto(id)) return { ok: false };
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
      const beforeId = this._primaDi(yLocale(msg.y), id);
      this.mira = null;
      this.trascinamento.posata = true;
      this._esito('azione');
      // Il gesto è cominciato nel menu del tasto destro: il cambio viene da lì.
      Promise.resolve().then(() => Registro.con({ via: 'interfaccia', dove: 'tasto-destro' },
        () => Layout.posa({ id, target: 'bar', beforeId }, { incognito: this._incognito(), origine: 'icona_menu' }))).catch(() => {});
      return { ok: true };
    }
    if (fase === 'fine') {
      this._fineTrascinamento();
      return { ok: true };
    }
    return { ok: false };
  }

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
  }

  // L'icona in vista davanti alla quale posare, dalle misure che la barra ha mandato (px della vista).
  _primaDi(y, escluso) {
    for (const m of this.misure) {
      if (m.id === escluso) continue;
      if (y < (m.alto + m.basso) / 2) return m.id;
    }
    return null;
  }

  // Dalla barra: un'icona trascinata fuori dal pannello, sopra la pagina. La barra ha il puntatore per tutto il gesto,
  // e la scheda davanti ne riceve le coordinate per il suo menu aperto, che la posa nella fila.
  _fuori(dati) {
    const fase = testo(dati && dati.fase);
    const id = testo(dati && dati.id);
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const attiva = this._attiva();
    if (!FASI_FUORI.has(fase) || !D || !D.noto(id) || !attiva || !this.vista) return;
    let zoom = 1;
    try { zoom = attiva.view.webContents.getZoomFactor() || 1; } catch (_) { zoom = 1; }
    const vb = this.vista.getBounds();
    const tb = attiva.view.getBounds();
    const x = (vb.x + numero(dati.x) - tb.x) / zoom;
    const y = (vb.y + numero(dati.y) - tb.y) / zoom;
    const tipo = globalThis.SN_MSG?.MSG?.BARRA_FUORI || 'barra_fuori';
    // Col menu nello strato (#1054) la posa è una voce dello strato: vale per il gesto fatto qui.
    try { this.tabs.strato?.gestoDallaBarra?.(); } catch (_) {}
    try { attiva.view.webContents.mainFrame.send('filo:broadcast', { type: tipo, fase, id, x, y }); } catch (_) {}
  }

  // Un gesto della persona nella barra: diventa un cambio del filo «dalla barra laterale» (#867.1).
  // `opzioni`: `via` e `origine` per i contatori (#1471).
  _posa(drop, opzioni = {}) {
    const scrivi = () => Registro.con({ via: 'interfaccia', dove: 'barra' }, () => Layout.posa(drop, { incognito: this._incognito(), ...opzioni }));
    Promise.resolve().then(scrivi).catch(() => {});
  }

  // ── la vista ─────────────────────────────────────────────────────────────

  _messaggio(canale, dati) {
    const d = dati && typeof dati === 'object' ? dati : {};
    switch (canale) {
      case 'barra:pronta': this.pronta = true; this._invia(); break;
      // La pagina conta l'attesa scelta: dove vale quella più lunga (#1292) decide la sonda, con la stessa regola.
      case 'barra:spinta':
        if (this.aperta) break;
        if (this._attesaSulBordo(this._punto()) > this.opzioni.attesaMs) this._guarda();
        else this.apri('spinta');
        break;
      case 'barra:apri': if (!this.aperta) this.apri('clic'); break;
      case 'barra:chiudi': this.chiudi(); break;
      case 'barra:lucchetto': this._esito('sistema'); this.blocca(!this.opzioni.bloccata); break;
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
      case 'barra:azione': this.esegui(testo(d.id), { daAltro: d.daAltro === true }); break;
      case 'barra:altro': if (this.aperta) this._contaGesto('altro_del_menu', { aperto: true }); break;
      case 'barra:sistema': this.sistema(testo(d.comando), d); break;
      case 'barra:menu': this._menu(d); break;
      case 'barra:suggerimento': this._mostraSuggerimento(d); break;
      case 'barra:posa': {
        const D = globalThis.SN_DISPOSIZIONE_ICONE;
        const id = testo(d.id);
        const target = testo(d.target) || 'bar';
        if (!D || !D.noto(id) || !D.ZONE.includes(target)) break;
        const beforeId = d.beforeId && D.noto(testo(d.beforeId)) ? testo(d.beforeId) : null;
        this._esito('azione');
        this._posa({ id, target, beforeId }, { origine: 'icona_barra' });
        break;
      }
      // Un'icona presa nella barra e lasciata andare (Esc, gesto interrotto): un trascinamento finito nel vuoto (#1471).
      case 'barra:annullato': {
        const D = globalThis.SN_DISPOSIZIONE_ICONE;
        if (D && D.noto(testo(d.id))) this._contaGesto('trascinamento', { da: 'icona_barra', a: 'nessuna', esito: 'annullato' });
        break;
      }
      case 'barra:misure':
        this.misure = (Array.isArray(d.icone) ? d.icone : []).slice(0, 200)
          .map((m) => ({ id: testo(m && m.id), alto: numero(m && m.alto), basso: numero(m && m.basso) }))
          .filter((m) => m.id);
        break;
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
    this.motivo = null;
    this.apertura = null;
    this.teneva = false;
    if (this.spazioPagina) { this.spazioPagina = 0; try { if (this.win && !this.win.isDestroyed()) this.tabs.layout(); } catch (_) {} }
    if (rinasci && this.win && !this.win.isDestroyed()) setTimeout(() => this.posa(), 0);
  }
}

module.exports = { BarraLaterale, STRISCIA, PANNELLO, COMANDI_CHAT, ATTESA_STACCATA_MS, staccataDalBordo };
