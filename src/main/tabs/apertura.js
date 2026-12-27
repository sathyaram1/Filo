// La nascita di una scheda: la sessione, la vista, la riserva già pronta, l'apertura da un collegamento.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const {
  appDallaPagina, fermaNavigazione, isWebUnsafeNav, letturaInSospeso, letturaNota, siteBlockSiteOf,
  titoloInAttesa, urlDellaPagina
} = require('./comuni');
const { WebContentsView, Menu, MenuItem, session, shell, BrowserWindow, screen, webFrameMain, webContents } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Cookies = require('../services/cookies');
const { installSafebrowse, avviataDa } = require('./tabSafebrowse');
const Permessi = require('../services/permessiPagine');
// Caricati qui e non alla prima vista (#2136): una valutazione dell'ispettore (le prove) entra anche a metà del codice
// sincrono, e un modulo caricato dentro `_makeView` lì si trova ancora senza esportazioni.
const Downloads = require('../services/downloads');
const ReteDiCasa = require('../services/homeNetwork');
const FileDelComputer = require('../services/fileDelComputer');
const FotoFile = require('../services/fotoFile');
const LettorePdf = require('../services/lettorePdf');
const LettoreAudio = require('../services/lettoreAudio');
const { paginaNonDiFilo } = require('../services/handlers/origine');
const AzioniContate = require('../services/azioniContate');
const Strade = require('../services/contatoriStrade');
const TempiRisposta = require('../services/contatoriTempi');
require('../../shared/urlNav');
const { normalizeUrl, indirizzoDaCaricare, canonicalizeFiloUrl } = globalThis.SN_URL_NAV;
const { RiservaNuovaScheda, vistePerAnnunci, riserveDi } = require('./riservaNuovaScheda');
const VociMenuUsate = require('../services/vociMenuUsate');
const Arrivo = require('./arrivoPagina');
const FingerprintWorker = require('../services/fingerprintWorker');
const SfondoDelTema = require('../sfondoDelTema');
const CacheCodice = require('../cacheCodice');

// Le pagine web girano nella sandbox di Chromium: il loro preload è page-preload.js impacchettato in un file (#834).
const { percorsoDelPreload } = require('../preloadPacchetto');

// #252 — pagina interna filo:// "singleton": ne ha senso UNA sola scheda alla
// volta (le liste "Aperti per dopo"/Cronologia/Archivio/Scaricamenti, le
// pagine Impostazioni, gli editor…). Riaprirla mentre è già aperta deve
// riportare l'utente sulla scheda esistente, non crearne un doppione. L'unica
// pagina filo:// NON singleton è la nuova scheda (`filo://newtab/`): di quella
// se ne vogliono quante se ne aprono. La chiave d'identità è host+path (query
// e hash esclusi: un ?highlight non rende la pagina "un'altra pagina"). Nel lettore ogni file è una scheda sua.
function filoSingletonKey(url) {
  const s = String(url || '');
  if (!s.startsWith('filo://')) return null;
  let u;
  try { u = new URL(s); } catch (_) { return null; }
  if (u.hostname === 'newtab') return null;
  // Due foto sono due cose: aprirne una seconda non deve prendere il posto della prima, a metà di un ritocco (#3489).
  if (u.hostname === 'foto') return u.hostname + u.pathname + u.search + u.hash;
  // Due documenti sono due pagine (#3494): lì il file fa parte dell'identità.
  if (u.hostname === 'documento') return `${u.hostname}?${u.searchParams.get('f') || ''}`;
  // Nel lettore audio l'hash è il file: due file sono due schede, lo stesso torna sulla sua.
  if (u.hostname === 'audio') return u.hostname + u.pathname + u.hash;
  // Un archivio non prende il posto di un altro (#3496).
  if (u.hostname === 'contenuto') return `${u.hostname}?${u.searchParams.get('id') || ''}`;
  const file = u.hostname === 'editor' && u.pathname === '/codice.html' ? u.searchParams.get('f') : '';
  return u.hostname + u.pathname + (file ? `?f=${file}` : '');
}
const INTERNAL_PRELOAD = path.join(__dirname, '..', '..', 'preload', 'internal-preload.js');
function idInUso(id) {
  for (const w of BrowserWindow.getAllWindows()) {
    const tm = w && !w.isDestroyed?.() && w._filoTabs;
    if (tm && Array.isArray(tm.tabs) && tm._schedaPerId(id)) return true;
  }
  return false;
}

class AperturaSchede {

  // In privacy ogni sito ha la sua sessione, isolata dagli altri. Le pagine filo:// restano
  // SEMPRE su quella della finestra: lì vivono storage e protocollo.
  _partitionFor(url) {
    // Un file del computer sta nella sessione che gli tiene chiuso il resto del disco (fileDelComputer.js).
    if (/^file:/i.test(String(url || ''))) return FileDelComputer.senzaConcessione();
    if (this.incognito) {
      // In Privacy anche l'incognito tiene ogni sito per sé (#777), coi jar della sola finestra; senza, tutto insieme.
      const { partition } = Cookies.partitionForTab(url, { mode: Cookies.currentMode(true), incognito: true, finestra: this.partition });
      return partition || this.partition || null;
    }
    if (!url || url.startsWith('filo://')) return null;
    if (this.cookieMode === Cookies.MODES.PRIVACY) {
      const { partition } = Cookies.partitionForTab(url, {
        mode: this.cookieMode,
        incognito: false,
        trusted: this.trustedSites,
      });
      return partition || null;
    }
    return null;
  }

  // Una scheda proxata vive in proxy:<tabId> finché vive: partizione diversa vuol dire cookie
  // separati, quindi niente login condivisi, ed è voluto. Le filo:// restano interne.
  _partitionForTab(tab, url) {
    // Prima del proxy: un file:// fuori dalla sua sessione leggerebbe tutto il disco.
    if (/^file:/i.test(String(url || ''))) return (tab && tab._fileConcesso) || FileDelComputer.senzaConcessione();
    if (tab && tab.proxy && url && !url.startsWith('filo://')) {
      return `proxy:${tab.id}`;
    }
    return this._partitionFor(url);
  }

  _makeView(url, partition, opts = {}) {
    const webPreferences = this._preferenzeWeb(url, partition, opts);
    // `opts.webContents`: la finestra che una pagina ha aperto col clic, tenuta da lei (setWindowOpenHandler).
    // Con una finestra già nata le preferenze vanno ridate, o il preload non parte nei suoi documenti.
    const view = new WebContentsView(opts.webContents ? { webContents: opts.webContents, webPreferences } : { webPreferences });
    // Una vista che si chiude è già fuori dalla lista delle schede mentre spedisce le ultime caselle (#1775): il segno
    // la tiene di Filo fino all'ultimo messaggio (origine.js, vistaInterna).
    view.webContents._filoVistaInterna = webPreferences.preload === INTERNAL_PRELOAD;
    // Qui e nella finestrella di accesso (finestreDellaPagina.js) una vista diventa una pagina dei siti: gli strumenti per
    // sviluppatori si aprono solo su queste (#981).
    view.webContents._filoPaginaWeb = !view.webContents._filoVistaInterna;
    // Senza, una vista nasce bianca e lo resta finché la pagina non disegna (#3179).
    SfondoDelTema.vesti(view);
    // #410.1 — segui gli scaricamenti anche sulle sessioni NON predefinite
    // (privacy, proxy, incognito): una sessione non agganciata scarica col
    // dialogo nativo, senza barra e senza il controllo sui programmi (#588.2).
    // L'incognito ha il suo ambito: le sue voci non vanno su disco.
    try {
      Downloads.attachSession(view.webContents.session, { scope: Downloads.scopeOfWindow(this.win) });
    } catch (_) {}
    try { LettorePdf.segui(view.webContents.session); } catch (_) {}
    Permessi.seguiGesti(view.webContents);
    this._seguiRifiutiDiChromium(view.webContents);
    ReteDiCasa.attach(view.webContents.session);
    // I worker di una pagina dei siti ricevono la guardia anti-fingerprint (#800.1).
    if (view.webContents._filoPaginaWeb) { try { FingerprintWorker.segui(view.webContents); } catch (_) {} }
    return view;
  }

  _preferenzeWeb(url, partition, opts = {}) {
    const isInternal = url.startsWith('filo://');
    const webPreferences = {
      preload: isInternal ? INTERNAL_PRELOAD : percorsoDelPreload(),
      // Per le pagine interne (filo://) usiamo contextIsolation:false così
      // possiamo overwritare window.chrome direttamente — i file portati
      // dall'estensione si aspettano chrome.* in scope globale. Le pagine
      // web esterne mantengono l'isolation (codice non fidato).
      contextIsolation: !isInternal,
      // Un buco nell'isolamento di una pagina web troverebbe un processo chiuso, non Node (#834). Le pagine interne
      // si decidono a parte: il loro preload richiede ancora i moduli da disco.
      sandbox: !isInternal,
      nodeIntegration: false,
      webSecurity: true,
      // La finestra a tutto schermo la porta Filo (setContentFullscreen), dopo aver deciso se la pagina può averlo.
      disableHtmlFullscreenWindowResize: true,
      // #405 — i riquadri incorporati (video, mappe, commenti, moduli) sono
      // iframe: senza questo flag il preload — e quindi TUTTO Filo (menu del
      // tasto destro, correttore, Spiegazione/Traduci, Incolla con cronologia)
      // — girava solo nel frame principale, e dentro il riquadro il tasto
      // destro non produceva nulla. Con nodeIntegrationInSubFrames il preload
      // parte in ogni sottoframe; `nodeIntegration` resta false e
      // contextIsolation true, quindi il codice della pagina (incluso quello
      // di terze parti dentro l'iframe) NON guadagna alcun accesso allo shim
      // chrome.*, che vive solo nel mondo isolato del preload; e con la
      // sandbox nemmeno quel mondo ha Node.
      // Il costo si paga solo dove serve: nei sottoframe page-preload.js
      // carica i content script alla PRIMA interazione, non al caricamento.
      ...(isInternal ? { additionalArguments: CacheCodice.perLePagine() } : { nodeIntegrationInSubFrames: true }),
      ...(partition ? { partition } : {}),
    };
    // #145 — le schede ripristinate non devono far ripartire i media da sole. Lo blocca il
    // preload perché `autoplayPolicy` non è onorato dalle WebContentsView.
    if (opts.suppressAutoplay && !isInternal) {
      webPreferences.additionalArguments = [
        ...(webPreferences.additionalArguments || []),
        '--filo-suppress-autoplay',
      ];
    }
    // #1986 — la pagina costruita prima del clic: il preload la tiene ferma finché nessuno la guarda.
    if (opts.alBuio && !isInternal) webPreferences.additionalArguments = [...(webPreferences.additionalArguments || []), '--filo-al-buio'];
    return webPreferences;
  }

  // `apriComunque`: la scheda non passa dalla lista dei siti bloccati per quel sito.
  // `permessoRichieste`: è un «Apri comunque» vero, e passa anche il blocco delle richieste.
  // `bloccoInPagina`: se la lista la ferma, la scheda nasce sulla pagina «Sito bloccato» invece di non nascere.
  // `adotta`: { webContents, partition, sito } della finestra che una pagina ha aperto e tiene; si carica da sé.
  // `rinvia`: la scheda dietro nasce senza caricarsi; la carica la coda della riapertura, o chi la apre (_caricaRinviata).
  // `idRimessa`: l'id che la scheda aveva prima di chiudere Filo, se nessuna lo porta già.
  // `fileDelComputer`: chi apre ha già deciso che il file locale l'ha chiesto l'utente (fileDelComputer.js).
  // `fileCome`: la concessione della scheda di un file da cui viene, se quella lo legge (FileDelComputer.concedi).
  // `fileBase`: il file da cui la scheda chiusa aveva la concessione (FileDelComputer.baseDi).
  // `mittente`: il webContents del sito che chiede l'apertura; un invito da lì vuole un gesto dell'utente (#1527).
  // `inGiudizio`: i dati di _daGiudicare; la scheda nasce e carica nascosta, e compare o si chiude dopo (schedeInGiudizio.js).
  openTab(url = 'filo://newtab/', { activate = true, restoreScrollPct = null, restoreZoomLevel = null, suppressAutoplay = false, allowDuplicate = false, openedByLink = false, apriComunque = false, permessoRichieste = false, bloccoInPagina = false, daGesto = false, adotta = null, rinvia = false, invio = null, origine = null, azioneMisurata = null, idRimessa = null, fileDelComputer = false, fileCome = null, fileBase = null, mittente = null, dopoDi = null, inGiudizio = null } = {}) {
    // #252 — INDIRIZZO UNICO per le pagine interne: riporta l'eventuale forma
    // legacy `filo://src/pages/<page>/<file>` (dallo shim getURL) alla forma
    // canonica `filo://<page>/<file>` che usa il menu. Così tutti i punti di
    // ingresso convergono su un solo URL, qualunque chiamante li apra.
    // Un documento già nell'elenco del lettore PDF, chiesto dalla chat o da un collegamento «p. 12»: chi l'ha aperto l'ha
    // già concesso. Se una scheda lo mostra, ci si torna e si va al punto.
    const chiesto = url;
    const documento = LettorePdf.daAprire(url);
    if (documento) {
      const idPdf = LettorePdf.idDellIndirizzo(url);
      // In più schede: quella davanti, o l'ultima usata.
      const recente = (t) => (t.id === this.activeId ? Infinity : t.lastActiveAt || 0);
      const gia = activate && !allowDuplicate && this.tabs.filter((t) => LettorePdf.mostra(t, idPdf)).sort((a, b) => recente(b) - recente(a))[0];
      if (gia) {
        LettorePdf.vai(gia, url);
        this.activate(gia.id);
        return gia.id;
      }
      url = documento.url;
      fileDelComputer = true;
    }
    const pdf = documento ? documento.lettore : '';
    if (typeof url === 'string' && url.startsWith('filo://')) url = canonicalizeFiloUrl(url);
    // Un indirizzo nudo («sito.com/pagina», «localhost:3000», come a volte lo manda il modello) caricato così resta bianco.
    else if (typeof url === 'string') url = indirizzoDaCaricare(url);
    // Una foto del computer si apre nel lettore da qualunque strada (chat, «Apri con», scaricamenti, sessione ripresa);
    // non da una pagina locale che la collega: lì decide la concessione di quella pagina.
    if (fileDelComputer && !fileCome && !adotta && /^file:/i.test(String(url || ''))) {
      const foto = FotoFile.registra(FileDelComputer.percorsoDi(url), { privata: !!this.incognito });
      if (foto) url = FotoFile.indirizzo(foto);
    }
    // Un audio del computer si apre nel lettore (#3492), da qualunque strada arrivi: prima di concedere il file alla scheda.
    if (fileDelComputer && !adotta && typeof url === 'string') {
      const lettore = LettoreAudio.indirizzoPer(url, { incognito: !!this.incognito, parti: activate && !suppressAutoplay });
      if (lettore) return this.openTab(lettore, { ...arguments[1], fileDelComputer: false, fileCome: null, fileBase: null });
    }

    // Aprire una pagina di Filo è un'azione contata da qualunque strada ci si arrivi (#1461): menu, carte, barra dei
    // menu, link. Chi l'ha già aperta come gesto suo la misura lui; il ripristino apre dietro e non è un gesto.
    // Una voce del menu che apre una scheda (Cerca, Cerca l'immagine) finisce con la pagina caricata, non col clic.
    if (azioneMisurata && !AzioniContate.inCorso()) {
      const opzioni = { ...arguments[1], azioneMisurata: null };
      return AzioniContate.azione(azioneMisurata.id, () => this.openTab(chiesto, opzioni), { incognito: this.incognito, t0: azioneMisurata.t0 });
    }
    const C = globalThis.SN_CONTATORI;
    const azionePagina = activate && !adotta && C && !AzioniContate.inCorso() ? C.azioneDiPagina(url) : '';
    if (azionePagina) {
      const opzioni = arguments[1];
      return AzioniContate.azione(azionePagina, () => this.openTab(url, opzioni), { incognito: this.incognito });
    }

    const davanti = activate;
    if (inGiudizio) activate = false;

    // #252 — solo per le aperture in primo piano volute dall'utente: chi chiede
    // una copia (Duplica) o apre in sottofondo vuole una scheda vera.
    if (activate && !allowDuplicate) {
      const key = filoSingletonKey(url);
      if (key) {
        const existing = this.tabs.find((t) => filoSingletonKey(t.url) === key);
        if (existing) {
          // Se differisce per query o hash si rinaviga la scheda esistente:
          // quel ?highlight è l'intento di chi ha cliccato.
          if (existing.url !== url) this.navigate(existing.id, url);
          this.activate(existing.id);
          return existing.id;
        }
      }
    }
    // SICUREZZA (#247) — un loadURL programmatico non emette will-navigate: qui convergono
    // TUTTI gli handler IPC che aprono una scheda, e il cammino IPC → file:// va tenuto chiuso.
    const fileConcesso = fileDelComputer && !adotta ? FileDelComputer.concedi(url, { come: fileCome, base: fileBase, finestra: this.partition }) : null;
    if (!fileConcesso && !documento && isWebUnsafeNav(url)) {
      // mailto:/tel:/sms: → consegnati all'OS, il resto bloccato; l'invito chiesto da un sito senza gesto resta fermo.
      fermaNavigazione(url, { win: this.win, wc: mittente || null });
      return null;
    }
    const bloccata = apriComunque ? null : this._decisioneBlocco(null, url);
    if (bloccata && !bloccoInPagina) {
      this._notifyBlocked(bloccata);
      this._contaBloccato(bloccata);
      return null;
    }
    // Un PDF si apre nel lettore (#3490): la vista è una pagina di Filo, l'indirizzo della scheda resta il suo.
    const carica = adotta ? url : this._paginaDi(url, pdf);
    const isInternal = carica.startsWith('filo://');
    const rinviata = !!rinvia && !activate && !adotta;
    const partition = adotta ? adotta.partition : (carica === url && fileConcesso ? fileConcesso : this._partitionFor(carica));
    // La home già pronta (#1128) vale per la scheda che si apre davanti e non ha niente da rifare al caricamento.
    const pronta = activate && !adotta && !bloccata && restoreScrollPct == null && restoreZoomLevel == null
      ? this._prendiPronta(url, this._sessionePer(partition))
      : null;
    const id = pronta ? pronta.id : (idRimessa && !idInUso(idRimessa) ? idRimessa : randomUUID());
    const view = pronta ? pronta.vista : this._makeView(carica, partition, { suppressAutoplay, webContents: adotta && adotta.webContents });
    if (isInternal && activate && !adotta && !bloccata) {
      TempiRisposta.misura('apertura', view.webContents, url, { riserva: !!pronta, schedaNuova: true, incognito: this.incognito });
    }

    const tab = {
      id,
      view,
      // Il nome del sito fin dalla nascita: chiusa prima che il sito risponda, la scheda si riconosce dappertutto (#2934.1).
      title: titoloInAttesa(url),
      // Finché la pagina non dà il suo, il titolo è quello di Filo: Alt+S non lo salva come titolo vero (#2934).
      _titoloInAttesa: true,
      url,
      // Il data: URL scaricato con la sessione della scheda: lo vede la barra, e salvati e archivio ne tengono la copia.
      favicon: '',
      loading: true,
      canBack: false,
      canFwd: false,
      muted: false,
      // #2086 — bloccata dall'utente: pulizie e chiusure in blocco la lasciano, i gesti a mano non la chiudono.
      // Torna con la sessione (restoreSession); un duplicato nasce sbloccato.
      bloccata: false,
      isInternal,
      openedAt: new Date().toISOString(),
      // Aperta da Filo, non dalla pagina che l'ha chiesta con window.open: per il filo è un gesto (#1525).
      _gestoFiloAt: adotta ? 0 : Date.now(),
      // Da quando c'è la pagina in vista: dopo un collegamento seguito nella stessa scheda non è più l'apertura (#826).
      // `paginaIgnota`: ci si è tornati dalla cronologia senza saperne l'ora (#826.1, src/main/tabs/arrivoPagina.js).
      paginaDal: null,
      paginaIgnota: false,
      _arrivo: Arrivo.nuovo(url),
      _salvataPer: url,
      // §2.1 segnali per la decisione di auto-archiviazione (popolati a runtime).
      lastActiveAt: activate ? Date.now() : null,
      lastInteractionAt: activate ? Date.now() : null,
      audible: false,
      scrollPct: 0,
      formDirty: false,
      // §3.1 — scroll da ripristinare (percentuale), applicato una volta a fine
      // caricamento.
      restoreScrollPct: typeof restoreScrollPct === 'number' ? restoreScrollPct : null,
      // Zoom da ripristinare in una copia (0 = 100%), una volta a fine carico.
      restoreZoomLevel: typeof restoreZoomLevel === 'number' ? restoreZoomLevel : null,
      partition,
      // La sessione della cartella del file che questa scheda ha aperto (FileDelComputer.concedi).
      _fileConcesso: fileConcesso || null,
      partitionSite: isInternal ? null : (adotta && adotta.sito) || Cookies.registrableOf(url),
      // Proxy per-tab ("Apri da un altro paese"): { country, tier } finché la
      // tab è instradata da un altro paese, null altrimenti. Vedi setTabProxy.
      proxy: null,
      // #754 — banner dei cookie di questo sito: { site, rejected, hidden } (vedi tabs/tabCookies.js).
      cookieOutcome: null,
      // #145 — tab nata da un ripristino di sessione: l'autoplay resta bloccato
      // (vedi _makeView). Memorizzato sulla tab così sopravvive a _recreateView
      // (es. se la tab viene proxata alla nascita per una regola di dominio).
      suppressAutoplay: !!suppressAutoplay,
      // #441 — nata da un link target=_blank, non da un indirizzo dell'utente:
      // è la prima condizione per riconoscerla come pagina-ponte di un download.
      _openedByLink: !!openedByLink,
      // #590 — «Apri comunque» vale per quel sito dentro questa scheda: i suoi
      // link e redirect interni non vanno ribloccati a ogni passo.
      siteBlockAllowed: apriComunque ? siteBlockSiteOf(url) : null,
      // Non per la sessione ripristinata né per un duplicato: toglierebbe il blocco pubblicità al loro sito.
      _permessoRichieste: !!(apriComunque && permessoRichieste),
      // Da dove arriva la prima pagina, per il giudizio sui siti pericolosi (tabs/tabSafebrowse.js). Chi non lo dice non
      // si sa: una porta dimenticata dà «sconosciuta», mai «aperta da Filo», che per il giudice è la più rassicurante.
      _sbOrigine: origine || null,
      // La scheda il cui collegamento o modulo l'ha aperta: la risposta alla prima pagina vale anche per lei (#824.6).
      _apertaDa: (origine && origine.daScheda) || null,
      // #985 — aperta da un sito da sé: fino al primo tocco dell'utente i suoi salti sono del sito, anche col gesto ereditato.
      _catDaSito: !!(origine && origine.daSito === true),
    };

    if (inGiudizio) this._iniziaGiudizio(tab, inGiudizio, davanti);
    this._wireEvents(tab);
    this._applySecurity(tab);
    // Anche la riserva, che è già figlia della finestra: aggiungerla di nuovo la porta in cima, come una vista nuova.
    this.win.contentView.addChildView(view);
    if (!inGiudizio) {
      // `dopoDi`: nasce subito dopo quella scheda, già al suo posto alla prima trasmissione (#2975); sparita, in fondo.
      const dopo = dopoDi ? this.tabs.findIndex((t) => t.id === dopoDi) : -1;
      if (dopo >= 0) this.tabs.splice(dopo + 1, 0, tab);
      else this.tabs.push(tab);
      if (pronta) this._daRiserva(tab, pronta);
      // Le schede rimesse alla riapertura di Filo non sono aperte adesso: erano già aperte (#1561).
      if (!this._restoring) this._nelFilo('schedaAperta', tab, { davanti: !!activate });
    }

    // setBounds PRIMA di loadURL: con dimensione 0x0 il compositor non alloca
    // un display surface valido e le capturePage successive falliscono.
    if (inGiudizio) this._nascondiInGiudizio(tab);
    else if (activate) {
      this.anteprime.congeda(this.tabs.find((t) => t.id === this.activeId));
      this.activeId = id;
      // Davanti senza passare da activate(): la home già pronta non naviga, e chi c'era se ne va adesso (#1468).
      Strade.misura('inVista', this, tab, url, { incognito: this.incognito });
      tab.activateSeq = this._nextActivationSeq();
      this.layout();
    } else {
      this.anteprime.nataDietro(tab);
      // Scheda in SECONDO PIANO (#376): non ruba il primo piano. layout() le dà
      // bounds {0,0,0,0} — senza questa chiamata la view appena creata resta con
      // i bounds di default e può disegnarsi sopra la scheda attiva (stesso
      // motivo per cui _recreateView chiama layout() anche sulle non attive).
      // NB: NON chiamiamo setVisible(false): per Chromium la scheda resta
      // "visibile" (grande 0×0) e può quindi far partire i media da sola — è
      // ciò che rende utile aprire in sottofondo un brano o una radio. La
      // visibilità viene poi normalizzata al primo cambio di scheda (activate).
      this.layout();
    }
    if (daGesto) Permessi.ereditaGesto(view.webContents);
    if (documento && documento.punto) tab._puntoPdf = documento.punto;
    if (rinviata) { tab._rinviata = true; tab._pdfInAttesa = LettorePdf.idDellIndirizzo(carica); }
    else if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    // #985 — una scheda che un sito apre da sé verso un sito sconosciuto nasce coperta, finché il modello decide.
    else if (!adotta && !pronta && !invio && origine && origine.daSito === true && this._catCopriPrima(tab, url)) {
      AzioniContate.scheda(view.webContents);
    }
    // `invio`: i dati di un modulo da mandare con l'apertura (un invio fermato dall'avviso e confermato, #965).
    else if (!adotta && !pronta) {
      AzioniContate.scheda(view.webContents);
      view.webContents.loadURL(carica, invio && Array.isArray(invio.data) ? {
        postData: invio.data,
        extraHeaders: `Content-Type: ${invio.contentType || 'application/x-www-form-urlencoded'}${invio.boundary ? `; boundary=${invio.boundary}` : ''}`,
      } : undefined);
    }
    // La pagina che l'ha aperta può chiuderla (window.close): la scheda se ne va con lei. Si confronta la vista, non il
    // webContents, che a distruzione avvenuta la vista non dà più; una vista ricreata no (#2659).
    if (adotta) {
      const wc = view.webContents;
      AzioniContate.scheda(wc);
      wc.once('destroyed', () => setImmediate(() => { if (this.tabs.includes(tab) && tab.view === view) this.closeTab(tab.id, { daSola: true, sblocca: true }); }));
      wc.on('did-start-navigation', (e) => this._chiestaPerNome(tab, wc, e));
    }
    if (activate) {
      // Riaffermo la visibilità su tutti i tab dopo loadURL.
      for (const t of this.tabs) t.view.setVisible?.(this._visibile(t));
      // Una home che si carica si prende la tastiera da sola, anche dalla barra (Ctrl+T, «+»); quella pronta è già
      // carica e la riceve qui, o quello che si scrive subito resta alla barra (#1128).
      if (pronta && !this.win.isDestroyed() && this.win.isFocused()) {
        try { view.webContents.focus(); } catch (_) {}
      } else this._tastieraAllaSchedaAttiva();
    }
    // #152 — born proxied: se il dominio ha una regola persistente, la scheda
    // nasce instradata da quel paese (ricrea la view nella partition proxata).
    if (!bloccata && !rinviata) this._maybeApplyDomainRule(tab, url);
    if (inGiudizio) { this._giudicaScheda(tab); return id; }
    this._broadcast();
    this.riserva.prepara(pronta && pronta.daRiserva === this.riserva ? { fra: 0 } : undefined);
    return id;
  }

  // La pagina già pronta per `url`, staccata dalla sua riserva, o null.
  _prendiPronta(url, ses) {
    for (const r of riserveDi(this)) {
      const presa = r.prendi(url, ses);
      if (presa) return { ...presa, daRiserva: r };
    }
    return null;
  }

  // All'apertura di un menu (#1129): prepara nascosta la voce più scelta fra le sue pagine di Filo, se non è già una
  // scheda; la scelta la consegna (openTab), la chiusura senza sceglierla la butta. `voci` come le riceve il menu.
  preparaDalMenu(menu, voci) {
    if (this.preparata.spenta || !this.win || this.win.isDestroyed()) return false;
    const pagine = (Array.isArray(voci) ? voci : [])
      .filter((e) => e && !e.disabled && !e.action && typeof e.url === 'string' && /^filo:\/\//i.test(e.url));
    const candidati = pagine.map((e) => canonicalizeFiloUrl(e.url));
    const i = pagine.findIndex((e) => e.predefinita === true);
    const url = VociMenuUsate.servizio().piuUsata(menu, candidati, i >= 0 ? candidati[i] : '');
    if (!url || !filoSingletonKey(url) || this.tabs.some((t) => filoSingletonKey(t.url) === filoSingletonKey(url))) {
      this.preparata.scarta(this.preparata.url);
      return false;
    }
    if (!this.preparata.preparaSubito(url)) return false;
    // Chi sceglie la voce la prende subito dopo la chiusura, nello stesso giro: la si butta al giro dopo, e solo se
    // nessun'altra apertura del menu l'ha fatta sua intanto.
    const giro = ++this._giroPreparata;
    require('../popup-menu').quandoChiuso(this.win, () => setImmediate(() => {
      if (this._giroPreparata === giro) this.preparata.scarta(url);
    }));
    return true;
  }

  // Una scheda nata in attesa si carica una volta sola, dalla prima strada che ci arriva; la lista dei siti
  // bloccati si guarda adesso, perché può essere cambiata mentre aspettava.
  _caricaRinviata(tab) {
    if (!tab || !tab._rinviata || !this.tabs.includes(tab)) return false;
    tab._rinviata = false;
    tab._gestoFiloAt = Date.now();
    let wc;
    try { wc = tab.view.webContents; if (wc.isDestroyed()) return false; } catch (_) { return false; }
    const url = tab.url;
    const bloccata = this._decisioneBlocco(tab, url);
    const paese = tab._paeseInAttesa;
    tab._paeseInAttesa = null;
    if (bloccata) this._mostraPaginaBloccata(tab, url, bloccata);
    // Riaperta dietro da un altro paese: la prima richiesta parte già da lì (la vista ricreata carica l'indirizzo).
    else if (paese) this.setTabProxy(tab.id, paese.country, { tier: paese.tier, conseguenza: true }).catch(() => {});
    else {
      Promise.resolve(wc.loadURL(tab.isInternal ? this._paginaDi(url) : url)).catch(() => {});
      this._maybeApplyDomainRule(tab, url);
    }
    return true;
  }

  // La pagina da caricare per un indirizzo: `pdf` è quella del lettore già scelta (una copia tenuta dal web).
  _paginaDi(url, pdf = '') {
    return pdf || LettorePdf.daCaricare(url, Downloads.scopeOfWindow(this.win));
  }

  // Caricata da un'altra strada (un indirizzo nuovo, la vista ricreata): alla coda non tocca più.
  _rinviataPresa(tab) {
    if (!tab || !tab._rinviata) return;
    tab._rinviata = false;
    this.codaRiapertura.togli(tab);
  }

  // Gli eventi del caricamento la riserva li ha già avuti da sola: la scheda parte da dove è arrivata la pagina, con
  // quello che la pagina ha detto di sé intanto (colore, risposta all'Esc).
  _daRiserva(tab, pronta) {
    const wc = tab.view.webContents;
    try {
      // Prima del <title> Chromium dà l'indirizzo come titolo: lì resta quello di ogni scheda nuova.
      const titolo = wc.getTitle();
      if (titolo && titolo !== wc.getURL() && !/^filo:/i.test(titolo)) tab.title = titolo;
      tab.loading = wc.isLoading();
    } catch (_) {}
    Object.assign(tab, pronta.campi);
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    this._misuraStoria(tab, wc, qui);
    if (pronta.icone) this._aggiornaIcona(tab, wc, pronta.icone);
  }

  // Una scheda che c'è, o la riserva che lo diventerà con questo id: quello che la pagina dice di sé vale per tutte e due.
  _perScheda(id) {
    const tab = this._schedaPerId(id);
    if (tab) return tab;
    for (const r of riserveDi(this)) { const c = r.campiPer(id); if (c) return c; }
    return null;
  }

  // La sessione di una partizione come la vede una vista nata lì (null è quella di sempre).
  _sessionePer(partition) {
    try { return partition ? session.fromPartition(partition) : session.defaultSession; } catch (_) { return null; }
  }

  // Chi ha aperto una scheda per seguirne il percorso (l'accesso a Google, #1123) riceve i suoi indirizzi e la sua
  // chiusura, anche attraverso le viste ricreate. `fn(evento, dati)`; null smette.
  sorveglia(id, fn) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return false;
    tab._sorvegliante = typeof fn === 'function' ? fn : null;
    this._persistSession();
    return true;
  }

  // Aperta, chiusa, portata davanti: il filo lo sa da qui, chiunque l'abbia chiesto (#1561).
  _nelFilo(cosa, tab, opzioni = {}) {
    try { require('../services/accaduti')[cosa](tab, { ...opzioni, incognito: this.incognito }); } catch (_) {}
  }

  _avvisaSorvegliante(tab, evento, dati = {}) {
    const fn = tab && tab._sorvegliante;
    if (!fn) return;
    // Chiusa mentre Filo la seguiva: è un passaggio, e l'archivio non la deve riaprire.
    if (evento === 'chiusa') { tab._sorvegliante = null; tab._passaggio = true; }
    try { fn(evento, dati); } catch (_) {}
  }

  // `daPagina`: l'ha chiesta un sito (link, modulo, script), non Filo (barra, home, cronologia, avanti e indietro, le
  // sue pagine). `rimando`: un redirect di una navigazione già avvisata. `inPagina`: stesso documento.
  // `_percorsoVerso`: dove sta andando, prima che la pagina arrivi.
  _seguiPercorso(tab, wc) {
    const avvisa = (e, url, inPagina, principale, rimando) => {
      if (!principale || !url) return;
      tab._percorsoVerso = url;
      const daPagina = /^https?:/i.test(avviataDa(e));
      this._avvisaSorvegliante(tab, 'naviga', { url, daPagina, rimando, inPagina: !!inPagina });
    };
    try {
      wc.on('did-start-navigation', (e, url, inPagina, principale) => avvisa(e, url, inPagina, principale, false));
      wc.on('did-redirect-navigation', (e, url, inPagina, principale) => avvisa(e, url, inPagina, principale, true));
      wc.on('did-fail-load', (_e, code, _desc, url, principale) => {
        if (principale && code !== -3) this._avvisaSorvegliante(tab, 'fallita', { url, code });
      });
    } catch (_) {}
  }

  // Copia anche zoom e scroll, non solo l'URL: "duplica" deve dare una scheda
  // uguale a com'era. Ritorna l'id della nuova, o null.
  async duplicateTab(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return null;
    let zoomLevel = null;
    try { zoomLevel = tab.view.webContents.getZoomLevel(); } catch (_) {}
    // Si chiede la posizione ESATTA alla pagina: il valore già tracciato è
    // arrotondato, e serve solo come ripiego se non risponde. Con una lettura ancora in sospeso la pagina è in cima o
    // non c'è ancora: vale quella.
    let scrollPct = letturaNota(tab);
    if (!tab._rinviata && letturaInSospeso(tab) == null) try {
      const exact = await tab.view.webContents.executeJavaScript(
        '(()=>{try{const d=document.documentElement;const max=(d.scrollHeight||0)-window.innerHeight;return max>0?Math.max(0,Math.min(100,(window.scrollY||d.scrollTop||0)/max*100)):0;}catch(e){return null;}})()',
        false,
      );
      if (typeof exact === 'number') scrollPct = exact;
    } catch (_) {}
    return this.openTab(tab.url || 'filo://newtab/', {
      activate: true,
      restoreScrollPct: scrollPct,
      restoreZoomLevel: zoomLevel,
      // #252 — qui la deduplica va saltata: chi duplica vuole una copia, non un
      // ritorno all'originale.
      allowDuplicate: true,
      // Accanto all'originale, come in ogni browser: in fondo alla fila la si cerca (#2975).
      dopoDi: tab.id,
      // La copia eredita l'«Apri comunque» della scheda, non ne concede uno nuovo:
      // la copia di una pagina «Sito bloccato» è ancora quella pagina (#590).
      apriComunque: this._siteAllowedIn(tab, tab.url),
      permessoRichieste: this._siteAllowedIn(tab, tab.url) && !!tab._permessoRichieste,
      bloccoInPagina: true,
      // La copia di un file del computer, aperto dall'utente, ha la sua sessione e legge quello che leggeva lui.
      fileDelComputer: FileDelComputer.inSessioneDiFile(tab.view && tab.view.webContents) || !!LettorePdf.idDellaScheda(tab),
      fileCome: tab._fileConcesso || null,
    });
  }

  // Apre l'assistente SU quella scheda, col contesto di dove è stato chiamato. Stesso canale
  // delle scorciatoie: una strada sola, che vale anche sulle pagine interne.
  openHelp(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (this.activeId !== id) this.activate(id);
    if (this.avvisoSito.coperta() === tab) {
      require('../services/interruttoreAiuto').seAcceso(this.win, () => this._sbScelta(tab, 'chiedi'));
      return;
    }
    try {
      tab.view.webContents.send('shortcut:triggered', {
        command: 'open-help-sidebar',
        context: { source: 'tab', url: tab.url, title: tab.title },
      });
    } catch (_) {}
  }

  // Un collegamento che Filo apre per conto di una pagina, dopo la porta delle uscite (#810): la posta al sistema, i
  // siti in blacklist fermati come un clic, il resto in una scheda nuova. `gesto`: l'ha chiesto un clic dell'utente,
  // che vale per la pagina d'arrivo come un clic su un sito (lo scaricamento della pagina di ringraziamento è voluto).
  // `fromUrl`: la pagina web che ha messo il collegamento davanti; per il giudizio sui siti arriva da lei, non da Filo.
  // `daScheda`: la pagina dove l'utente ha scelto il link (menu di riserva, una pagina di Filo, l'assistente sopra una
  // pagina), dove compare l'avviso che lo precede (#965).
  apriDaCollegamento(url, { sfondo = false, daScheda = null, gesto = false, fromUrl = '', azioneMisurata = null } = {}) {
    if (isWebUnsafeNav(url)) {
      // Un'app dell'elenco scelta su una pagina dal menu (quello di Filo o di riserva) chiede come il clic (#482.1).
      const pwc = daScheda && daScheda.isInternal === false && this.tabs.includes(daScheda) && daScheda.view && daScheda.view.webContents;
      if (pwc && !pwc.isDestroyed() && appDallaPagina(pwc, url, Boolean(gesto), this.win)) return true;
      const pagina = fromUrl || (daScheda && !daScheda.isInternal ? urlDellaPagina(daScheda.view && daScheda.view.webContents) : '');
      return fermaNavigazione(url, { win: this.win, pagina });
    }
    if (this._maybeBlockNavigation(null, url)) return false;
    const origine = paginaNonDiFilo(fromUrl) ? { tipo: 'link', da: String(fromUrl), gesto: !!gesto } : { tipo: 'filo', gesto: !!gesto };
    // Un collegamento da una pagina di Filo a un'altra, in una scheda nuova (#1468).
    if (/^filo:/i.test(String(url || '')) && daScheda && /^filo:/i.test(String(daScheda.url || ''))) {
      Strade.misura('pagina', url, 'collegamento_interno', { finestra: this, incognito: this.incognito });
    }
    const apri = (segna) => {
      const id = this.openTab(url, { activate: !sfondo, openedByLink: true, origine, azioneMisurata, daGesto: !!gesto });
      if (segna) segna(this.tabs.find((t) => t.id === id));
    };
    if (daScheda && this._sbPrimaDelClic(daScheda, url, apri, { daFilo: true })) return true;
    apri();
    return true;
  }
}

module.exports = { AperturaSchede };
