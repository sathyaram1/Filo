// Lo stato delle schede verso la shell e il disco: la fotografia, il salvataggio e la riapertura della sessione.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const { letturaNota, letturaValida, visioneNota } = require('./comuni');
require('../../shared/audioState');
const { ultimoSuono } = globalThis.SN_AUDIO_STATE;
const Permessi = require('../services/permessiPagine');
const FileDelComputer = require('../services/fileDelComputer');
const ContatoriFinestra = require('../services/contatoriFinestra');
const Strade = require('../services/contatoriStrade');
const { CodaRiapertura, perVicinanza } = require('./codaRiapertura');
const Storia = require('./storia');
const Arrivo = require('./arrivoPagina');
const TitoloHome = require('../services/titoloHome');
// La sessione scritta per ultima, in JSON: la chiave è una sola per tutte le finestre, quindi anche il ricordo.
let sessioneScritta = null;

// Il riordino della riapertura parte un attimo dopo che la coda ha caricato tutto (i siti a pagina unica riempiono
// il testo dopo la fine del caricamento) e quando le pagine hanno detto il loro colore: il favicon può metterci 3 s.
const TRIAGE_DOPO_CODA_MS = 1500;

// L'apertura salvata nella sessione, se è una data vera e non nel futuro; sennò la scheda riparte da adesso.
// L'id salvato di una scheda torna solo se ha la forma di quelli che Filo dà, e nessuna scheda aperta lo porta.
const ID_SCHEDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idRimettibile(v) {
  return typeof v === 'string' && ID_SCHEDA.test(v) ? v : null;
}

function aperturaValida(v) {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) && t > 0 && t <= Date.now() + 60_000 ? new Date(t).toISOString() : null;
}

// La frase a metà nella casella della home (#4308). Oltre il tetto ogni aggiornamento della barra riscriverebbe megabyte:
// non si tiene, e chi spegne il computer lo sa (`_casellaPersa`).
const CASELLA_MAX = 200_000;
const eHome = (tab) => /^filo:\/\/newtab\//i.test(String(tab.url || ''));
function casellaValida(v) {
  if (!v || typeof v.testo !== 'string' || !v.testo.trim() || v.testo.length > CASELLA_MAX) return null;
  const pezzi = Array.isArray(v.pezzi) ? v.pezzi.filter((p) => typeof p === 'string') : [];
  return { testo: v.testo, daFuori: v.daFuori === true, daModello: v.daModello === true, pezzi: pezzi.join('').length > CASELLA_MAX ? [] : pezzi };
}

class SessioneSchede {
  segnaCasella(tab, v) {
    tab._casella = casellaValida(v);
    tab._casellaPersa = v.piena === true && (v.intera !== true || !tab._casella);
    this._persistSession();
  }

  casellaDaConservare(tab) { return (eHome(tab) && tab._casella) || null; }

  // Nella home c'è qualcosa che alla riapertura non tornerebbe.
  casellaPersa(tab) { return eHome(tab) && tab._casellaPersa === true; }

  // ─── rilevamento siti pericolosi ─────────────────────────────────────────
  // (vedi src/main/services/safebrowse/ e src/main/tabs/tabSafebrowse.js).
  // I metodi safebrowse sono estratti in tabSafebrowse.js e installati sul
  // prototype in fondo a questo file (mixin); l'avviso lo disegna avvisoSito.js.


  snapshot() {
    return {
      activeId: this.activeId,
      tabs: this.tabs.map((t) => ({
        id: t.id,
        title: t.title,
        url: t.url,
        favicon: t.favicon,
        // Il sito ha detto di non averne una (#4472): la scheda mostra la sua iniziale.
        senzaIcona: !!t.senzaIcona,
        // Il titolo della conversazione di una Home, al posto di «Home».
        conversazione: TitoloHome.titolo(t),
        // In coda la pagina non è pronta (le anteprime aspettano) ma non sta caricando: niente rotella (#1127).
        loading: t.loading && !t._rinviata,
        canBack: t.canBack,
        canFwd: t.canFwd,
        muted: !!t.muted,
        bloccata: !!t.bloccata,
        // Il sito che Filo osserva in questa scheda (#2876): il segno sulla linguetta e la voce del tasto destro.
        osservata: t.osservata || null,
        // In un'app di messaggi, quali chat (#2984).
        osservataChat: t.osservataChat || null,
        osservabile: !globalThis.SN_OSSERVA.nonOsservabile({ url: t.url, incognito: !!this.incognito, interna: !!t.isInternal }),
        color: t.color || null,
        identityColor: t.identityColor || null,
        openedAt: t.openedAt || null,
        lastActiveAt: t.lastActiveAt || null,
        lastInteractionAt: t.lastInteractionAt || null,
        audible: !!t.audible,
        // Il lettore audio (#3492): la linguetta lo ferma e lo riprende.
        ascolto: t._lettore ? { suona: t._lettore.suona, prossimo: t._lettore.prossimo } : null,
        scrollPct: typeof t.scrollPct === 'number' ? t.scrollPct : 0,
        formDirty: !!t.formDirty,
        isInternal: t.isInternal,
        proxy: t.proxy ? { country: t.proxy.country, tier: t.proxy.tier } : null,
        // Banner dei cookie del sito, per il menu della scheda: null se Filo non li gestisce qui.
        cookies: this._cookieState(t),
        // «Resta connesso qui» (Privacy massima e Automatico): null se la voce non va mostrata.
        connesso: this._connessoState(t),
        // «Dimentica questo sito adesso» (#756.1): il sito, o null se la voce non va mostrata.
        dimentica: this._sitoDaDimenticare(t),
        // Cosa il sito della pagina ha avuto o si è visto negare (#586): il segno sulla scheda.
        permessi: Permessi.segniDi(t.view && t.view.webContents),
      })),
    };
  }

  _broadcast() {
    ContatoriFinestra.misura('schede', { incognito: this.incognito });
    this.anteprime.pota(new Set(this.tabs.map((t) => t.id)));
    this.codaRiapertura.pota(this.tabs);
    // La shell è il primary webContents della BrowserWindow.
    try {
      if (!this._iconeInviate) this._iconeInviate = new Map();
      this.win.webContents.send('tabs:updated', this._snapshotPerFila(this._iconeInviate));
    } catch (_) { /* shell non ancora caricata */ }
    this.barra.aggiornaNav();
    this.barraIndirizzo.aggiorna();
    if (this.filaSchermoIntero) this.filaSchermoIntero.aggiorna();
    this._annunciaVista();
    this._persistSession();
  }

  // Alla barra un'icona viaggia solo quando cambia: rispedirle tutte a ogni aggiornamento la bloccava con icone pesanti (#1083).
  // Chi la riceve riprende le altre dall'ultimo snapshot; quello chiesto con tabs:snapshot resta intero.
  // `inviate`: le icone già mandate a chi la riceve (id → icona), una mappa per ogni fila, aggiornata qui.
  _snapshotPerFila(inviate) {
    const snap = this.snapshot();
    const prima = new Map(inviate);
    inviate.clear();
    for (const t of snap.tabs) {
      inviate.set(t.id, t.favicon);
      if (t.favicon && prima.get(t.id) === t.favicon) {
        delete t.favicon;
        t.faviconUguale = true;
      }
    }
    return snap;
  }

  // ─── persistenza sessione (riapri i tab alla riapertura di Filo) ──────────

  // `colors` è allineato indice-per-indice a `tabs`: fa ripartire la barra già tinta e dà i
  // dati al riordino cromatico. Un salvataggio vecchio senza `colors` regge.
  sessionState() {
    // Una scheda seguita da Filo (l'accesso a Google, #1123) è un passaggio: riaperta dopo un riavvio porterebbe a un
    // ritorno che non ascolta più. Quando Filo smette di seguirla diventa dell'utente e si salva.
    const kept = this.tabs
      .filter((t) => typeof t.url === 'string' && t.url && t.url !== 'about:blank' && !t._sorvegliante);
    const tabs = kept.map((t) => t.url);
    const colors = kept.map((t) => t.identityColor || null);
    // Dopo un riavvio la scheda è ancora quella aperta allora: l'Aiuto risponde a «quando l'ho aperta?» (#826).
    const aperte = kept.map((t) => t.openedAt || null);
    const pagine = kept.map((t) => t.paginaDal || null);
    // Una pagina ritrovata nella cronologia senza la sua ora resta senza ora anche dopo (#826.1).
    const ignote = kept.map((t) => (t.paginaIgnota ? true : null));
    // L'ultima volta che l'utente l'ha toccata: alla riapertura la pulizia vede l'inattività vera (#1618). Al minuto,
    // così i gesti non riscrivono la sessione a ogni aggiornamento della barra (#1089).
    const usate = kept.map((t) => (t.lastInteractionAt > 0 ? new Date(Math.floor(t.lastInteractionAt / 60_000) * 60_000).toISOString() : null));
    // Riaperta, la scheda resta quella di prima anche per il filo (#1561): le sue visite portano questo id.
    const ids = kept.map((t) => t.id);
    // Quando ha suonato l'ultima volta, al minuto come `usate`: dopo un riavvio «rimettimi la musica» la ritrova (#1397).
    const audio = kept.map((t) => (ultimoSuono(t) > 0 ? new Date(Math.floor(ultimoSuono(t) / 60_000) * 60_000).toISOString() : null));
    // Fin dove era arrivata la lettura: la pulizia alla riapertura distingue l'articolo a metà, e la pagina riparte da lì.
    // Lo 0 non si scrive: «scroll 0%» direbbe al riordino «letta in parte», e terrebbe la pagina mai cominciata.
    const letture = kept.map((t) => letturaValida(letturaNota(t)) || null);
    const visioni = kept.map((t) => letturaValida(visioneNota(t)) || null);
    // #2086 — il blocco sopravvive al riavvio.
    const bloccate = kept.map((t) => (t.bloccata ? true : null));
    // Il capitolo di un indice torna con la cartella dell'indice (#1905.11).
    const basi = kept.map((t) => FileDelComputer.baseDi(t._fileConcesso, t.url));
    // Indietro e Avanti tornano dopo un riavvio (#2886.3).
    const storie = kept.map((t) => this._storiaDaConservare(t));
    const caselle = kept.map((t) => this.casellaDaConservare(t));
    const conversazioni = kept.map((t) => TitoloHome.daConservare(t));
    let activeIndex = kept.findIndex((t) => t.id === this.activeId);
    if (activeIndex < 0) activeIndex = 0;
    return { tabs, colors, aperte, pagine, ignote, usate, ids, audio, letture, visioni, bloccate, ...(basi.some(Boolean) ? { basi } : {}),
      ...(storie.some(Boolean) ? { storie } : {}), ...(caselle.some(Boolean) ? { caselle } : {}),
      ...(conversazioni.some(Boolean) ? { conversazioni } : {}), activeIndex };
  }

  _sessionKey() {
    return globalThis.SN_CONST?.STORAGE_KEYS?.OPEN_TABS || 'sn_open_tabs';
  }

  // Salvataggio con debounce: _broadcast scatta spesso (load, titolo, favicon), e titolo, icona e
  // caricamento non cambiano la sessione: se è uguale a quella scritta non si riscrive (#1089).
  _persistSession() {
    if (!this._sessioneScrivibile()) return;
    clearTimeout(this._sessionTimer);
    this._sessionTimer = null;
    if (JSON.stringify(this.sessionState()) === sessioneScritta) return;
    this._sessionTimer = setTimeout(() => {
      this._sessionTimer = null;
      if (this._sessioneScrivibile()) this._scriviSessione(this.sessionState());
    }, 400);
  }

  // Non scrive la sessione l'incognito, né chi non ha ancora riaperto quella salvata, né una finestra chiusa: le sue
  // schede si smontano una alla volta e la riscriverebbero a metà sopra quella buona (#2191).
  _sessioneScrivibile() {
    return !this.incognito && !this._restoring && !this._sessioneDaLeggere && !this._sessioneChiusa;
  }

  _scriviSessione(stato) {
    const testo = JSON.stringify(stato);
    if (testo === sessioneScritta) return;
    sessioneScritta = testo;
    try {
      Promise.resolve(globalThis.SN_STORAGE?.setRaw?.(this._sessionKey(), stato))
        .catch(() => { if (sessioneScritta === testo) sessioneScritta = null; });
    } catch (_) { sessioneScritta = null; }
  }

  // La finestra se ne va: la sessione è quella di adesso, scritta subito (il debounce la perderebbe), e da qui non
  // cambia più. Idempotente: la chiama la chiusura accettata e, di riserva, `closed`.
  chiudiSessione() {
    if (this._sessioneChiusa) return;
    clearTimeout(this._sessionTimer);
    this._sessionTimer = null;
    this._statoAllaChiusura = this._sessioneScrivibile() ? this.sessionState() : null;
    this._sessioneChiusa = true;
    if (this._statoAllaChiusura) this._scriviSessione(this._statoAllaChiusura);
  }

  // Quello che l'uscita scrive per questa finestra, o null se non deve scrivere niente.
  statoPerLUscita() {
    if (this._sessioneChiusa) return this._statoAllaChiusura;
    return this._sessioneScrivibile() ? this.sessionState() : null;
  }

  // Ritorna false se non c'era niente da ripristinare: allora il chiamante apre
  // una scheda vuota. `comeEra`: il segno di un aggiornamento fatto da solo (riaperturaDopoAggiornamento.js).
  async restoreSession({ comeEra = null } = {}) {
    if (this.incognito) return false; // incognito: nessuna sessione da ripristinare
    await this._preferenzaAnteprime;
    const t0 = Date.now();
    const contatori = globalThis.SN_CONTATORI_MAIN;
    let letturaFallita = false;
    let urls = [];
    let colors = [];
    const aperte = [];
    const pagine = [];
    const usate = [];
    const audio = [];
    const ids = [];
    const letture = [];
    const visioni = [];
    const bloccate = [];
    const ignote = [];
    const basi = [];
    const storie = [];
    const caselle = [];
    const conversazioni = [];
    let activeIndex = 0;
    try {
      const saved = await globalThis.SN_STORAGE?.getRaw?.(this._sessionKey(), null);
      if (saved && Array.isArray(saved.tabs)) {
        // url e colori si filtrano INSIEME, o `colors[i]` finisce sulla scheda
        // sbagliata.
        const savedColors = Array.isArray(saved.colors) ? saved.colors : [];
        const savedAperte = Array.isArray(saved.aperte) ? saved.aperte : [];
        const savedPagine = Array.isArray(saved.pagine) ? saved.pagine : [];
        const savedUsate = Array.isArray(saved.usate) ? saved.usate : [];
        const savedAudio = Array.isArray(saved.audio) ? saved.audio : [];
        const savedIds = Array.isArray(saved.ids) ? saved.ids : [];
        const savedLetture = Array.isArray(saved.letture) ? saved.letture : [];
        const savedVisioni = Array.isArray(saved.visioni) ? saved.visioni : [];
        const savedBloccate = Array.isArray(saved.bloccate) ? saved.bloccate : [];
        const savedIgnote = Array.isArray(saved.ignote) ? saved.ignote : [];
        const savedBasi = Array.isArray(saved.basi) ? saved.basi : [];
        const savedStorie = Array.isArray(saved.storie) ? saved.storie : [];
        const savedCaselle = Array.isArray(saved.caselle) ? saved.caselle : [];
        const savedConversazioni = Array.isArray(saved.conversazioni) ? saved.conversazioni : [];
        saved.tabs.forEach((u, i) => {
          if (typeof u === 'string' && u) {
            urls.push(u);
            colors.push(savedColors[i] || null);
            aperte.push(aperturaValida(savedAperte[i]));
            pagine.push(aperturaValida(savedPagine[i]));
            usate.push(aperturaValida(savedUsate[i]));
            audio.push(aperturaValida(savedAudio[i]));
            ids.push(idRimettibile(savedIds[i]));
            letture.push(letturaValida(savedLetture[i]) || null);
            visioni.push(letturaValida(savedVisioni[i]) || null);
            bloccate.push(savedBloccate[i] === true);
            ignote.push(savedIgnote[i] === true);
            basi.push(typeof savedBasi[i] === 'string' && /^file:/i.test(savedBasi[i]) ? savedBasi[i] : null);
            storie.push(Storia.perConservare(savedStorie[i]));
            caselle.push(casellaValida(savedCaselle[i]));
            conversazioni.push(TitoloHome.valida(savedConversazioni[i]));
          }
        });
        if (Number.isInteger(saved.activeIndex)) activeIndex = saved.activeIndex;
      }
    } catch (_) { letturaFallita = true; }
    this._sessioneDaLeggere = false;
    // L'esito della riapertura e i suoi tempi vanno ai contatori anonimi (#1466).
    if (!urls.length) {
      try { contatori?.sessione({ esito: letturaFallita ? 'lettura_fallita' : 'niente' }); } catch (_) {}
      return false;
    }

    this._restoring = true;
    this._riapertaAlle = Date.now();
    const nate = [];
    let target = null;
    try {
      // #145 — suppressAutoplay: i media delle tab ripristinate restano in pausa
      // al boot (niente più video YouTube che ripartono tutti insieme).
      // #1127 — nascono tutte senza caricarsi: la coda carica prima quella in vista, poi le vicine.
      const perIndice = urls.map((url, i) => {
        // Una scheda su un sito della lista torna sulla pagina «Sito bloccato»:
        // non sparisce dalla sessione e il sito non si riapre da solo (#590).
        // Un file del computer nella sessione salvata l'aveva aperto l'utente: torna com'era. Nessuno l'ha chiesta adesso.
        const id = this.openTab(url, { activate: false, suppressAutoplay: true, bloccoInPagina: true, rinvia: true, origine: { tipo: 'filo', gesto: false }, idRimessa: ids[i], fileDelComputer: true, fileBase: basi[i], restoreScrollPct: letture[i] });
        const nata = id ? this.tabs.find((t) => t.id === id) : null;
        if (!nata) return null;
        if (storie[i]) nata.storia = storie[i];
        nata._casella = caselle[i];
        nata._conversazione = conversazioni[i];
        Strade.misura('pagina', url, 'sessione_ripristinata', { incognito: this.incognito });
        this.visite.giaVista(nata.view.webContents, url);
        // §1.2/§1.3 — ripristina subito il colore identità salvato: la barra
        // riparte già tinta e il riordino cromatico alla riapertura ha i dati
        // pronti senza attendere il ricalcolo dei content script. Seeda anche la
        // cache per host, così una did-navigate sullo stesso dominio lo conserva.
        if (colors[i]) this.setTabIdentityColor(id, colors[i]);
        if (aperte[i]) nata.openedAt = aperte[i];
        if (usate[i]) nata.lastInteractionAt = Date.parse(usate[i]);
        if (audio[i]) nata.audioAt = Date.parse(audio[i]);
        // Lo scroll che la pagina ricaricata manda prima di tornare al punto non è la lettura: vale quella salvata.
        nata._scrollIgnoto = true;
        nata._letturaSalvata = letture[i];
        nata._mediaSalvata = visioni[i];
        nata._dallaSessione = true;
        nata._arrivo = Arrivo.nuovo(url, { dal: pagine[i] || null, ignota: ignote[i] });
        nata.paginaDal = nata._arrivo.dal;
        nata.paginaIgnota = nata._arrivo.ignota;
        nata.bloccata = bloccate[i];
        nata.restoreVideo = (comeEra && comeEra.video && comeEra.video[ids[i]]) || null;
        nata.restorePunto = (comeEra && comeEra.punti && comeEra.punti[ids[i]]) || null;
        if (comeEra && Array.isArray(comeEra.mute) && comeEra.mute.includes(ids[i])) this.setMuted(id, true);
        nate.push(nata);
        return nata;
      });
      const i = activeIndex >= 0 && activeIndex < perIndice.length ? activeIndex : perIndice.length - 1;
      target = perIndice[i] || nate[nate.length - 1] || null;
      this.codaRiapertura.accoda(perVicinanza(nate, target));
      if (target) this.activate(target.id);
      this.codaRiapertura.avanti();
    } finally {
      this._restoring = false;
    }
    if (!nate.length) {
      try { contatori?.sessione({ esito: 'niente' }); } catch (_) {}
      return false;
    }
    // Il titolo salvato può essere di una conversazione intanto rinominata, nascosta o cancellata.
    TitoloHome.cambiata().catch((e) => console.warn('[Filo] titolo della home:', e?.message || e));
    ContatoriFinestra.misura('sessione', this, nate);
    try {
      const misura = contatori?.sessione({ esito: 'ripristinata', schede: nate.length, t0 });
      if (misura) {
        if (target) target._sessioneVista = misura.vista;
        this.codaRiapertura.finita().then(() => misura.coda(), () => misura.coda());
      }
    } catch (_) {}
    this._persistSession();
    // §2.1 decisione utente: a ogni riapertura Filo riordina/archivia le tab, a pagine
    // caricate (forniscono l'estratto all'LLM). No-op se la pref è disattivata o manca la chiave.
    // Dopo un aggiornamento fatto da solo no: chi torna ritrova le schede com'erano (#4296).
    if (!comeEra) this._maybeTriageOnReopen();
    return true;
  }

  async _maybeTriageOnReopen() {
    try {
      const s = await this._readSettings();
      const aa = s && s.autoArchive;
      if (!aa || !aa.enabled || !aa.onClose) return;
      // Dopo un riavvio del computer «è tutto come prima» dev'essere vero (#4308).
      if (await require('../services/riavvioPc').appenaRiavviato()) return;
      // Il riordino legge il contenuto delle pagine: parte quando la coda della riapertura le ha caricate tutte.
      await this.codaRiapertura.finita();
      await Promise.all([new Promise((r) => setTimeout(r, TRIAGE_DOPO_CODA_MS)), this._coloriPronti()]);
      if (!this.win || this.win.isDestroyed()) return;
      await this.runAutoTriage({ trigger: 'reopen' });
    } catch (e) {
      console.warn('[Filo] riordino delle schede alla riapertura:', e?.message || e);
    }
  }
}

module.exports = { SessioneSchede };
