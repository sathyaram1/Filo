// La navigazione di una scheda: indirizzo, vista ricreata al cambio di fiducia, indietro e avanti, Ctrl+Tab, i tasti.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { fermaNavigazione, isWebUnsafeNav, titoloInAttesa } = require('./comuni');
const Cookies = require('../services/cookies');
const Permessi = require('../services/permessiPagine');
const FileDelComputer = require('../services/fileDelComputer');
const { fileDellErrore } = FileDelComputer;
const LettorePdf = require('../services/lettorePdf');
const GuardiaAppunti = require('../services/guardiaAppunti');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
const AzioniContate = require('../services/azioniContate');
const Strade = require('../services/contatoriStrade');
const TempiRisposta = require('../services/contatoriTempi');
require('../../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
require('../../shared/tasti');
const { indiceSaltoScheda, comandoNavigazione, comandoNavigazioneFuoriDalCampo } = globalThis.SN_TASTI;
const Storia = require('./storia');
const Arrivo = require('./arrivoPagina');
const SchedeRecenti = require('./schedeRecenti');
const ElencoRecenti = require('../elencoRecenti');

// La regola sta in src/main/tabs/arrivoPagina.js: qui si applica alla scheda.
function segnaPagina(tab, url, modo = {}) {
  tab._arrivo = Arrivo.naviga(tab._arrivo, { url, adesso: Date.now(), ...modo });
  tab.paginaDal = tab._arrivo.dal;
  tab.paginaIgnota = tab._arrivo.ignota;
}

function canGoBack(wc) {
  if (wc.navigationHistory?.canGoBack) return wc.navigationHistory.canGoBack();
  if (typeof wc.canGoBack === 'function') return wc.canGoBack();
  return false;
}

function canGoFwd(wc) {
  if (wc.navigationHistory?.canGoForward) return wc.navigationHistory.canGoForward();
  if (typeof wc.canGoForward === 'function') return wc.canGoForward();
  return false;
}

class NavigazioneSchede {

  // `origine`: come in openTab, per il giudizio sui siti; senza, la pagina d'arrivo non porta un clic.
  navigate(id, url, { origine = null } = {}) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const t0 = Date.now();
    tab._gestoFiloAt = t0;
    // Un indirizzo nuovo chiesto mentre «Riprova» era in volo: il suo esito non è più quello della pagina d'errore.
    tab._riprova = null;
    const target = normalizeUrl(url);
    // SICUREZZA (#248) — come openTab: un loadURL programmatico non emette will-navigate, e qui
    // convergono TUTTI gli handler IPC che rinavigano una scheda. mailto/tel/sms vanno all'OS.
    if (isWebUnsafeNav(target)) {
      fermaNavigazione(target, { win: this.win });
      return;
    }
    if (this._maybeBlockNavigation(tab, target)) return;
    this._rinviataPresa(tab);
    if (origine) tab._sbOrigine = origine;
    // La WebContentsView va RICREATA (non basta un loadURL) quando cambia la
    // partizione (privacy, fra siti diversi) oppure quando si attraversa il
    // confine di fiducia interno↔esterno: il preload e contextIsolation sono
    // fissati alla creazione della view e un loadURL non li rivaluta, quindi
    // riusare la view caricherebbe il contenuto col preload sbagliato.
    const caduta = this._caduta(tab);
    Permessi.navigazioneDiFilo(tab.view.webContents);
    if (caduta || this._needsRecreate(tab, target)) {
      this._recreateView(tab, target, { nuova: true });
    } else {
      tab.view.webContents.loadURL(target);
    }
    AzioniContate.scheda(tab.view.webContents);
    TempiRisposta.misura('apertura', tab.view.webContents, target, { incognito: this.incognito, t0 });
    // #152 — DOPO il caricamento normale, mai prima: senza fornitore resta la
    // connessione diretta già caricata, invece di una scheda appesa.
    this._maybeApplyDomainRule(tab, target);
  }

  _needsRepartition(tab, url) {
    const next = this._partitionForTab(tab, url) || null;
    if (next === (tab.partition || null)) return false;
    // Un passaggio di «Resta connesso» rinviato: lo stesso sito resta nel jar di prima fino al cambio di pagina, così
    // un modulo inviato arriva intero (tabs/tabRestaConnesso.js, _passaggioDopoCambio).
    return !(tab._passaggioRinviato && tab._passaggioRinviato.partition === next);
  }

  // Confine di FIDUCIA: una pagina filo:// nasce col preload privilegiato e il preload non
  // cambia con un loadURL — navigarci un sito esterno gli darebbe chiavi e dati.
  _crossesTrustBoundary(tab, url) {
    const nextInternal = String(this._paginaDi(url) || '').startsWith('filo://');
    return nextInternal !== !!tab.isInternal;
  }

  _needsRecreate(tab, url) {
    return this._crossesTrustBoundary(tab, url) || this._needsRepartition(tab, url);
  }

  // Ricrea la WebContentsView di `tab` nella partizione corretta per `url`,
  // preservando id/posizione/stato attivo. Necessario in privacy ai cambi di
  // sito: la partizione non è modificabile dopo la creazione della view.
  // La cronologia è per-WebContents: le voci della vista vecchia restano nella
  // scheda (tab.storia, src/main/tabs/storia.js), e Indietro e Avanti ci arrivano.
  // `opts.loadUrl` (#327): URL da caricare al posto di `url` — la view resta
  // configurata (preload/partition/isInternal) per `url`. Usato dal recupero
  // crash per mostrare la pagina d'errore in una view pronta a ritentare il sito.
  // `opts.ferma` (#2407): la vista nuova non carica niente finché la scheda non torna davanti (tabs/sospensione.js).
  _recreateView(tab, url, opts = {}) {
    GuardiaAppunti.lasciata(this.win, tab);
    this._rinviataPresa(tab);
    tab._passaggioRinviato = null;
    const wasActive = tab.id === this.activeId;
    if (opts.storia) this._fileDallaStoria(tab, url);
    // Un PDF torna nel lettore (#3490): da Indietro anche quello del web, dalla copia già scesa.
    const carica = this._paginaDi(url, opts.lettore || (opts.storia ? this._copiaPdf(url) : ''));
    const partition = this._partitionForTab(tab, carica);
    // La pagina che la vista vecchia mostrava: se il primo salto della nuova si ferma sulla lista, si torna lì.
    let prima = '';
    try { prima = opts.ritorno ? '' : (tab.view.webContents.getURL() || this._inArrivo(tab).url || ''); } catch (_) {}
    if (!opts.storia) {
      const modo = opts.ritorno ? 'ritorno' : opts.nuova ? 'nuova' : 'stessa';
      tab.storia = Storia.conserva(tab.storia, this._vociDellaVista(tab), modo, url);
    }
    try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
    const vecchia = tab.view.webContents;
    ChiusuraConCaselle.chiudi(vecchia);
    const view = this._makeView(carica, partition, { suppressAutoplay: tab.suppressAutoplay });
    Permessi.passaScheda(vecchia, view.webContents);
    tab.view = view;
    // Rinata su una voce della cronologia: la pagina riprende l'ora in cui era arrivata allora (#826.1).
    tab._arrivoStorico = opts.storia ? view.webContents : null;
    tab._vistaNuova = { wc: view.webContents, prima: /^(https?|filo):/i.test(prima) ? prima : '', meta: { url, titolo: opts.titolo || '' } };
    // La pagina lasciata non c'è più: fino alla risposta la scheda si chiama col sito verso cui va, come alla nascita.
    if (opts.nuova && !opts.loadUrl && /^https?:\/\//i.test(url)) { tab.title = titoloInAttesa(url); tab._titoloInAttesa = true; }
    tab.partition = partition;
    tab.isInternal = carica.startsWith('filo://');
    tab.partitionSite = tab.isInternal ? null : Cookies.registrableOf(url);
    this._wireEvents(tab);
    this._applySecurity(tab);
    // Il silenzio è una scelta dell'utente sulla SCHEDA: la vista nuova nasce
    // con l'audio acceso e va rimessa com'era.
    try { view.webContents.setAudioMuted(!!(tab.muted || tab._giudizio)); } catch (_) {}
    this.win.contentView.addChildView(view);
    if (tab._giudizio) this._nascondiInGiudizio(tab);
    if (wasActive) this.activeId = tab.id;
    // Anche ricreando una scheda NON attiva: senza layout la vista nuova tiene
    // i bounds di default e si disegna sopra quella attiva.
    this.layout();
    // Proxy e ritorno in Italia ricaricano l'indirizzo della scheda senza will-navigate (#590).
    const bloccata = !opts.loadUrl && !opts.ferma && this._decisioneBlocco(tab, url);
    if (opts.ferma) { tab._rinviata = true; tab.loading = false; }
    else if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    else view.webContents.loadURL(opts.loadUrl || carica);
    // Visibilità coerente con lo stato attivo: solo la scheda attiva è visibile,
    // le altre (inclusa la view appena ricreata se non attiva) restano nascoste.
    for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
    if (wasActive) this._tastieraAllaSchedaAttiva();
    this._broadcast();
  }

  // La voce della cronologia a `passo` da quella attuale: la storia della scheda
  // è un cambio d'indirizzo come gli altri, e passa dalla lista (#590).
  _vocePassoStoria(tab, passo) {
    try {
      const h = tab.view.webContents.navigationHistory;
      const voce = h.getEntryAtIndex(h.getActiveIndex() + passo);
      return (voce && voce.url) || '';
    } catch (_) { return ''; }
  }

  // Sulla vista caduta ogni gesto la fa rinascere verso dove chiede, e la rimessa in piedi, che parte solo se la vista è
  // ancora quella caduta, lo lascia stare (#1868). Indirizzo, Ricarica, Indietro, Avanti ed elenco passano di qui.
  _caduta(tab) {
    try { return tab.view.webContents.isCrashed(); } catch (_) { return false; }
  }

  _passoDallaCaduta(tab, passo) {
    const salto = Storia.daCaduta(tab.storia, this._vociDellaVista(tab), passo);
    if (!salto) return false;
    if (passo && this._maybeBlockNavigation(tab, salto.meta.url)) return true;
    tab.storia = salto.storia;
    this._recreateView(tab, salto.meta.url, { storia: true, titolo: salto.meta.titolo });
    AzioniContate.scheda(tab.view.webContents);
    return true;
  }

  goBack(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    if (!canGoBack(tab.view.webContents)) { this._vaiFuori(tab, 'indietro', 0); return; }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, -1)) return;
    const meta = this._vocePassoStoria(tab, -1);
    if (meta && this._maybeBlockNavigation(tab, meta)) return;
    tab._passoStoria = true;
    AzioniContate.scheda(tab.view.webContents);
    if (tab.view.webContents.navigationHistory?.canGoBack()) {
      tab.view.webContents.navigationHistory.goBack();
    } else if (tab.view.webContents.canGoBack?.()) {
      tab.view.webContents.goBack();
    }
  }

  // Indietro/avanti della scheda che l'utente sta guardando. Tutte le porte
  // passano di qui (scorciatoia, barra dei menu, tasti laterali del mouse,
  // scorrimento a due dita su Mac) così "la scheda corrente" e il "non c'è dove
  // andare" hanno una definizione sola (#685).
  navigaCronologia(verso, id) {
    const target = id || this.activeId;
    if (!target) return;
    if (verso === 'avanti') this.goForward(target);
    else this.goBack(target);
  }

  // Cmd+freccia su Mac dalle viste di Filo senza un preload che lo rimandi (la barra in alto, la
  // barra laterale): diventa indietro/avanti solo se lì non si scrive. true = ha navigato.
  async _navigaSeNonScrive(wc, verso, id) {
    try {
      if (await require('../menu').staScrivendo(wc)) return false;
    } catch (_) { return false; }
    this.navigaCronologia(verso, id);
    this._cronologiaDaTasto(verso);
    return true;
  }

  // Indietro e avanti da tastiera (#1468): il tasto del browser e la sua strada.
  _cronologiaDaTasto(verso) {
    Strade.misura('tastoNome', 'alt_freccia', { incognito: this.incognito });
    Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
  }

  // Cmd+freccia che la pagina non ha usato (src/preload/cmd-freccia.js). Vale solo
  // per un tasto vero appena visto passare dal main su quella scheda: è lui che sa
  // se siamo su Mac, e una pagina non deve poter navigare da sé con questo messaggio.
  cmdFrecciaNonUsata(wc, verso) {
    const visto = wc && wc._filoCmdFreccia;
    if (!visto || visto.verso !== verso || Date.now() - visto.t > 3000) return;
    wc._filoCmdFreccia = null;
    const tab = this.tabs.find((t) => t.view && t.view.webContents === wc);
    if (!tab) return;
    this._cronologiaDaTasto(verso);
    this.navigaCronologia(verso, tab.id);
  }

  // ─── Ctrl+Tab (#590.14; per uso recente, #2376) ──────────────────────────
  impostaCtrlTab(v) {
    this._ctrlTab = globalThis.SN_CONST.ctrlTab(v);
    if (this._ctrlTab.modo !== 'recenti') this._fineGiro({ annulla: true });
  }

  _modoCtrlTab() {
    return (this._ctrlTab || globalThis.SN_CONST.ctrlTab(null));
  }

  // Da ogni vista che ha la tastiera (pagina, fila delle schede, barra laterale, riquadri). true = il tasto è preso;
  // 'visto' (solo dalla fila delle schede, `dallaShell`) = fatto, ma lasciato passare: vedi _passoRecenti.
  _tastoCtrlTab(input, tab, { dallaShell = false } = {}) {
    const g = this._giroRecenti;
    if (g.aperto) {
      // Ctrl lasciato porta alla scelta, e così un altro tasto (Ctrl+W chiude la scelta, come nel pannello di Firefox; un
      // tasto senza Ctrl vuol dire che il rilascio s'è perso). Esc annulla.
      if (input.type === 'keyUp' && input.key === 'Control') { this._fineGiro(); return false; }
      if (input.type === 'keyDown' && input.key === 'Escape') { this._fineGiro({ annulla: true }); return true; }
      if (input.type === 'keyDown' && !['Control', 'Shift', 'Tab'].includes(input.key)) this._fineGiro();
    }
    if (input.type !== 'keyDown') return false;
    const T = globalThis.SN_TASTI;
    const qui = this.tabs.indexOf(tab);
    const inBarra = T.indiceSchedaInBarra(input, qui, this.tabs.length);
    const verso = T.versoCtrlTab(input);
    // Un'azione di Filo che l'utente ci aveva messo prima resta sua.
    if ((inBarra == null && !verso) || T.azioneFiloDaTasto(input)) return false;
    const { modo } = this._modoCtrlTab();
    // Spento, Ctrl+Tab resta alla pagina; Ctrl+PagSu e Ctrl+PagGiù seguono sempre la barra.
    if (inBarra == null && modo === 'spento') return false;
    const incognito = !!this.win._filoIncognito;
    if (inBarra != null || modo === 'barra') {
      const vicina = this.tabs[inBarra != null ? inBarra : T.indiceSchedaVicina(input, qui, this.tabs.length)];
      if (vicina && vicina !== tab) AzioniContate.azione('switch-tab-next-prev', () => this.activate(vicina.id), { incognito });
      return true;
    }
    this._passoRecenti(verso, { dallaShell });
    return dallaShell ? 'visto' : true;
  }

  // Un Tab con Ctrl giù: il primo apre il giro (l'elenco aspetta che Ctrl resti giù), i seguenti scorrono l'elenco.
  // Chromium, preso un tasto, non fa più vedere alla stessa vista nessun rilascio fino al tasto dopo: il rilascio di Ctrl
  // si perderebbe. Per questo la tastiera passa alla fila delle schede, dove i Tab del giro passano senza essere presi
  // (la fila non ne fa niente) e il rilascio arriva; alla fine torna alla scheda davanti.
  _passoRecenti(verso, { dallaShell = false } = {}) {
    const g = this._giroRecenti;
    const primo = !g.aperto;
    const ids = primo ? SchedeRecenti.perUso(this.tabs, this.activeId).map((t) => t.id) : null;
    if (g.passo(ids, verso) == null) return;
    if (!dallaShell) {
      this._giroDallaPagina = true;
      try { this.win.webContents.focus(); } catch (_) {}
    }
    if (!primo) {
      if (ElencoRecenti.aperto(this.win)) ElencoRecenti.scegli(this.win, g.indice);
      else this._mostraElenco();
      return;
    }
    ElencoRecenti.prepara(this.win);
    clearTimeout(this._timerElenco);
    this._timerElenco = setTimeout(() => { if (g.aperto) this._mostraElenco(); }, this._modoCtrlTab().elencoMs);
  }

  _mostraElenco() {
    clearTimeout(this._timerElenco);
    const g = this._giroRecenti;
    if (!g.aperto) return;
    const voci = g.lista.map((id) => {
      const t = this.tabs.find((x) => x.id === id) || {};
      let indirizzo = '';
      try { if (/^https?:/i.test(t.url || '')) indirizzo = new URL(t.url).hostname.replace(/^www\./i, ''); } catch (_) {}
      return { titolo: t.title || t.url || '', indirizzo, icona: t.favicon || '' };
    });
    ElencoRecenti.mostra(this.win, voci, g.indice, { scegli: (i) => { g.punta(i); this._fineGiro(); } });
  }

  // Chiude il giro: porta davanti la scheda scelta, o con `annulla` resta dov'era.
  _fineGiro({ annulla = false } = {}) {
    clearTimeout(this._timerElenco);
    const g = this._giroRecenti;
    if (!g || !g.aperto) return;
    const id = g.chiudi({ annulla });
    ElencoRecenti.nascondi(this.win);
    const dallaPagina = this._giroDallaPagina;
    this._giroDallaPagina = false;
    if (id && id !== this.activeId && this.tabs.some((t) => t.id === id)) {
      AzioniContate.azione('switch-tab-next-prev', () => this.activate(id), { incognito: !!this.win._filoIncognito });
    }
    // Partito da una pagina, la tastiera torna alla scheda davanti, nuova o quella di prima; a finestra lasciata, quando
    // ci si torna.
    if (!dallaPagina) return;
    if (this.win.isFocused()) this._tastieraAllaSchedaAttiva({ ancheDallaShell: true });
    else this.win.once('focus', () => { if (!this._giroRecenti.aperto) this._tastieraAllaSchedaAttiva({ ancheDallaShell: true }); });
  }

  // Una scheda chiusa durante il giro esce dall'elenco.
  _recentiSenza(id) {
    const g = this._giroRecenti;
    if (!g || !g.aperto) return;
    g.togli(id);
    if (!g.aperto) { clearTimeout(this._timerElenco); ElencoRecenti.nascondi(this.win); } else if (ElencoRecenti.aperto(this.win)) this._mostraElenco();
  }

  // I tasti del browser (#404, #685) da qualunque vista della finestra abbia il fuoco: la scheda, e la barra
  // laterale aperta da tastiera (#871 giro 9). `tab` è la scheda su cui agire. true = preso.
  tastoDelBrowser(input, tab) {
    if (!input || !tab) return false;
    // La tastiera può restare un attimo su una scheda di dietro che si carica (#871.5): i tasti valgono per quella davanti.
    if (tab.id !== this.activeId && this.tabs.includes(tab)) tab = this.tabs.find((t) => t.id === this.activeId) || tab;
    // I tasti di chi arriva da un altro browser, per nome (#1468): anche quelli che Filo non usa.
    if (input.type === 'keyDown') Strade.misura('tasto', input, { incognito: this.incognito });
    // Ctrl+Tab, Ctrl+Shift+Tab (#590.14, per uso recente #2376) e Ctrl+PagSu/PagGiù, compreso il rilascio di Ctrl.
    if (this._tastoCtrlTab(input, tab)) return true;
    // Il tasto che ha chiuso un giro vale per la scheda scelta.
    if (tab.id !== this.activeId) tab = this.tabs.find((t) => t.id === this.activeId) || tab;
    // F12 e la scorciatoia dei browser, anche dalla barra: solo sui siti e con l'impostazione accesa (#981).
    if (tab.view && require('../strumentiSviluppo').tasto(tab.view.webContents, input)) return true;
    // Salto alla N-esima scheda: Alt+cifra su Windows/Linux, Cmd+cifra su
    // Mac (lì Opzione+cifra scrive un simbolo, e prendercela impediva di
    // digitarlo). Quale combinazione sia, e come si chiama nell'elenco delle
    // scorciatoie, lo decide un posto solo: src/shared/tasti.js.
    // Intercettiamo qui (per-webContents) invece che con un globalShortcut
    // OS-wide, così la combinazione resta disponibile alle altre app.
    if (input.type === 'keyDown') {
      // Il numero di schede serve alla regola: su Mac la cifra 9 è "l'ultima
      // scheda", perché lo 0 lì è lo zoom e non può essere anche la decima.
      const idx = indiceSaltoScheda(input, undefined, this.tabs.length);
      if (idx != null) {
        const target = this.tabs[idx];
        if (target) {
          AzioniContate.azione('switch-tab-by-number', () => this.activate(target.id), { incognito: !!this.win._filoIncognito });
          return true;
        }
      }
    }
    // Indietro e avanti (#685). Qui, nel main, e non nel content script:
    // `before-input-event` arriva PRIMA che il documento veda il tasto, così
    // la combinazione vale anche con un campo di testo a fuoco e anche sulle
    // pagine dove i content script non girano (le filo:// e quelle bloccate).
    // Quale combinazione sia lo decide src/shared/tasti.js: su Mac è Cmd+[ e
    // Cmd+], perché lì Opzione+freccia muove il cursore.
    if (input.type === 'keyDown') {
      const verso = comandoNavigazione(input);
      if (verso) {
        Strade.misura('cronologia', verso, 'alt_freccia', { incognito: this.incognito });
        AzioniContate.azione('navigate-back-forward', () => this.navigaCronologia(verso, tab.id), { incognito: !!this.win._filoIncognito });
        return true;
      }
    }
    // #404 — Ctrl/Cmd+T/W/L/R "da browser". La shell (src/renderer/shell.js)
    // le gestisce nel keydown della barra, ma quel keydown NON riceve eventi
    // quando il focus è dentro una pagina (WebContentsView): risultato, le
    // scorciatoie erano morte proprio mentre si naviga un sito — il caso più
    // comune. Come per il salto di scheda qui sopra, le intercettiamo per-webContents
    // così valgono anche dalle pagine. In un browser questi tasti sono
    // riservati alla shell e vincono SEMPRE sulla pagina: preventDefault li
    // toglie al contenuto (niente doppio reload su Ctrl+R, ecc.). Escludiamo
    // Alt per non catturare AltGr (Ctrl+Alt su Windows), che sui layout
    // europei serve a digitare caratteri mentre si scrive nella pagina.
    // `tab` è la scheda davanti, quella che l'utente sta guardando.
    if (input.type === 'keyDown' && (input.control || input.meta) && !input.alt) {
      const k = String(input.key || '').toLowerCase();
      const conta = (azione, fn) => { AzioniContate.azione(azione, fn, { incognito: !!this.win._filoIncognito }); return true; };
      // Con Shift riapre l'ultima scheda chiusa, come in ogni browser (#1476); tenuto premuto non svuota l'archivio.
      const strada = (azione) => Strade.misura('azione', azione, 'scorciatoia', { incognito: this.incognito });
      if (k === 't' && input.shift) return input.isAutoRepeat || conta('reopen-closed-tab', () => this.riapriChiusa({ tasto: 'ctrl_shift_t' }).catch(() => {}));
      if (k === 't') { strada('newTab'); return conta('new-tab', () => this.openTab('filo://newtab/')); }
      if (k === 'w') return conta('close-tab', () => this.closeTab(tab.id, { via: 'ctrl_w' }));
      if (k === 'l') return conta('address-bar', () => this.vaiAScrivereUnIndirizzo({ tasto: 'ctrl_l' }));
      if (k === 'r') { strada('reload'); return conta('reload', () => this.reload(tab.id)); }
    }
    return false;
  }
  // Le pagine dietro (o davanti) nella cronologia della scheda, dalla più vicina: il tasto destro su
  // Indietro e Avanti della barra laterale le elenca, e sceglierne una ci torna con vaiAllaVoce.
  vociCronologia(verso, id) {
    const tab = this.tabs.find((t) => t.id === (id || this.activeId));
    const h = tab && tab.view.webContents.navigationHistory;
    if (!h || typeof h.getEntryAtIndex !== 'function') return [];
    const attiva = h.getActiveIndex();
    const passo = verso === 'avanti' ? 1 : -1;
    const out = [];
    for (let i = attiva + passo; i >= 0 && i < h.length(); i += passo) {
      const e = h.getEntryAtIndex(i);
      if (e) out.push({ indice: i, titolo: String(e.title || ''), url: String(e.url || '') });
    }
    return [...out, ...Storia.elenco(tab.storia, verso, h.length())];
  }

  vaiAllaVoce(id, indice) {
    const tab = this.tabs.find((t) => t.id === id);
    const h = tab && tab.view.webContents.navigationHistory;
    const i = Math.round(Number(indice));
    if (!h || !Number.isFinite(i) || i === h.getActiveIndex()) return;
    tab._gestoFiloAt = Date.now();
    const f = Storia.fuori(i, h.length());
    if (f) { this._vaiFuori(tab, f.verso, f.k); return; }
    if (this._caduta(tab)) {
      const vista = this._vociDellaVista(tab);
      const dove = vista.indici.indexOf(i);
      if (dove >= 0 && this._passoDallaCaduta(tab, dove - vista.attiva)) return;
    }
    tab._passoStoria = true;
    h.goToIndex(i);
  }

  // ── la cronologia oltre la vista (src/main/tabs/storia.js) ──
  _urlUtente(raw, wc = null) {
    const NE = globalThis.SN_NET_ERROR;
    return (NE && NE.targetOf(raw)) || fileDellErrore(raw, wc) || LettorePdf.originale(raw) || raw;
  }

  _copiaPdf(url) {
    const copia = LettorePdf.copiaDi(url, require('../services/downloads').scopeOfWindow(this.win));
    return copia === url ? '' : copia;
  }

  // La pagina che la vista appena nata sta ancora caricando: fino al primo commit la sua cronologia è vuota.
  _inArrivo(tab) {
    const n = tab && tab._vistaNuova;
    return (n && tab.view && n.wc === tab.view.webContents && n.meta) || { url: '' };
  }

  // Chiusa prima che risponda, una scheda partita verso un sito si ricorda e si archivia su quel sito, non sulla
  // pagina lasciata, che la vista nuova non mostra più (#2934.1).
  _indirizzoDaRicordare(tab) {
    const inArrivo = this._inArrivo(tab).url;
    if (inArrivo) return inArrivo;
    return typeof tab.url === 'string' ? tab.url : '';
  }

  _vociDellaVista(tab) {
    const inArrivo = this._inArrivo(tab);
    try {
      const h = tab.view.webContents.navigationHistory;
      const entries = [];
      for (let i = 0; i < h.length(); i++) entries.push(h.getEntryAtIndex(i) || {});
      return Storia.vociDellaVista(entries, h.getActiveIndex(), (u) => this._urlUtente(u, tab.view.webContents), inArrivo);
    } catch (_) { return Storia.vociDellaVista([], 0, (u) => u, inArrivo); }
  }

  // La cronologia intera della scheda per chi la tiene oltre la sessione: archivio e sessione salvata (#2886.3).
  _storiaDaConservare(tab) {
    try { return Storia.perConservare(Storia.conserva(tab.storia, this._vociDellaVista(tab), 'stessa', String(tab.url || ''))); } catch (_) { return null; }
  }

  // Indietro e Avanti hanno dove andare: nella vista, o nella cronologia che la scheda ha tenuto da quelle di prima.
  puoTornare(tab, verso, wc = tab && tab.view && tab.view.webContents) {
    if (!tab || !wc) return false;
    let inVista = false;
    try { inVista = verso === 'avanti' ? canGoFwd(wc) : canGoBack(wc); } catch (_) {}
    const s = tab.storia;
    return inVista || !!(s && (verso === 'avanti' ? s.dopo : s.prima).length);
  }

  _vaiFuori(tab, verso, k) {
    const salto = Storia.salta(tab.storia, this._vociDellaVista(tab).voci, verso, k);
    if (!salto) return false;
    if (this._maybeBlockNavigation(tab, salto.meta.url)) return true;
    tab.storia = salto.storia;
    this._recreateView(tab, salto.meta.url, { storia: true, titolo: salto.meta.titolo });
    return true;
  }

  // Ogni cambio di voce della vista in primo piano passa di qui, e una regola sola (Storia.movimento) ne dà i due esiti:
  // una pagina nuova toglie il davanti tenuto fuori dalla vista, e l'ora d'arrivo della pagina segue lo stesso passo
  // (#1717.1). Passo è anche quello chiesto da Filo (Indietro, Avanti, l'elenco) o la vista rinata su una voce.
  // `documento`: arriva un documento nuovo; altrimenti la pagina resta quella arrivata allora (pushState, ancora).
  _misuraStoria(tab, wc, url, { documento = false } = {}) {
    let ora = null;
    let vista = null;
    try {
      vista = this._vociDellaVista(tab);
      ora = { wc, ...this._statiDellaVista(wc), zeroVoce: vista.indici[0] === 0 };
    } catch (_) { return; }
    const prima = tab._misuraStoria && tab._misuraStoria.wc === wc ? tab._misuraStoria : null;
    const passo = tab._passoStoria || tab._arrivoStorico === wc;
    const mossa = Storia.movimento(prima, ora, passo);
    if (mossa === 'nuova' && tab.storia && tab.storia.dopo.length) tab.storia = { prima: tab.storia.prima, dopo: [] };
    // La voce scartata da Chromium porta via la sua ora, e quelle dopo scendono di un posto con le loro voci.
    if (!passo && prima && prima.zeroVoce && Storia.scartata(prima, ora)) {
      tab._arrivo = Arrivo.scala(tab._arrivo, (tab.storia && tab.storia.prima.length) || 0);
    }
    tab._misuraStoria = ora;
    tab._passoStoria = false;
    if (tab._arrivoStorico === wc) tab._arrivoStorico = null;
    let pos = null;
    try { pos = Storia.posizione(tab.storia, vista, ora.a); } catch (_) {}
    segnaPagina(tab, url, { inPagina: !documento, storico: mossa === 'storia', pos });
  }

  // Lo stato che Chromium tiene per ogni voce distingue il ritorno di una voce da una voce nuova allo stesso indirizzo,
  // e la voce che scarta oltre il suo tetto di 50 (#1717.1).
  _statiDellaVista(wc) {
    const h = wc.navigationHistory;
    const n = h.length();
    const a = h.getActiveIndex();
    const voce = (i) => (i >= 0 && i < n ? h.getEntryAtIndex(i) : null) || {};
    const stato = (i) => String(voce(i).pageState || '');
    return { n, a, url: String(voce(a).url || ''), avanti: String(voce(a + 1).url || ''), stato: stato(a), statoAvanti: stato(a + 1), statoZero: stato(0), statoUno: stato(1) };
  }

  // Lo stato di una voce che si lascia arriva a Chromium anche dopo l'arrivo della pagina seguente: si rilegge alla
  // partenza del passo dopo, quando c'è.
  _rileggiStatiStoria(tab, wc) {
    const prima = tab._misuraStoria;
    if (!prima || prima.wc !== wc) return;
    try {
      const s = this._statiDellaVista(wc);
      if (s.n === prima.n && s.a === prima.a) tab._misuraStoria = { ...prima, avanti: s.avanti, statoAvanti: s.statoAvanti, statoUno: s.statoUno };
    } catch (_) {}
  }

  goForward(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    if (!canGoFwd(tab.view.webContents)) { this._vaiFuori(tab, 'avanti', 0); return; }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, 1)) return;
    const meta = this._vocePassoStoria(tab, 1);
    if (meta && this._maybeBlockNavigation(tab, meta)) return;
    tab._passoStoria = true;
    AzioniContate.scheda(tab.view.webContents);
    if (tab.view.webContents.navigationHistory?.canGoForward()) {
      tab.view.webContents.navigationHistory.goForward();
    } else if (tab.view.webContents.canGoForward?.()) {
      tab.view.webContents.goForward();
    }
  }

  reload(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab._gestoFiloAt = Date.now();
    // Una scheda ancora in coda non ha niente da ricaricare: chi lo chiede la vuole adesso.
    if (tab._rinviata) {
      if (!this.codaRiapertura.subito(tab)) this._caricaRinviata(tab);
      return;
    }
    if (this._caduta(tab) && this._passoDallaCaduta(tab, 0)) return;
    // #327 — parità di cammini: ricaricare una scheda che mostra la pagina
    // d'errore deve RITENTARE il sito fallito (come il bottone "Riprova"),
    // non ricaricare la pagina d'errore stessa.
    const NE = globalThis.SN_NET_ERROR;
    let current = '';
    try { current = tab.view.webContents.getURL() || ''; } catch (_) {}
    const target = NE && NE.targetOf(current);
    // La pagina «Sito bloccato» ricaricata resta sé stessa finché il sito è in lista (#590).
    if (NE && NE.isBlockedPageUrl(current) && this._decisioneBlocco(tab, target)) {
      try { tab.view.webContents.reload(); } catch (_) {}
      return;
    }
    // Un PDF del web si riscarica: chi ricarica vuole la versione di adesso, non la copia già scesa.
    const delWeb = LettorePdf.daRiscaricare(current);
    if (this._maybeBlockNavigation(tab, target || delWeb || current)) return;
    if (delWeb) { this._recreateView(tab, delWeb); return; }
    AzioniContate.scheda(tab.view.webContents);
    // Chi ricarica accetta di perdere il testo: il passaggio di «Resta connesso» rinviato si fa adesso.
    if (!target && tab._passaggioRinviato) {
      this._passaggioDopoCambio(tab, { chiesta: true });
      return;
    }
    if (target) {
      this._segnaRiprova(tab, current);
      try { tab.view.webContents.loadURL(target); } catch (_) {}
      return;
    }
    const file = fileDellErrore(current, tab.view.webContents);
    if (file) {
      try { tab.view.webContents.loadURL(file); } catch (_) {}
      return;
    }
    tab.view.webContents.reload();
  }
}

module.exports = { NavigazioneSchede };
