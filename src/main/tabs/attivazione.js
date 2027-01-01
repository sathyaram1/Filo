// La scheda davanti: attivarla, la sua attività, il layout nella finestra e lo zoom per sito.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { accodaRicevuta, chiaveFrame, letturaValida } = require('./comuni');
const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const Cookies = require('../services/cookies');
const { chiediAllaPagina } = require('../services/domandaAllaPagina');
const { testoDellaRichiesta, corpoDa, LIMITE_CORPO } = require('../services/testoInviato');
const EditorDalCampo = require('../services/editorDalCampo');
const { installZoom, zoomDaTasto } = require('./tabZoom');
const Permessi = require('../services/permessiPagine');
const GuardiaAppunti = require('../services/guardiaAppunti');
const ContatoriHomePagina = require('../services/contatoriHomePagina');
const Strade = require('../services/contatoriStrade');
const TempiRisposta = require('../services/contatoriTempi');
require('../../shared/tasti');
const { indiceSaltoScheda, comandoNavigazione, comandoNavigazioneFuoriDalCampo } = globalThis.SN_TASTI;
const { RiservaNuovaScheda, vistePerAnnunci, riserveDi } = require('./riservaNuovaScheda');
const PaginaPrecostruita = require('./paginaPrecostruita');
const SchedaPorta = require('../schedaPortaPassword');
const ZoomPerSito = require('./zoomPerSito');
const { ospiteDelloZoom, ospiteDelSito } = ZoomPerSito;

class AttivazioneSchede {

  activate(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const cambiata = this.activeId !== id;
    const prima = cambiata ? (this.tabs.find((t) => t.id === this.activeId) || this._chiusaOra || null) : null;
    if (cambiata && prima && !this._restoring) GuardiaAppunti.lasciata(this.win, prima);
    if (cambiata) this.anteprime.congeda(this.tabs.find((t) => t.id === this.activeId));
    this.anteprime.mostrata(tab);
    this.activeId = id;
    if (this._editorSotto === id) this._editorSotto = null;
    if (cambiata && !this._restoring) this._nelFilo('schedaDavanti', tab);
    // Prima di renderla visibile: la home che torna dall'editor deve saperlo al suo primo fotogramma (#2389).
    if (cambiata) EditorDalCampo.schedaDavanti(prima, tab);
    if (tab._senzaReteInAttesa) this._senzaRete(tab, tab._senzaReteInAttesa);
    Strade.misura('inVista', this, tab, tab.url, { incognito: this.incognito });
    // §2.1 — una scheda che diventa attiva è "usata adesso". Approssimazione
    // grossolana: il content script la raffina con gli eventi veri.
    const now = Date.now();
    // Da quanto non era davanti: quanto costa tornare su una scheda vecchia (#3181). Una rinviata non si è mai caricata.
    const vista = cambiata && !this._restoring && !tab._rinviata ? tab.lastActiveAt || Date.parse(tab.openedAt) : NaN;
    tab.lastActiveAt = now;
    tab.lastInteractionAt = now;
    tab.activateSeq = this._nextActivationSeq(); // ordine MRU per la chiusura tab
    this._lastAppInteractionAt = now; // attivare una tab = usare Filo (§2.1)
    for (const t of this.tabs) {
      t.view.setVisible?.(this._visibile(t));
    }
    this.layout();
    if (Number.isFinite(vista)) TempiRisposta.misura('cambio', tab.view.webContents, now - vista, { incognito: this.incognito });
    // Dopo layout(): la pagina si carica con le misure della scheda davanti.
    if (tab._rinviata && !this.codaRiapertura.subito(tab)) this._caricaRinviata(tab);
    this._tastieraAllaSchedaAttiva();
    if (tab._listaTimer) this._seguiLista(tab, { ora: true });
    if (cambiata) this._avvisaSchermoPieno();
    // Scelta dalla barra la scheda non prende il fuoco: gli avvisi fuori politica in coda glieli si offre (#1478.1).
    if (cambiata && !this._restoring) { try { globalThis.SN_AVVISI_FUORI_POLITICA?.riproponi(); } catch (_) {} }
    this._broadcast();
  }

  // §2.1 — segnali di attività del content script (input, scroll, form sporco), arrivano a ogni clic e
  // scorrimento. Servono solo al main (triage, archivio): niente broadcast né salvataggio di sessione (#1089).
  setTabActivity(id, activity, frame = null) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || !activity || typeof activity !== 'object') return;
    // Solo un gesto dell'utente dice «Filo è in uso»: scorrimenti e moduli ricontrollati arrivano anche da soli (#1618).
    if (Number.isFinite(activity.lastInteractionAt) && activity.lastInteractionAt > 0) {
      const adesso = Date.now();
      tab.lastInteractionAt = Math.min(activity.lastInteractionAt, adesso);
      this._lastAppInteractionAt = adesso;
      tab._scrollIgnoto = false;
      tab._letturaSalvata = null;
    }
    if (typeof activity.scrollPct === 'number') tab.scrollPct = Math.max(0, Math.min(100, Math.round(activity.scrollPct)));
    const visto = letturaValida(activity.mediaPct);
    if (visto != null) { tab.mediaPct = visto; tab._mediaPer = tab.url; }
    if (typeof activity.formDirty === 'boolean') {
      // Una voce per frame: il «niente» della pagina non cancella il testo di un riquadro.
      if (!tab._moduli) tab._moduli = new Set();
      const k = frame ? chiaveFrame(frame) : '';
      if (activity.formDirty) tab._moduli.add(k); else tab._moduli.delete(k);
      tab.formDirty = tab._moduli.size > 0;
      if (!tab._soloQui) tab._soloQui = new Set();
      if (activity.formDirty && activity.soloQui === true) tab._soloQui.add(k); else tab._soloQui.delete(k);
    }
    if (activity.invioPagina === true) {
      tab._invioPagina = Date.now();
      tab._invioFallito = false;
      tab._invioPwPrima = activity.pwPrima === true;
      let dove = '';
      try { dove = new URL(tab.url).pathname; } catch (_) {}
      tab._invioDa = { dove, titolo: String(tab.title || '') };
    }
    // Un accesso mandato cambiando pagina: non è una bozza lasciata seguendo un collegamento (#824.2).
    if (activity.uscitaModulo === true) tab._uscitaModulo = Date.now();
    if (typeof activity.invioRiquadro === 'string' && activity.invioRiquadro && frame) {
      this._invioDaRiquadro(tab, activity.invioRiquadro, frame, { pwPrima: activity.pwPrima === true, titolo: activity.titoloPrima });
    }
    if (typeof activity.collegamento === 'string' && activity.collegamento && frame && tab.formDirty) {
      // Il testo arrivato al server su un collegamento sempre aperto si legge come il corpo di una richiesta riuscita.
      let sito = null;
      try { sito = Cookies.registrableOf(frame.url); } catch (_) {}
      const corpo = Buffer.from(activity.collegamento, 'utf8').subarray(0, LIMITE_CORPO);
      if (sito) accodaRicevuta({ tab, w: this.win, sito, url: '', corpo });
    }
    if (typeof activity.collegamentoRespinto === 'string' && activity.collegamentoRespinto && frame) {
      let sito = null;
      try { sito = Cookies.registrableOf(frame.url); } catch (_) {}
      const corpo = Buffer.from(activity.collegamentoRespinto, 'utf8').subarray(0, LIMITE_CORPO);
      if (sito) accodaRicevuta({ tab, w: this.win, sito, url: '', corpo, respinto: true });
    }
    if (Array.isArray(activity.impronte)) {
      if (!tab._impronte) tab._impronte = new Map();
      const imp = activity.impronte.filter((x) => typeof x === 'string' && x.length <= 32).slice(0, 50);
      tab._impronte.set(frame ? chiaveFrame(frame) : '', imp);
    }
    // La risposta a _ricontrollaModuli({ testi: true }), frame per frame (primaDiAggiornare.js).
    const da = activity.daInviare;
    if (da && typeof da === 'object' && tab._daInviare) {
      const testo = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
      tab._daInviare.set(frame ? chiaveFrame(frame) : '', {
        url: String((frame && frame.url) || ''), daPerdere: da.daPerdere !== false, testo: testo(da.testo, 2500), intorno: testo(da.intorno, 1500),
        gesti: (Array.isArray(da.gesti) ? da.gesti : []).slice(-1000).filter((g) => g && Number.isFinite(g.t)).map((g) => ({
          t: g.t, come: testo(g.come, 20), nome: testo(g.nome, 80), volte: Number(g.volte) || 1, mandato: g.mandato === true, nellIndirizzo: g.nellIndirizzo === true,
        })),
      });
    }
  }

  // Un clic o un tasto vero sulla barra della finestra appena prima: vale per la pagina che la barra apre (#814.12).
  gestoSullaBarra() {
    return Date.now() - (this._gestoBarraAlle || 0) < Permessi.GESTO_MS;
  }

  // Le WebContentsView native si compongono SEMPRE sopra l'HTML della shell e ignorano lo
  // z-index: un pannello che sborda finirebbe sotto, quindi la vista si nasconde.
  setActiveVisible(visible) {
    const tab = this.tabs.find((t) => t.id === this.activeId);
    if (tab) tab.view.setVisible?.(visible);
    // Con la scheda davanti nascosta, una di dietro allargata per la sua anteprima si vedrebbe.
    this._attivaNascosta = !visible;
    if (visible) this.anteprime.riprendi(); else this.anteprime.interrompi();
    this.avvisoSito.nascondi(!visible);
    this.riquadri.posa();
    this.schermoPieno.posa();
    this.propostaEmail.posa();
    SchedaPorta.posa(this.win);
    this.barraIndirizzo.posa();
    this.strato.posa();
    if (this.chatAccanto) this.chatAccanto.posa();
  }

  // Solo la scheda davanti si vede; una aperta dietro resta «visibile» a 0×0 finché non ha l'anteprima (#430).
  _visibile(t) {
    if (t._giudizio) return false;
    return t.id === this.activeId || this.anteprime.tieneSveglia(t) || t.id === this._editorSotto || this._inLavoro(t.id);
  }

  _inLavoro(id) { return !!(this._alLavoro && this._alLavoro.has(id)); }

  // #534 — una scheda di dietro su cui Filo lavora prende l'area della pagina, sotto quella davanti: a 0×0 la pagina
  // non si disegna, e ciò che «si vede» non c'è. Torna la funzione che la rilascia.
  alLavoro(id) {
    const m = this._alLavoro || (this._alLavoro = new Map());
    const applica = (prima) => {
      const tab = this.tabs.find((t) => t.id === id);
      if (!tab || id === this.activeId || this.win.isDestroyed()) return;
      if (prima) { try { this.win.contentView.addChildView(tab.view, 0); } catch (_) {} }
      try { tab.view.setVisible?.(this._visibile(tab)); } catch (_) {}
      this.layout();
    };
    m.set(id, (m.get(id) || 0) + 1);
    if (m.get(id) === 1) applica(true);
    let fatto = false;
    return () => {
      if (fatto) return;
      fatto = true;
      const n = (m.get(id) || 1) - 1;
      if (n > 0) { m.set(id, n); return; }
      m.delete(id);
      applica(false);
    };
  }

  // #2389 — l'editor che nasce dal campo si disegna sotto la scheda davanti, a misura piena: quando viene davanti è
  // già pronto, senza lampo né salto. Regia: services/editorDalCampo.js.
  arrivoSotto(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab || id === this.activeId) return false;
    this._editorSotto = id;
    try { this.win.contentView.addChildView(tab.view, 0); } catch (_) {}
    try { tab.view.setVisible?.(true); } catch (_) {}
    this.layout();
    return true;
  }

  fineArrivo(id) {
    if (this._editorSotto !== id) return;
    this._editorSotto = null;
    for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
    this.layout();
  }


  // Altezza di chrome riservata in alto: 0 a tutto schermo (vedi _corniceSalita), solo la fila di tab
  // se in chrome compatto (barra indirizzi nascosta), altrimenti l'intera shell.
  // A questo si somma l'eventuale topInset dei dropdown.
  _altezzaCornice() {
    if (this._corniceSalita()) return 0;
    return (this.chromeCompact ? this.tabRowHeight : this.shellHeight) + this.topInset;
  }

  // Il posto della pagina: sotto la cornice, a destra della barra laterale bloccata che la spinge (#1431).
  // Chi si allinea alla pagina legge i bounds della sua vista, non ricalcola.
  _areaPagina() {
    const [w, h] = this.win.getContentSize();
    const top = this._altezzaCornice();
    const x = Math.min(Math.max(0, w - 1), this.barra ? this.barra.spazio() : 0);
    // La chat accanto (#2259) stringe la pagina da destra: niente di Filo le sta sopra.
    const destra = this.chatAccanto ? this.chatAccanto.spazio(w - x) : 0;
    return { x, y: top, width: Math.max(0, w - x - destra), height: Math.max(0, h - top) };
  }

  layout() {
    const [w, h] = this.win.getContentSize();
    for (const tab of this.tabs) {
      if (tab.id === this.activeId) {
        const b = this._areaPagina();
        tab.view.setBounds(b);
        if (require('../variabiliDiProva').variabileDiProva('FILO_SMOKE')) {
          console.log(`[layout] tab ${tab.id.slice(0, 6)} active bounds`, JSON.stringify(b), 'win', w, 'x', h);
        }
      } else if (this.anteprime.inCattura(tab) || tab.id === this._editorSotto || this._inLavoro(tab.id)) {
        tab.view.setBounds(this._areaPagina());
      } else {
        tab.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
      }
    }
    for (const r of riserveDi(this)) r.posa();
    PaginaPrecostruita.posa(this);
    // L'ordine conta: l'avviso del sito sta sopra la scheda, gli avvisi della barra sopra di lui.
    this.avvisoSito.posa();
    this.riquadri.posa();
    this.avvisi.posa();
    this.schermoPieno.posa();
    if (this.filaSchermoIntero) this.filaSchermoIntero.posa();
    this.propostaEmail.posa();
    SchedaPorta.posa(this.win);
    this.conferme.posa();
    this.barraIndirizzo.posa();
    this.barra.posa();
    this.strato.posa();
    if (this.chatAccanto) this.chatAccanto.posa();
  }

  // ─── zoom da tastiera quando il focus è sulla barra di Filo ────────────
  // Sulla scheda Ctrl +/-/0 li prende tabs/tabZoom.js; appena l'utente clicca
  // una scheda il focus passa alla barra e i tasti arrivano qui (#404). Vanno
  // alla scheda attiva dalla stessa porta, così l'opt-out dell'editor resta uno.
  _wireShellZoomKeys() {
    const shellWc = this.win && this.win.webContents;
    if (!shellWc || typeof shellWc.on !== 'function') return;
    shellWc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !globalThis.SN_ZOOM || !globalThis.SN_ZOOM.tastoZoom(input)) return;
      event.preventDefault();
      const active = this.tabs.find((t) => t.id === this.activeId);
      if (active) zoomDaTasto(active.view.webContents, input);
    });
    // Stessa asimmetria per indietro/avanti: appena si clicca una scheda il
    // fuoco lascia la pagina e da lì il tasto non passava da nessuna parte.
    shellWc.on('before-input-event', (event, input) => {
      // Ctrl+Tab e il rilascio di Ctrl dalla fila delle schede passano dalla stessa porta della pagina (#2376).
      // Col fuoco sulla barra i tasti del browser li fa la shell (src/renderer/shell.js): qui si contano e basta (#1468).
      if (input.type === 'keyDown') Strade.misura('tasto', input, { incognito: this.incognito });
      const attiva = this.tabs.find((t) => t.id === this.activeId);
      const giroAperto = this._giroRecenti.aperto;
      const ct = attiva ? this._tastoCtrlTab(input, attiva, { dallaShell: true }) : false;
      if (ct === true) event.preventDefault();
      if (ct || input.type !== 'keyDown') return;
      // Un tasto che ha chiuso il giro (Ctrl+W con Ctrl ancora giù) vale per la scheda scelta: lo fa il main, perché la
      // fila delle schede saprebbe della scheda nuova solo dopo il tasto.
      const scelta = giroAperto && this.tabs.find((t) => t.id === this.activeId);
      if (scelta && scelta !== attiva && this.tastoDelBrowser(input, scelta)) { event.preventDefault(); return; }
      // Gli strumenti per sviluppatori della scheda davanti anche col fuoco sulla barra (#981).
      if (attiva && attiva.view && require('../strumentiSviluppo').tasto(attiva.view.webContents, input)) { event.preventDefault(); return; }
      const verso = comandoNavigazione(input);
      if (verso) {
        event.preventDefault();
        Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
        this.navigaCronologia(verso);
        return;
      }
      const fuoriDalCampo = comandoNavigazioneFuoriDalCampo(input);
      if (fuoriDalCampo) this._navigaSeNonScrive(shellWc, fuoriDalCampo);
    });
  }

  // Zoom della scheda attiva chiesto da fuori la tastiera (oggi: la chat).
  // Passa dalla STESSA porta dei tasti, così la memoria per sito e l'opt-out
  // delle pagine che zoomano da sé restano di chi già li tiene. Il preload
  // risponde con la percentuale che ha davvero applicato: chi chiede un valore
  // fuori scala deve poterlo dire all'utente invece di tacere il taglio.
  // Il cambio applicato diventa un evento del filo nel contesto di chi l'ha chiesto (#867).
  async applicaZoom(spec, bersaglio = null) {
    const tab = bersaglio || this.tabs.find((t) => t.id === this.activeId);
    const esito = await this._chiediZoom(tab, spec);
    if (esito && typeof esito.prima === 'number' && typeof esito.percentuale === 'number') {
      if (esito.prima !== esito.percentuale) this._zoomCambiato(tab, esito.percentuale);
      try {
        require('../services/registroCambi').registraZoom(
          { host: ospiteDelloZoom(tab.url), prima: esito.prima, dopo: esito.percentuale },
          { incognito: !!this.incognito },
        );
      } catch (_) {}
    }
    return esito;
  }

  // Lo zoom ritrovato entrando in un sito (#1473): Filo l'ha rimesso da sé, e riportarlo al 100% prima di averlo toccato
  // lo disfa. Una pagina dello stesso sito nella stessa scheda è la stessa visita.
  _zoomDellaVisita(tab, wc, url) {
    const ospite = ospiteDelSito(url);
    const livello = this._zoomDelSito(wc, ospite);
    const prima = tab._ospiteVisita;
    tab._ospiteVisita = ospite;
    if (ospite && ospite === prima) return;
    tab._zoomRicordato = false;
    if (!ospite || !(Math.abs(livello) > 0.005)) return;
    tab._zoomRicordato = true;
    ContatoriHomePagina.misura('fatto', 'zoom_ricordato', { incognito: !!this.incognito });
  }
  // Ogni documento di un sito si apre al livello che Filo ricorda per lui, anche in una scheda nuova (#2767): lo zoom
  // del webFrame vale per la sola scheda, e la memoria per sito di Chromium non si accende. Ritorna il livello di adesso.
  _zoomDelSito(wc, ospite, { seIgnoto = null } = {}) {
    let ora = 0;
    try { ora = wc.getZoomLevel() || 0; } catch (_) { ora = 0; }
    const ricordato = (ospite ? this._zoomPerSito.livello(ospite) : null) ?? seIgnoto;
    if (ricordato == null || Math.abs(ricordato - ora) < 1e-6) return ora;
    try { wc.send('filo:zoom-ricordato', ricordato); } catch (_) {}
    return ricordato;
  }
  // Il livello che l'utente ha dato a una scheda di un sito: lo ricorda la memoria, e le altre schede aperte su quel
  // sito con la stessa memoria lo seguono subito, come in Chrome (#2815.2): rimaste indietro, ci saltavano di colpo al
  // primo collegamento seguito. Il livello rimesso dalla memoria non è un ritrovato: lì l'ha scelto l'utente adesso.
  _zoomDatoAlSito(origine, livello) {
    let url = '';
    try { url = origine.getURL(); } catch (_) {}
    const ospite = ospiteDelSito(url);
    const n = Number(livello);
    if (!ospite || !Number.isFinite(n)) return;
    const Z = globalThis.SN_ZOOM;
    this._zoomPerSito.ricorda(ospite, Z ? Z.limita(n) : n);
    this._schedeAlLivelloDelSito([ospite], { tranne: origine });
  }
  // Un sito che la memoria ha appena dimenticato (cronologia cancellata) torna al 100% anche nelle schede aperte.
  _schedeAlLivelloDelSito(ospiti, { tranne = null } = {}) {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || tm._zoomPerSito !== this._zoomPerSito || !Array.isArray(tm.tabs)) continue;
      for (const t of tm.tabs) {
        const wc = t && t.view && t.view.webContents;
        if (!wc || wc === tranne || wc.isDestroyed()) continue;
        let qui = '';
        try { qui = wc.getURL(); } catch (_) {}
        const ospite = ospiteDelSito(qui);
        if (!ospiti.includes(ospite)) continue;
        t._zoomRicordato = false;
        tm._zoomDelSito(wc, ospite, { seIgnoto: 0 });
      }
    }
  }
  // «Rimetti com'era» uno zoom senza schede del sito aperte: si rimette la memoria, da cui il sito ripartirà (#2815.2).
  // Un sito che la memoria non conosce si riapre al 100%. true = adesso il sito riparte da `percentuale`.
  zoomRicordatoSulSito(host, percentuale) {
    const Z = globalThis.SN_ZOOM;
    const voluta = Math.round(Number(percentuale));
    if (!Z || !host || !Number.isFinite(voluta)) return false;
    const ricordato = this._zoomPerSito.livello(host);
    const ora = Z.percentuale(ricordato || 0);
    if (ora === voluta) return true;
    // Dopo una riapertura la memoria non conosce i siti rimasti al 100%: il loro cambio si annulla lo stesso.
    if (ricordato == null && !ZoomPerSito.eUnSito(host)) return false;
    this._zoomPerSito.ricorda(host, Z.limita(Z.livello(voluta)));
    try {
      require('../services/registroCambi').registraZoom({ host, prima: ora, dopo: voluta }, { incognito: !!this.incognito });
    } catch (_) {}
    return true;
  }
  _zoomCambiato(tab, dopo) {
    if (!tab || !tab._zoomRicordato) return;
    tab._zoomRicordato = false;
    if (Math.round(Number(dopo)) === 100) ContatoriHomePagina.misura('disfatto', 'zoom_ricordato', { incognito: !!this.incognito });
  }

  // «Rimetti com'era» uno zoom: sulla scheda di quel sito che si vede, o su un'altra dello stesso sito.
  async zoomSulSito(host, percentuale) {
    const stessi = this.tabs.filter((t) => t.view && ospiteDelloZoom(t.url) === host);
    if (!stessi.length) return false;
    const tab = stessi.find((t) => t.id === this.activeId) || stessi[0];
    const esito = await this.applicaZoom({ percentuale }, tab);
    return !!(esito && !esito.muto);
  }

  _chiediZoom(active, spec) {
    if (!active || !active.view) return Promise.resolve(null);
    // Nessuna risposta è diverso da «non c'è nessuna scheda», e chi riferisce all'utente deve poterlo dire.
    return chiediAllaPagina(active.view.webContents, { canale: 'filo:zoom-key', eco: 'filo:zoom-applicato', dati: spec, attesaMs: 2000 })
      .then((r) => r || { muto: true });
  }
}

module.exports = { AttivazioneSchede };
