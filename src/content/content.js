// Entry point content script. Intercetta contextmenu, costruisce le voci, gestisce shortcut.

(function () {
  'use strict';

  const { ACTIONS, PAGES_WITHOUT_MENU_PREFIXES } = self.SN_CONST;
  const { MSG } = self.SN_MSG;
  const I18n = self.SN_I18N;
  const Menu = self.SN_MENU;
  const Popup = self.SN_POPUP;
  const Extract = self.SN_EXTRACT;
  const Sidebar = self.SN_SIDEBAR;
  const SpellCheck = self.SN_SPELLCHECK;
  const PageColor = self.SN_PAGE_COLOR;
  const TTS = self.SN_TTS;
  const EditBox = self.SN_EDITBOX;
  const Actions = self.SN_ACTIONS;
  const MenuIcons = self.SN_MENU_ICONS;
  const TranslatePage = self.SN_TRANSLATE_PAGE;
  // Come si chiama una scorciatoia lo dice SN_TASTI, mai scritta a mano: CLAUDE.md § Mac.
  const Tasti = self.SN_TASTI;

  // I moduli estratti hanno bisogno di pezzi che restano qui (settings, contesto d'incolla,
  // blocklist, ultimo evento del mouse): sono hoisted, i riferimenti valgono già.
  Actions.init({
    getPasteContext: () => pasteContext,
    restorePasteContext: () => restorePasteContext(),
    prendiLaSelezioneDiAdesso: (el) => prendiLaSelezioneDiAdesso(el),
    isBlocked: () => isBlocked(),
    isIncognito: () => inIncognito,
    getLastMouseEvent: () => lastMouseEvent,
    spiegaAnticipata: () => !(settings && settings.spiegaAnticipata && settings.spiegaAnticipata.enabled === false),
  });
  MenuIcons.init({
    aiutoPasso: () => aiutoPasso(),
    aiutoStato: () => Sidebar?.stato?.(),
    aiutoAcceso: () => aiutoAcceso(),
    aspetto: () => aspettoDelMenu(),
    chiedi: () => chiediDellAzione(),
  });
  TTS.init({
    getSettings: () => settings,
    restorePasteContext: () => restorePasteContext(),
    insertDictatedText: (text) => Actions.insertDictatedText(text),
    campoDellaDettatura: () => Actions.campoDellaDettatura(),
    blobToDataUrl: (blob) => Actions.blobToDataUrl(blob),
  });
  EditBox.init({
    getPasteContext: () => pasteContext,
    setPasteContext: (ctx) => { pasteContext = ctx; },
    restorePasteContext: () => restorePasteContext(),
  });

  let settings = null;
  // Rispecchia la modalità del main (tabs.js): dà icona ed etichetta giuste alla voce
  // «Schermo intero».
  let contentFullscreen = false;
  // Vero appena il main ci ha annunciato un cambio: da quel momento l'annuncio
  // è più fresco della risposta alla domanda che facciamo al montaggio, e vince.
  let fullscreenAnnunciato = false;
  // Il main ci consegna un Esc che il browser avrebbe mangiato (MSG.ESC_INOLTRATO,
  // vedi sotto). La consegna la esegue il giro dell'Esc montato in init().
  let consegnaEsc = null;
  // Un riquadro incorporato ci chiede di prendere noi il tasto (MSG.ESC_CHIEDI_TASTO):
  // il browser lo presta solo al frame principale.
  let consegnaChiediEsc = null;

  // Chi si è preso l'Esc a schermo intero: non «quali riquadri ci sono» ma «l'ha usato
  // qualcuno?», deciso a giro finito. In dubbio si esce: mai restare chiusi dentro (#514).
  const PAGINA_DI_FILO = (() => {
    try { return location.protocol === 'filo:'; } catch (_) { return false; }
  })();

  // Quanta roba c'è dentro un pezzo di pagina, in due numeri. Lo stesso metro
  // vale per il documento intero e per il sottoalbero di una nostra radice.
  function peso(radice) {
    try {
      if (!radice) return null;
      return {
        elementi: radice.getElementsByTagName('*').length,
        nascosti: radice.querySelectorAll('[hidden]').length,
      };
    } catch (_) { return null; }
  }
  // Solo la direzione "qualcosa è sparito": chi sta AGGIUNGENDO roba (una
  // risposta che arriva a pezzi) non deve poter rivendicare il tasto.
  function siEAlleggerito(prima, dopo) {
    if (!prima || !dopo) return false;
    return dopo.elementi < prima.elementi || dopo.nascosti > prima.nascosti;
  }

  function pezziDiFiloSullaPagina() {
    const out = [];
    try {
      for (const el of (self.SN_FILO_UI?.aperti?.() || [])) out.push({ el, dentro: peso(el) });
    } catch (_) {}
    return out;
  }
  // Si guardano i pezzi UNO A UNO e non quanti sono: nello stesso istante ne può nascere
  // un altro, e a contarli sembrerebbe che non sia successo niente.
  function qualcosaSiEChiuso(pezziPrima) {
    try {
      return pezziPrima.some((p) => {
        if (!p || !p.el) return false;
        if (!p.el.isConnected) return true;
        return siEAlleggerito(p.dentro, peso(p.el));
      });
    } catch (_) { return false; }
  }

  // Il documento intero conta solo sulle pagine di Filo: su un sito sarebbe il sito a
  // decidere di chi è l'Esc. I sottoalberi delle nostre radici sono nostri ovunque.
  function pesoDellaPagina() {
    if (!PAGINA_DI_FILO) return null;
    return peso(document.documentElement);
  }
  function siEAlleggerita(prima) {
    return siEAlleggerito(prima, pesoDellaPagina());
  }

  // Dentro un riquadro incorporato il menu sull'ELEMENTO vale identico; ciò che riguarda
  // la PAGINA no: il riquadro conosce solo sé e parlerebbe del rettangolo sbagliato (#405).
  // Lo strato dei riquadri sopra un sito (#1509.1) parla come la pagina ma non la descrive: vale come un riquadro.
  const IS_SUBFRAME = self.SN_FILO_UI?.nelloStrato === true || (() => {
    try { return window.top !== window.self; } catch (_) { return true; }
  })();

  async function init() {
    chiediRiquadriPerTesto();
    settings = await fetchSettings();
    applyTheme(settings.theme);
    applyThemeTokens(settings.themeTokens);
    self.SN_AVVISI?.imposta(settings.notifications);
    // I tasti di Spiega e Aiuto scelti dall'utente: il menu li scrive accanto alle voci (#842).
    Tasti.usaScorciatoieFilo(settings.scorciatoie);

    // Queste tre cose descrivono la SCHEDA, quindi restano alla pagina (vedi IS_SUBFRAME).
    if (!IS_SUBFRAME) {
      // Il colore della cima pagina va al main, che tinge la tab (§1.1). Attivo anche sulle
      // pagine senza menu: il colore non c'entra col menu.
      try { PageColor.startTabColorSampler(); } catch (_) {}

      // Colore identità del sito (§1.2): calcolato una volta (theme-color →
      // manifest → favicon → fallback) e mandato al main, che lo cacha per dominio
      // e lo mescola col fondo della barra nelle tab inattive. Sulle pagine web è già
      // partito dalla preload, a pagina ancora in lettura (#1701.r1).
      try { if (!PageColor.identitaPartita?.()) PageColor.reportTabIdentityColor(() => settings && settings.tabColor); } catch (_) {}

      // Segnali di attività (§2.1): ultima interazione, % di scroll.
      // Servono all'LLM per decidere cosa archiviare.
      try { startTabActivityReporter(); } catch (_) {}

      // #1985 — il precarico dei link: come la spiegazione anticipata, mai in incognito né dove Filo è spento.
      try { self.SN_PRECARICO_PAGINA?.avvia({ spento: () => inIncognito || isBlocked() }); } catch (_) {}
    }
    // Il testo da inviare invece si guarda in ogni frame: editor, commenti e
    // moduli di contatto stanno spesso in un riquadro (#824).
    try { startFormTracker(); } catch (_) {}

    // Lo si CHIEDE invece di aspettare l'annuncio, che parte solo al cambio: una pagina
    // arrivata dopo offrirebbe «Schermo intero» mentre ci si è già dentro (#514).
    try {
      chrome.runtime.sendMessage({ type: MSG.FULLSCREEN_STATE })
        .then((r) => {
          if (!fullscreenAnnunciato && r && r.ok) contentFullscreen = !!r.fullscreen;
        })
        .catch(() => {});
    } catch (_) {}

    // Esc esce dalla modalità a tutto schermo solo se non se l'è preso nessun altro: uno in
    // capture fotografa la pagina, l'ultimo in bolla vede se il tasto è arrivato intatto.
    let escInCorso = null;
    // Quante volte di fila un Esc è stato rivendicato da qualcuno. Nessuna prova
    // vale all'infinito, perché nessuna prova è a prova di pagina ostile: chi si
    // prendesse ogni Esc ci chiuderebbe dentro allo schermo intero. Due tetti,
    // perché le prove non valgono uguale, e il taglio è **cosa si è visto
    // succedere**, non su quale pagina siamo:
    //  · PROVA FORTE — qualcosa è sparito davvero: un pezzo nostro si è
    //    staccato dal documento, oppure (su una pagina di Filo) la pagina si è
    //    alleggerita. Tetto dieci: i riquadri si impilano davvero (una risposta
    //    ne apre un'altra), e a tre il quarto Esc costava la modalità (#648).
    //  · PROVA DEBOLE — solo "qualcuno ha consumato il tasto", senza che si sia
    //    visto sparire niente. Tetto uno: chi si prendesse ogni Esc senza
    //    chiudere nulla si ferma al secondo.
    // Contare i due tipi INSIEME era il difetto del giro 7: con due riquadri
    // aperti sopra una pagina di Filo (la ricerca della gestione e l'immagine a
    // tutta pagina; la domanda di conferma e l'immagine ingrandita nella home)
    // il secondo Esc chiudeva il riquadro di sotto e portava via anche lo
    // schermo intero, che nessuno aveva chiesto di lasciare. Una prova forte
    // riazzera il conto delle deboli: la pagina sta dimostrando di fare
    // qualcosa, non di mangiare tasti.
    // Il tetto che GARANTISCE resta quello del main (ESC_RIVENDICAZIONI_MAX in
    // src/main/tabs.js): questo è solo il primo filtro, e vive dentro la pagina.
    // Entrambi i conteggi tornano a zero appena l'utente fa qualcos'altro (un
    // clic, un altro tasto): a quel punto la volta dopo è una volta nuova, e
    // riaprire un'immagine le ridà il suo tasto.
    const TETTO_PROVE_FORTI = 10;
    const TETTO_PROVE_DEBOLI = 1;
    let escFortiDiFila = 0;
    let escDeboliDiFila = 0;
    function azzeraRivendicazioni() { escFortiDiFila = 0; escDeboliDiFila = 0; }
    window.addEventListener('mousedown', azzeraRivendicazioni, { capture: true });

    // L'Esc consegnato dal main (schermo pieno del SITO, dove il browser se lo mangia) non
    // passa dalla deroga qui sotto: il main ha già deciso che quel tasto viene a noi (#514).
    let escInoltrato = false;
    // Sopra lo schermo pieno di un SITO l'Esc va CHIESTO col Keyboard Lock, o il documento
    // non lo vede mai (#514). Solo l'Esc, solo mentre c'è qualcosa di nostro aperto.
    let tastoChiesto = false;
    // Il browser presta il tasto solo al frame principale: da un riquadro la richiesta si
    // gira a lui passando dal main, che la esegue con questa stessa funzione.
    function chiediEsc() {
      if (tastoChiesto) return;
      if (IS_SUBFRAME) {
        tastoChiesto = true;
        try { chrome.runtime.sendMessage({ type: MSG.ESC_CHIEDI_TASTO }).catch(() => {}); } catch (_) {}
        return;
      }
      try {
        const p = navigator.keyboard?.lock?.(['Escape']);
        if (!p) return;
        tastoChiesto = true;
        p.catch?.(() => { tastoChiesto = false; });
      } catch (_) { tastoChiesto = false; }
    }
    function restituisciEsc() {
      if (!tastoChiesto) return;
      tastoChiesto = false;
      if (IS_SUBFRAME) return; // il tasto ce l'ha il frame principale, non noi
      try { navigator.keyboard?.unlock?.(); } catch (_) {}
    }
    // Si restituisce a fine schermo pieno, l'unico momento in cui il tasto smette di essere
    // in ballo: un riquadro non dice quando si chiude, e tenerlo di più non costa niente.
    consegnaChiediEsc = () => { if (document.fullscreenElement) chiediEsc(); };
    // Un riquadro non vede lo schermo pieno della pagina che lo contiene (il suo fullscreenElement resta vuoto): chiede
    // a schermo intero, e il frame principale prende il tasto solo se lo schermo pieno è davvero suo (#1715.1).
    try {
      self.SN_FILO_UI?.onMark?.(() => {
        if (document.fullscreenElement || (IS_SUBFRAME && contentFullscreen)) chiediEsc();
      });
    } catch (_) {}
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) restituisciEsc();
      // Il nome dell'icona guarda anche lo schermo pieno della PAGINA: l'annuncio del main arriva mentre il documento
      // sta ancora uscendo, e l'icona si ridisegnerebbe identica.
      try { if (Menu?.isOpen?.()) MenuIcons.redrawIconRows?.(); } catch (_) {}
    });

    // Il tasto si rimette in circolo com'era, ma non è «fidato»: una pagina non può usarlo
    // per riprendersi lo schermo (#514).
    consegnaEsc = () => {
      if (escInoltrato) return;
      escInoltrato = true;
      try {
        const tasto = new KeyboardEvent('keydown', {
          key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
          bubbles: true, cancelable: true, composed: true,
        });
        // Segnato come nostro: il primo ascolto della pagina lo dà ai riquadri di Filo prima che al sito (#859).
        try { self.SN_FILO_UI?.nostro?.(tasto); } catch (_) {}
        document.dispatchEvent(tasto);
      } catch (_) {}
      escInoltrato = false;
    };

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') { azzeraRivendicazioni(); return; }
      if (!contentFullscreen) return;
      // Deroga, la stessa del main: se a tutto schermo è andata LA PAGINA l'Esc è suo, e
      // chiedere noi l'uscita la lascerebbe convinta di esserci ancora.
      if (document.fullscreenElement && !escInoltrato) return;
      escInCorso = {
        ev: e,
        pezziPrima: pezziDiFiloSullaPagina(),
        pesoPrima: pesoDellaPagina(),
        inFondo: false,
        consumato: false,
      };
      setTimeout(decidiEsc, 0);
    }, { capture: true });

    window.addEventListener('keydown', (e) => {
      if (!escInCorso || escInCorso.ev !== e) return;
      escInCorso.inFondo = true;
      escInCorso.consumato = !!e.defaultPrevented;
    });

    // A giro finito: se sopra la pagina non è rimasto niente di nostro il tasto torna al
    // browser, e a nessuno resta chiesto un tasto che non serve più.
    function decidiEsc() {
      try { decidiChiEraQuellEsc(); } finally {
        try { if (!pezziDiFiloSullaPagina().length) restituisciEsc(); } catch (_) {}
      }
    }

    function decidiChiEraQuellEsc() {
      const giro = escInCorso;
      escInCorso = null;
      if (!giro || !contentFullscreen) return;
      // Qualcosa è sparito davvero: un pezzo nostro staccato dal documento, o
      // (solo su una pagina di Filo) la pagina che si è alleggerita.
      const forte = qualcosaSiEChiuso(giro.pezziPrima)
        || (PAGINA_DI_FILO && siEAlleggerita(giro.pesoPrima));
      // Nessuno si è visto sparire, ma su una pagina di Filo qualcuno il tasto
      // se l'è preso: lì tutto quello che c'è sullo schermo è roba nostra.
      const debole = PAGINA_DI_FILO && (!giro.inFondo || giro.consumato);
      const rivendica = (forte && escFortiDiFila < TETTO_PROVE_FORTI)
        || (debole && escDeboliDiFila < TETTO_PROVE_DEBOLI);
      if (rivendica) {
        if (forte) { escFortiDiFila++; escDeboliDiFila = 0; } else { escDeboliDiFila++; }
        try { chrome.runtime.sendMessage({ type: MSG.ESC_CONSUMATO }).catch(() => {}); } catch (_) {}
        return;
      }
      azzeraRivendicazioni();
      contentFullscreen = false; // evita ripetizioni mentre il main esce
      try { chrome.runtime.sendMessage({ type: MSG.EXIT_FULLSCREEN }).catch(() => {}); } catch (_) {}
    }

    // Ctrl/Cmd+Z torna alla pagina precedente (#267), salvo dentro un campo di testo, dove
    // resta «annulla». In capture e anche sulle pagine bloccate: è navigazione del browser.
    window.addEventListener('keydown', (e) => {
      if ((e.key !== 'z' && e.key !== 'Z') || e.shiftKey || e.altKey) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      // composedPath()[0] vede oltre lo shadow DOM; controlliamo anche
      // activeElement nel caso il keydown arrivi sul body con un campo a fuoco.
      const target = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
      if (isEditable(target) || isEditable(document.activeElement)) {
        // In un campo vuoto non c'è niente da disfare: subito dopo un'azione di Filo (chiesta in chat, col cursore
        // rimasto nella casella) è lei che si vuole annullare (#1461). Il campo resta suo: niente indietro.
        if (campoVuoto(isEditable(target) ? target : document.activeElement)) {
          chrome.runtime.sendMessage({ type: MSG.CONTATORI_EVENTO, misura: 'tasto-annulla' }).catch(() => {});
        }
        return;
      }
      // Il campo dentro un componente chiuso lo vede solo la regola intera (src/shared/campoTesto.js).
      if (self.SN_CAMPO_TESTO && self.SN_CAMPO_TESTO.scriveQui(document) === true) return;
      // Una pagina di Filo in cui Ctrl+Z annulla anche fuori dai campi (l'Editor, un foglio, un mazzo) se lo tiene.
      // Lo stesso con una foto in mano (#3489).
      if (PAGINA_DI_FILO && (document.documentElement.dataset.filoCtrlZ === 'pagina' || document.documentElement.dataset.filoFoto)) return;
      e.preventDefault();
      e.stopPropagation();
      // `daAnnulla`: subito dopo un'azione di Filo è anche il suo annullo, per i contatori (#1461).
      chrome.runtime.sendMessage({ type: MSG.NAV_BACK, daAnnulla: true }).catch(() => {});
    }, { capture: true });

    // Filo spento sul sito si decide a ogni gesto, non al caricamento (#589.2): tutto si monta, e ogni porta chiede
    // isBlocked() quando scatta. Il ponte del tasto destro lo legge da qui, prima di dare l'evento al menu.
    seguiSpento();
    SpellCheck.init(impostazioniDelCorrettore());

    // Sulle pagine web si passa dal listener window+capture del preload, per essere primi
    // anche dove il contextmenu è bloccato; sulle filo:// in BUBBLE, hanno un menu loro.
    if (typeof self.__snSetContextMenuHandler === 'function') {
      self.__snSetContextMenuHandler(onContextMenu);
      if (typeof self.__snSetMenuDelSitoPrima === 'function') self.__snSetMenuDelSitoPrima(menuDelSitoPrima);
    } else {
      // L'unica porta del tasto destro qui, anche per quello dato prima che il menu ascoltasse (#2444.1): una
      // condizione nuova per cedere il passo vale da sola per tutti e due.
      const alMenuDiFilo = (e) => {
        if (e.defaultPrevented || isBlocked()) return; // la pagina interna ha il SUO menu
        onContextMenu(e);
      };
      window.addEventListener('contextmenu', alMenuDiFilo);
      const datoPrima = self.__snTastoDestroInAttesa?.();
      if (datoPrima) alMenuDiFilo(datoPrima);
    }
    self.SN_COMBINAZIONI_PAGINA?.init({
      bloccato: () => isBlocked() && !PAGINA_DI_FILO,
      sotto: (x, y) => deepElementsFromPoint(x, y)[0] || null,
      tastoDestro: (e) => onContextMenu(e),
    }, settings);
    // Prefetch "Spiega" appena l'utente seleziona del testo, così quando apre il
    // menu il risultato è già in cache. Debounce + dedup gestiti dallo scheduler.
    document.addEventListener('selectionchange', Actions.schedulePrefetchExplain);
    // Chi si ferma prima di rilasciare il mouse o il dito non cambia più la selezione: il rilascio, gesto vero, la
    // prepara (#1070); la pressione lunga del dito seleziona prima del rilascio.
    for (const tipo of ['mouseup', 'touchend']) {
      document.addEventListener(tipo, (e) => { if (e.isTrusted) Actions.schedulePrefetchExplain(); }, true);
    }
    // #2084 — una scheda lasciata su un campo di testo del sito ci scrive titolo e indirizzo, anche dentro un riquadro
    // incorporato: lì la porta il main, su indicazione del frame di sopra (src/shared/schedaTrascinata.js).
    if (self.SN_FILO_UI?.nelloStrato !== true && /^https?:$/.test(location.protocol)) { try { self.SN_SCHEDA_TRASCINATA?.ascolta({ campi: true }); } catch (_) {} }
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      // Spento sul sito tacciono le azioni sulla pagina; lo stato (impostazioni, schermo intero) si segue lo stesso.
      if (isBlocked() && AZIONI_DA_FUORI.has(msg?.type)) return;
      onRuntimeMessage(msg, sender, sendResponse);
      return true; // mantieni il canale aperto per sendResponse asincrono
    });
    // Marker per i test: `filoReady` dice solo che i moduli sono caricati, questo che i
    // listener sono attivi, spellcheck compreso. Innocuo a runtime.
    try { document.documentElement.dataset.filoContentReady = '1'; } catch (_) {}
  }

  // Campionatore del colore tab e colore identità del sito: src/content/pageColor.js.

  // ------------------------------------------------------------
  // Segnali di attività della tab (spec §2.1)
  // ------------------------------------------------------------
  // Riporta al main quanto ha scrollato (0-100%). L'ultima interazione la dice solo il gesto vero che il preload riferisce
  // da ogni frame (filo:gesto-pagina, filo:rotella): un segnale solo per la pagina e i riquadri (#1618.1, #1727.1).
  function startTabActivityReporter() {
    let lastSentScroll = -1;
    let pending = false;

    function scrollPct() {
      const doc = document.documentElement;
      const max = (doc.scrollHeight || 0) - window.innerHeight;
      if (max <= 0) return 0; // pagina che non scrolla → consumata per intero? la lasciamo a 0
      const y = window.scrollY || doc.scrollTop || 0;
      return Math.max(0, Math.min(100, (y / max) * 100));
    }
    // A stile calcolato: lo sguardo parte da un timer, e gli sfondi vietati dalla CSP partirebbero da qui.
    const misurato = (fatto) => self.SN_A_STILE_FATTO.subito(() => fatto(Math.round(scrollPct())));

    function send(extra) {
      try {
        Promise.resolve(chrome.runtime.sendMessage({ type: MSG.TAB_ACTIVITY, ...extra })).catch(() => {});
      } catch (_) {}
    }

    function onScroll() {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        misurato((pct) => {
          if (pct === lastSentScroll) return;
          lastSentScroll = pct;
          send({ scrollPct: pct });
        });
      }, 500);
    }

    window.addEventListener('scroll', onScroll, { passive: true });

    setTimeout(() => misurato((pct) => {
      lastSentScroll = pct;
      send({ scrollPct: pct });
    }), 600);

    // Fin dove è arrivato il video (o l'audio) più lungo della pagina: lo scroll di una pagina video non dice se è
    // stato visto a metà (#349.1). Sotto il minuto è un'anteprima o una pubblicità.
    const MEDIA_MIN_S = 60;
    const MEDIA_OGNI_MS = 5000;
    let lastSentMedia = -1;
    let ultimoMedia = -Infinity;
    function mediaPct() {
      let lungo = null;
      for (const m of document.querySelectorAll('video, audio')) {
        if (Number.isFinite(m.duration) && m.duration >= MEDIA_MIN_S && (!lungo || m.duration > lungo.duration)) lungo = m;
      }
      return lungo && lungo.currentTime > 0 ? Math.max(0, Math.min(100, (lungo.currentTime / lungo.duration) * 100)) : null;
    }
    function onMedia(e) {
      const ora = performance.now();
      if (e.type === 'timeupdate' && ora - ultimoMedia < MEDIA_OGNI_MS) return;
      ultimoMedia = ora;
      const p = mediaPct();
      if (p == null) return;
      const pct = Math.round(p);
      if (pct === lastSentMedia) return;
      lastSentMedia = pct;
      send({ mediaPct: pct });
    }
    // Gli eventi dei media non risalgono: si prendono in cattura.
    for (const tipo of ['timeupdate', 'pause', 'seeked', 'ended']) {
      window.addEventListener(tipo, onMedia, { passive: true, capture: true });
    }
  }

  // Testo scritto dall'utente e non ancora inviato: finché ce n'è la pulizia non chiude la scheda
  // (#824). Conta il testo nato da un gesto (o scritto da Filo per lui), seguito per contenuto; il sito
  // l'ha ricevuto quando una richiesta riuscita lo porta (src/main/tabs.js). Contano anche le scelte di un questionario
  // (scelteModulo.js). Porte: tests/tab-auto-archive.spec.mjs e tests/pulizia-quanto-proteggere.spec.mjs.
  function startFormTracker() {
    if (/^filo:\/\/(options|preferences)\//i.test(location.href)) return;
    const PAGINA_DI_FILO = /^filo:/i.test(location.href);
    // Area in cui l'utente ha scritto → testo che mostrava prima che ci scrivesse.
    const aree = new Map();
    const basi = new WeakMap();
    // Caselle a più righe ed editor: il solo testo che si segue fuori dal suo campo.
    const lunghe = new WeakSet();
    // Componenti chiusi in cui è arrivata una scrittura: il testo lì dentro non si legge.
    const opachi = new Set();
    // Testo di un campo tolto dalla pagina: la pagina può tenerlo in memoria (il passo dopo di una
    // procedura, il riepilogo), quindi protegge finché non ricompare in un campo o non parte. { t, righe }
    const orfani = [];
    // Le righe di ogni area all'ultima rilettura: tolta dalla pagina, un editor non le dà più.
    const righeViste = new WeakMap();
    // Testo uscito dal campo senza una prova d'arrivo (un dialogo chiuso col nome ricomparso nella pagina): se il sito
    // poi respinge la richiesta che lo porta, torna da proteggere (#1808). { t, righe }
    const spariti = [];
    // Le ultime righe non vuote scritte in ogni area: la pagina può svuotarla prima della rilettura a riposo.
    const ultimeRighe = new WeakMap();
    // Impronte dei testi lunghi mandati al server: la risposta può rimetterli in un campo.
    const partiti = new Set();
    let ultimoMandato = null;
    let ultimeImpronte = '';
    let ultimoTocco = null;
    let rilettura = null;
    // L'ultimo clic fuori da un campo o Invio: dice «chiesto adesso» a una richiesta che legge soltanto.
    const CERCA_MS = 10_000;
    let ultimoInvioAMano = -Infinity;
    const scrittoIl = new WeakMap();
    // Pallini, spunte e tendine di un questionario (#824.5): le pagine di Filo salvano da sole.
    const scelte = !PAGINA_DI_FILO && globalThis.SN_SCELTE_MODULO
      ? globalThis.SN_SCELTE_MODULO.crea({ diFilo: (el) => diFilo(el), cambiato: () => aggiorna() }) : null;
    // Ciò che ferma l'aggiornamento da solo e non la pulizia: i gesti che hanno cambiato la pagina (#4296).
    const gesti = !PAGINA_DI_FILO && globalThis.SN_SCELTE_MODULO
      ? globalThis.SN_SCELTE_MODULO.creaGesti({ gesto: (e) => gesto(e), diFilo: (el) => diFilo(el), campoDiTesto, fuori: (el) => aree.has(el) || diRicerca(el) }) : null;
    // Un modulo di scelte mandato da uno script della pagina: lo spegne la prima richiesta riuscita che segue.
    const inviiDiScelte = [];
    const TIPI_DI_TESTO = /^(text|search|email|url|tel|password|number)$/;
    function campoDiTesto(t) {
      if (t && t.nodeType === 3) t = t.parentElement;
      if (!t || !t.tagName) return null;
      const tag = t.tagName.toUpperCase();
      if (tag === 'TEXTAREA') return t;
      if (tag === 'INPUT') return TIPI_DI_TESTO.test(String(t.type || 'text').toLowerCase()) ? t : null;
      return globalThis.SN_CAMPO_TESTO.radiceModificabile(t);
    }
    // Una ricerca non è una bozza: si riscrive in un attimo, e quella dal vivo ha già
    // dato i risultati senza un invio da riconoscere. Senza la regola, nel dubbio è un messaggio.
    function diRicerca(el) {
      const R = globalThis.SN_RICERCA_CAMPO;
      try { return !!R && R.eRicerca(R.trattiDi(el)); } catch (_) { return false; }
    }
    // Il nome o la mail di un accesso: arrivati al sito non sono una bozza, anche se restano nel campo.
    function diAccesso(area) {
      if (/^input$/i.test(area.tagName) && String(area.type).toLowerCase() === 'password') return true;
      try {
        const box = area.form || area.parentElement?.parentElement?.parentElement;
        return !!box && !!box.querySelector('input[type=password i]');
      } catch (_) { return false; }
    }
    const grande = (el) => { try { const r = el.getBoundingClientRect(); return r.width >= 8 && r.height >= 8; } catch (_) { return true; } };
    function primoGrande(da, body) {
      for (let p = da, n = 0; p && p !== body && n < 8; p = p.parentElement, n++) if (grande(p)) return p;
      return null;
    }
    // Gli editor di codice ricevono i tasti in una casella minuscola e mostrano il testo
    // altrove: l'area è il contenitore visibile, o quello su cui si è cliccato per scrivere.
    const areaDelCampo = new WeakMap();
    function areaDi(campo) {
      if (campo.isContentEditable) return campo;
      let area = areaDelCampo.get(campo);
      if (area && area.isConnected) return area;
      const body = campo.ownerDocument.body;
      const tocco = ultimoTocco && ultimoTocco.ownerDocument === campo.ownerDocument ? ultimoTocco : null;
      area = grande(campo) ? campo : (primoGrande(campo.parentElement, body) || (tocco && primoGrande(tocco, body)) || campo);
      areaDelCampo.set(campo, area);
      return area;
    }
    function testo(area) {
      const tag = area.tagName.toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'INPUT') return area.value || '';
      if (area.isContentEditable) return area.textContent || '';
      return area.innerText || area.textContent || '';
    }
    const { compatto: pulito, essenziale, porta } = globalThis.SN_TESTO_SCRITTO;
    // Casella a pi\u00F9 righe \u2192 il suo testo all'ultima richiesta riuscita che lo portava al sito.
    const ricevuti = new WeakMap();
    // Campo di una riga \u2192 il suo testo dopo l'ultima scrittura dell'utente: se la pagina lo cambia
    // (una voce scelta dai suggerimenti, una correzione) quel testo non \u00E8 pi\u00F9 suo.
    const digitati = new WeakMap();
    // Cambiati dall'utente senza che resti un testo nuovo da leggere: svuotati da lui, o solo con un'altra formattazione.
    const svuotate = new WeakSet();
    const formattate = new WeakSet();
    const sostituito = (area) => !lunghe.has(area) && digitati.has(area) && essenziale(testo(area)) !== digitati.get(area);
    // Un riquadro tolto dalla pagina lascia i suoi nodi «connessi» a un documento morto.
    const viva = (a) => a.isConnected && !!(a.ownerDocument && a.ownerDocument.defaultView);

    // Quello che Filo scrive per l'utente (Incolla, dettatura, sostituzioni, l'agente) arriva con
    // eventi sintetici dal suo mondo isolato e conta come un gesto; quelli della pagina no.
    let daFilo = 0;
    const segnate = new WeakSet();
    function segnaScrittureDiFilo(win) {
      if (PAGINA_DI_FILO) return;
      try {
        const proto = win.EventTarget.prototype;
        if (segnate.has(proto)) return;
        segnate.add(proto);
        const originale = proto.dispatchEvent;
        proto.dispatchEvent = function (ev) { daFilo++; try { return originale.call(this, ev); } finally { daFilo--; } };
      } catch (_) {}
    }
    const gesto = (e) => e.isTrusted || daFilo > 0 || PAGINA_DI_FILO;

    // Un'area vuota resta in elenco: l'editor può rimetterci il testo dopo l'evento.
    function stato() {
      let daInviare = false;
      for (const [area, base] of aree) {
        if (!viva(area)) { lascia(area, base); continue; }
        const ora = pulito(testo(area));
        if (ora && ora !== pulito(base) && !sostituito(area)) daInviare = true;
      }
      // Un componente chiuso tolto dalla pagina non dice se il testo è ricomparso: resta protetto.
      return daInviare || opachi.size > 0 || orfani.length > 0 || (!!scelte && scelte.daInviare());
    }
    function righeDi(area) {
      let s = '';
      try { s = area.isContentEditable ? area.innerText || area.textContent || '' : testo(area); } catch (_) { s = testo(area); }
      return s.split(/\r\n|\r|\n/).map(pulito).filter(Boolean);
    }
    function lascia(area, base) {
      aree.delete(area);
      // Una password non è una bozza: dopo un accesso fatto senza cambiare pagina proteggerebbe per sempre.
      if (/^input$/i.test(area.tagName) && String(area.type).toLowerCase() === 'password') return;
      const t = pulito(testo(area));
      if (!t || t === pulito(base) || orfani.some((o) => o.t === t)) return;
      if (ricevuti.get(area) === t || sostituito(area)) return;
      const viste = righeViste.get(area);
      orfani.push({ t, righe: viste && viste.join('') === t ? viste : [t], dialogo: nelDialogo.get(area) || null });
      if (orfani.length > 100) orfani.shift();
    }
    // Un dialogo chiuso dopo «Crea» si porta via il campo, e la pagina mostra il nome come suo contenuto: quel testo
    // non è più a rischio. Lo dice la pagina che lo mostra più volte di quando il dialogo era aperto; chiuso con
    // Annulla non ricompare, e resta protetto. Solo i campi di una riga: un messaggio in un riepilogo non è partito.
    const nelDialogo = new WeakMap();
    const inDialogo = new Set();
    const DIALOGO = 'dialog, [role="dialog" i], [role="alertdialog" i], [aria-modal="true" i]';
    function volteNellaPagina(doc, ess) {
      let s = '';
      try { s = essenziale((doc.body && doc.body.innerText) || ''); } catch (_) { return 0; }
      let n = 0;
      for (let i = s.indexOf(ess); i >= 0; i = s.indexOf(ess, i + ess.length)) n++;
      return n;
    }
    function fotografaDialoghi() {
      for (const area of inDialogo) {
        if (!aree.has(area) || !viva(area)) { inDialogo.delete(area); continue; }
        if (!area.getClientRects().length) continue;
        const ess = essenziale(testo(area));
        if (ess) nelDialogo.set(area, { ess, volte: volteNellaPagina(area.ownerDocument, ess), doc: area.ownerDocument });
      }
    }
    function ricomparsi() {
      for (let i = orfani.length - 1; i >= 0; i--) {
        const d = orfani[i].dialogo;
        if (d && essenziale(orfani[i].t) === d.ess && volteNellaPagina(d.doc, d.ess) > d.volte) {
          const [o] = orfani.splice(i, 1);
          spariti.push({ t: o.t, righe: o.righe });
          if (spariti.length > 20) spariti.shift();
        }
      }
      // Un dialogo chiuso senza toglierlo dalla pagina tiene il campo nascosto, col testo dentro.
      for (const area of inDialogo) {
        const d = nelDialogo.get(area);
        if (!d || !aree.has(area) || !viva(area) || area.getClientRects().length) continue;
        const ora = testo(area);
        if (essenziale(ora) === d.ess && volteNellaPagina(d.doc, d.ess) > d.volte) aree.set(area, ora);
      }
    }
    // Ricevuto = una richiesta riuscita ne porta ogni riga. Una casella a più righe protegge finché il
    // testo è lì (un'anteprima lo porta come un salvataggio); tolta dalla pagina, non lascia un orfano.
    // Un campo di una riga ancora pieno protegge come una casella anche dopo una richiesta riuscita: il sito l'ha
    // ricevuto, non per forza tenuto (#824.1, scelta B dell'owner). Restano fuori l'accesso e la ricerca chiesta a mano.
    function partito(inviato, lettura) {
      if (typeof inviato !== 'string' || !inviato) return;
      const dentro = (t, righe) => porta(inviato, t, righe);
      // Cercato = scritto, poi chiesto con un bottone o con Invio; un controllo a ogni pausa parte senza.
      const cercato = (area) => lettura === true && Date.now() - ultimoInvioAMano < CERCA_MS
        && ultimoInvioAMano >= (scrittoIl.get(area) || 0);
      // Il campo può sparire mentre la richiesta è in viaggio: prima diventa un orfano, poi si cerca.
      stato();
      for (const area of [...aree.keys()]) {
        if (!viva(area)) continue;
        const ora = testo(area);
        if (!pulito(ora) || !dentro(ora, righeDi(area))) continue;
        if (lunghe.has(area) || !(cercato(area) || diAccesso(area))) ricevuti.set(area, pulito(ora)); else aree.set(area, ora);
      }
      if (scelte) for (const s of inviiDiScelte.splice(0)) if (Date.now() - s.at < CERCA_MS) scelte.spegni(s.form);
      for (let i = orfani.length - 1; i >= 0; i--) if (dentro(orfani[i].t, orfani[i].righe)) orfani.splice(i, 1);
      aggiorna();
    }
    // Una richiesta respinta dal sito che porta un testo già uscito dalla casella (svuotata dalla pagina, o il dialogo
    // chiuso): quel testo non è arrivato, e torna a proteggere la scheda finché una richiesta riuscita non lo porta.
    function respinto(inviato) {
      if (typeof inviato !== 'string' || !inviato) return;
      inviiDiScelte.length = 0;
      stato();
      const candidati = spariti.splice(0);
      for (const [area, base] of aree) {
        const ora = viva(area) ? pulito(testo(area)) : '';
        if (ora && ora !== pulito(base)) continue;
        const righe = ultimeRighe.get(area);
        if (righe && righe.length) candidati.push({ t: righe.join(''), righe });
      }
      for (const c of candidati) {
        if (!porta(inviato, c.t, c.righe)) continue;
        if (!orfani.some((o) => o.t === c.t)) orfani.push({ t: c.t, righe: c.righe, dialogo: null });
        if (orfani.length > 100) orfani.shift();
      }
      // Un dialogo chiuso il cui nome il sito ha respinto: la pagina che lo mostra non basta più a dirlo arrivato.
      for (const o of orfani) if (o.dialogo && porta(inviato, o.t, o.righe)) o.dialogo = null;
      aggiorna();
      mandaImpronte();
    }
    function impronta(s) {
      let h1 = 0xdeadbeef;
      let h2 = 0x41c6ce57;
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 2654435761);
        h2 = Math.imul(h2 ^ c, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
    }
    // `daPerdere`: qui c'è un testo scritto o cambiato a mano che il sito non ha ricevuto, in qualunque campo; Filo non
    // prova a indovinare se saprebbe rimetterlo. Fra i gesti va quello che il sito ha ricevuto (di solito è arrivato, ma
    // un'anteprima lo riceve e non lo tiene) e il campo svuotato, di cui una richiesta non può dire se lo porta.
    // `nonTorna`: di quel testo, ciò che Filo non saprebbe rimettere riaprendo la pagina (#4308).
    function testiDaInviare() {
      const st = gesti ? gesti.stato() : { gesti: [] };
      // Il campo tolto da una pagina di Filo è di un riquadro confermato o annullato.
      let daPerdere = opachi.size > 0 || (orfani.length > 0 && !PAGINA_DI_FILO);
      let nonTorna = daPerdere;
      for (const [area, base] of aree) {
        if (!viva(area) || siConserva(area)) continue;
        const t = pulito(testo(area));
        if (t === pulito(base) && !(t && formattate.has(area))) continue;
        const mandato = !!t && ricevuti.get(area) === t;
        if (t && !mandato) {
          daPerdere = true;
          if (!torna(area, base)) nonTorna = true;
        } else if (gesti && (mandato || svuotate.has(area))) st.gesti.push({ t: scrittoIl.get(area) || 0, come: 'testo', nome: gesti.nome(area), volte: 1, mandato });
      }
      return { daPerdere, nonTorna, ...st };
    }
    // Una casella di Filo che salva da sé lo dice con l'attributo (src/shared/caselleAlSicuro.js).
    const siConserva = (area) => PAGINA_DI_FILO && !!area.closest('[data-si-conserva]');
    // Il testo di un sito torna solo in un campo che nasce vuoto: su uno già pieno Filo non scrive.
    function torna(area, base) {
      try { return !pulito(base) && !!globalThis.SN_TESTO_CHE_TORNA?.(area); } catch (_) { return false; }
    }
    function impronte() {
      const out = new Set(partiti);
      for (const [area, base] of aree) {
        if (!lunghe.has(area) || !viva(area)) continue;
        const t = pulito(testo(area));
        if (t && t !== pulito(base) && ricevuti.get(area) !== t) out.add(impronta(t));
      }
      return [...out].slice(-50);
    }
    function invia(payload) {
      try { Promise.resolve(chrome.runtime.sendMessage(payload)).catch(() => {}); } catch (_) {}
    }
    // L'interazione la dice il gesto vero (src/preload/presenza.js): il testo scritto dice solo se c'è da inviare.
    function manda(ora) {
      ultimoMandato = ora;
      invia({ type: MSG.TAB_ACTIVITY, formDirty: ora });
    }
    // Le impronte partono a riposo (dopo la rilettura, all'invio, al ricontrollo), mai a ogni tasto.
    function mandaImpronte() {
      const imp = impronte();
      const k = imp.join(',');
      if (k === ultimeImpronte) return;
      ultimeImpronte = k;
      invia({ type: MSG.TAB_ACTIVITY, impronte: imp });
    }
    function aggiorna() {
      const ora = stato();
      if (ora !== ultimoMandato) manda(ora);
    }

    const bersaglio = (e) => (e.composedPath && e.composedPath()[0]) || e.target;
    // I riquadri di Filo nella pagina (feedback, spiegazioni, Aiuto) non sono del sito: il loro
    // testo parte o si butta col riquadro. Vale l'elenco di chi li ha disegnati, non l'attributo.
    function diFilo(el) {
      let nostre = [];
      try { nostre = self.SN_FILO_UI?.aperti?.() || []; } catch (_) {}
      for (let n = el; n && nostre.length;) {
        if (nostre.some((r) => r === n || (r.contains && r.contains(n)))) return true;
        const radice = n.getRootNode && n.getRootNode();
        n = radice && radice.host ? radice.host : null;
      }
      return false;
    }
    function campoDa(e) {
      const el = campoDiTesto(bersaglio(e));
      return el && !diRicerca(el) && !diFilo(el) ? el : null;
    }
    // Da dentro un componente chiuso la scrittura arriva al suo host, che non è un campo.
    function opaco(e) {
      if (typeof e.inputType !== 'string') return null;
      const t = bersaglio(e);
      if (!t || t.nodeType !== 1 || t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName)) return null;
      return diFilo(t) ? null : t;
    }
    function aRiposo() {
      clearTimeout(rilettura);
      rilettura = setTimeout(() => {
        stato();
        for (const area of aree.keys()) {
          const r = righeDi(area);
          righeViste.set(area, r);
          if (r.length) ultimeRighe.set(area, r);
        }
        adotta(null);
        ricomparsi();
        fotografaDialoghi();
        aggiorna();
        mandaImpronte();
      }, 400);
    }
    // Un editor di codice riceve i tasti in una casella a più righe e mostra il testo altrove.
    const aPiuRighe = (el) => !!el && (el.tagName.toUpperCase() === 'TEXTAREA' || el.isContentEditable);
    function scritto(area, base, campo) {
      if (!aree.has(area)) aree.set(area, base);
      if (pulito(testo(area))) svuotate.delete(area); else svuotate.add(area);
      if (/^(input|textarea)$/i.test(area.tagName)) { const r = righeDi(area); if (r.length) ultimeRighe.set(area, r); }
      if (aPiuRighe(area) || aPiuRighe(campo)) lunghe.add(area);
      else {
        digitati.set(area, essenziale(testo(area)));
        try { if (area.closest(DIALOGO)) inDialogo.add(area); } catch (_) {}
      }
      aggiorna();
      aRiposo();
    }
    function scrittoInOpaco(e) {
      const h = opaco(e);
      if (!h || opachi.has(h)) return;
      opachi.add(h);
      aggiorna();
    }
    const iniziale = (a) => (/^(input|textarea)$/i.test(a.tagName) ? a.defaultValue || '' : '');
    // Il clic su «Crea» arriva col dialogo ancora aperto: l'ultimo momento per contare il nome nella pagina.
    function onTocco(e) {
      ultimoTocco = bersaglio(e);
      fotografaRighe();
      if (inDialogo.size) fotografaDialoghi();
    }
    // Al clic, non alla pressione: il campo lasciato manda il suo «change» in mezzo, e varrebbe come scritto dopo.
    function onClic(e) {
      if (e.isTrusted && !campoDiTesto(bersaglio(e))) ultimoInvioAMano = Date.now();
    }
    function onTasto(e) {
      if (e.key !== 'Enter') return;
      if (e.isTrusted) ultimoInvioAMano = Date.now();
      fotografaRighe();
      if (inDialogo.size) fotografaDialoghi();
    }
    // Un editor non rilegge le righe a ogni tasto come una casella: il clic o l'Invio che manda sono l'ultimo momento
    // prima che la pagina lo svuoti, e senza le righe un rifiuto del sito non ritrova il testo (#1808.2).
    function fotografaRighe() {
      for (const area of aree.keys()) {
        if (/^(input|textarea)$/i.test(area.tagName) || !viva(area)) continue;
        const r = righeDi(area);
        if (r.length) ultimeRighe.set(area, r);
      }
    }
    function onPrima(e) {
      if (!gesto(e)) return;
      const campo = campoDa(e);
      if (!campo) { scrittoInOpaco(e); return; }
      const area = areaDi(campo);
      if (!aree.has(area)) basi.set(area, testo(area));
    }
    function onFormInput(e) {
      if (!gesto(e)) return;
      const campo = campoDa(e);
      if (!campo) { scrittoInOpaco(e); return; }
      const area = areaDi(campo);
      // Il «change» arriva lasciando il campo o con Invio, dopo l'ultimo tasto: non è una scrittura nuova.
      if (e.type !== 'change') scrittoIl.set(area, Date.now());
      if (/^format/.test(e.inputType || '')) { formattate.add(area); ricevuti.delete(area); }
      scritto(area, basi.has(area) ? basi.get(area) : iniziale(area), campo);
    }
    function onScelta(e) {
      if (scelte && gesto(e)) scelte.onCambio(bersaglio(e));
    }
    // Molti editor ricchi incollano e ricevono il trascinamento da soli, senza «input».
    function onIncolla(e) {
      if (!gesto(e)) return;
      const campo = campoDa(e);
      if (!campo) return;
      const area = areaDi(campo);
      scrittoIl.set(area, Date.now());
      scritto(area, testo(area), campo);
      setTimeout(() => {
        if (aree.has(area) && !lunghe.has(area)) digitati.set(area, essenziale(testo(area)));
        aggiorna();
      }, 0);
    }

    // Chi invia davvero lascia la pagina. Se la pagina trattiene l'invio, un rifiuto e un invio
    // via script si somigliano: lì decide la risposta del sito alla richiesta che porta il testo (partito).
    // Il testo si smette di seguire solo quando il documento se ne va (lo azzera il main): un modulo
    // mandato in un'altra scheda, in un riquadro o senza cambiare pagina lo lascia nella casella.
    function onSubmit(e) {
      const form = e.target;
      const conScelte = !!form && !!scelte && scelte.contaNel(form);
      if (form && gesti) setTimeout(() => { if (!e.defaultPrevented) gesti.inviato(form); }, 0);
      if (!form || (!aree.size && !conScelte)) return;
      mandaImpronte();
      setTimeout(() => {
        if (e.defaultPrevented) {
          if (conScelte) inviiDiScelte.push({ form, at: Date.now() });
          return;
        }
        if (conScelte) scelte.spegni(form);
        let conTesto = conScelte;
        for (const [a, base] of [...aree]) {
          if (a.form !== form && !(form.contains && form.contains(a))) continue;
          const ora = pulito(testo(a));
          if (ora && ora !== pulito(base) && !sostituito(a)) conTesto = true;
          inPartenza(a, base);
        }
        let dest = '';
        let azione = '';
        let accesso = false;
        try {
          accesso = !!form.querySelector('input[type=password]');
          dest = (e.submitter && e.submitter.getAttribute('formtarget')) || form.getAttribute('target') || '';
          azione = (e.submitter && e.submitter.getAttribute('formaction')) || '';
        } catch (_) {}
        if (conTesto) segnalaInvio(form, dest, azione, accesso);
        aggiorna();
        mandaImpronte();
      }, 0);
    }
    // L'impronta del testo lungo che parte: la pagina che risponde può rimetterlo in un campo, ed è ancora suo.
    function inPartenza(a, base) {
      const t = lunghe.has(a) ? pulito(testo(a)) : '';
      if (t && t !== pulito(base)) partiti.add(impronta(t));
    }
    // Il testo ora sta nella pagina di prima: se il sito respinge l'invio la pulizia deve saperlo (main). Da un
    // riquadro cambia pagina il riquadro, e il main ne riconosce la risposta dall'indirizzo del modulo.
    // Un modulo con la password è un accesso o un'iscrizione, non una bozza: della sua risposta non si tiene conto, ma
    // la pagina che lascia non è una bozza abbandonata seguendo un collegamento (#824.2).
    function segnalaInvio(form, dest, azione = '', accesso = false) {
      let url = '';
      try {
        if (/^dialog$/i.test(form.getAttribute('method') || '')) return;
        url = new URL(azione || form.getAttribute('action') || '', form.ownerDocument.baseURI).href;
      } catch (_) {}
      const nelRiquadro = IS_SUBFRAME || form.ownerDocument !== document;
      if (!nelRiquadro || /^_top$/i.test(dest)) {
        if (!/^(|_self|_top)$/i.test(dest)) return;
        invia(accesso ? { type: MSG.TAB_ACTIVITY, uscitaModulo: true } : { type: MSG.TAB_ACTIVITY, invioPagina: true, pwPrima: passwordFuori(form) });
      } else if (!accesso && /^(|_self)$/i.test(dest) && /^https?:/i.test(url)) {
        let titoloPrima = '';
        try { titoloPrima = form.ownerDocument.title || ''; } catch (_) {}
        invia({ type: MSG.TAB_ACTIVITY, invioRiquadro: url, pwPrima: passwordFuori(form), titoloPrima });
      }
    }
    // Una password già nella pagina dell'invio, fuori dal modulo: nella pagina dopo non vuol dire sessione scaduta.
    function passwordFuori(form) {
      const A = globalThis.SN_ACCESSO_FISSO;
      try { return !!A && A.passwordDiAccesso(form.ownerDocument, form); } catch (_) { return false; }
    }
    // Il modulo parte anche senza il suo bottone (uno script, un controllo antispam, un editor in un
    // riquadro che copia il testo nel modulo): conta quello che il modulo porta, non da dove si è scritto.
    function onDatiModulo(e) {
      const form = e.target;
      if (!form || !aree.size || !e.formData) return;
      let dest = '';
      let accesso = false;
      try {
        accesso = !!form.querySelector('input[type=password]');
        dest = form.getAttribute('target') || '';
      } catch (_) { return; }
      const valori = [];
      try {
        for (const [, v] of e.formData) {
          if (typeof v !== 'string' || !v) continue;
          const t = /[<&]/.test(v) ? new DOMParser().parseFromString(v, 'text/html').body.textContent || '' : v;
          valori.push(essenziale(t));
        }
      } catch (_) {}
      let conTesto = false;
      for (const [a, base] of aree) {
        if (!viva(a) || sostituito(a)) continue;
        const ora = testo(a);
        if (!pulito(ora) || pulito(ora) === pulito(base)) continue;
        const ess = essenziale(ora);
        if (ess && valori.some((v) => v.includes(ess))) {
          if (!accesso) inPartenza(a, base);
          conTesto = true;
        }
      }
      if (!conTesto) return;
      // Senza il bottone non c'è onSubmit: le impronte partono qui, prima che la pagina se ne vada (#1808.2).
      if (!accesso) mandaImpronte();
      segnalaInvio(form, dest, '', accesso);
    }

    // Il documento e le radici aperte dei componenti che contiene. Costa un giro di tutta la
    // pagina: solo al ricontrollo, mai al caricamento.
    function radici(doc) {
      const out = [doc];
      for (let i = 0; i < out.length; i++) for (const el of out[i].querySelectorAll('*')) if (el.shadowRoot) out.push(el.shadowRoot);
      return out;
    }
    function* documenti(doc, n = 0) {
      yield doc;
      if (n >= 4) return;
      for (const r of radici(doc)) for (const f of r.querySelectorAll('iframe, frame')) {
        const d = globalThis.SN_RIQUADRI_IN_ARRIVO?.documento(f);
        if (d) yield* documenti(d, n + 1);
      }
    }
    // Il testo dell'utente si segue per contenuto: un campo che mostra il testo di un'area tolta
    // (cambio di editor) o rimandato dal server (anteprima, invio respinto, passo dopo) è ancora suo.
    function adotta(daServer) {
      const cercate = new Set(Array.isArray(daServer) ? daServer.map(String) : []);
      if (!cercate.size && !orfani.length) return;
      for (const doc of documenti(document)) for (const r of radici(doc)) {
        for (const el of r.querySelectorAll('textarea, [contenteditable], input')) {
          const nascosto = el.tagName.toUpperCase() === 'INPUT' && String(el.type).toLowerCase() === 'hidden';
          const area = nascosto ? el : campoDiTesto(el);
          if (!area || aree.has(area) || area.readOnly || area.disabled || diRicerca(area) || diFilo(area)) continue;
          const t = pulito(testo(area));
          if (!t) continue;
          const o = orfani.findIndex((x) => x.t === t || (x.t.length >= 20 && t.includes(x.t)));
          if (o < 0 && !cercate.has(impronta(t))) continue;
          if (o >= 0) orfani.splice(o, 1);
          aree.set(area, '');
          if (area.tagName.toUpperCase() !== 'INPUT' || nascosto) lunghe.add(area);
        }
      }
    }
    // I riquadri senza indirizzo proprio (gli editor classici scritti dalla pagina)
    // non caricano Filo: li segue il documento che li contiene. Riaggiungere gli
    // ascoltatori non li duplica, e dopo un document.open() li rimette.
    function osserva(win) {
      const o = { passive: true, capture: true };
      segnaScrittureDiFilo(win);
      try {
        win.addEventListener('pointerdown', onTocco, o);
        win.addEventListener('click', onClic, o);
        win.addEventListener('keydown', onTasto, o);
        win.addEventListener('beforeinput', onPrima, o);
        win.addEventListener('input', onFormInput, o);
        win.addEventListener('change', onFormInput, o);
        win.addEventListener('change', onScelta, o);
        if (gesti) gesti.ascolta(win);
        win.addEventListener('paste', onIncolla, o);
        win.addEventListener('drop', onIncolla, o);
        win.addEventListener('submit', onSubmit, o);
        win.addEventListener('formdata', onDatiModulo, o);
        win.addEventListener('blur', onUscita);
        win.document.addEventListener('load', onCaricato, o);
        for (const f of win.document.querySelectorAll('iframe, frame')) riquadro(f);
      } catch (_) {}
    }
    // Uno che carica ancora il suo indirizzo non si tocca (perderebbe il suo Filo, #1560): lo riprende onCaricato.
    function riquadro(f) {
      const w = globalThis.SN_RIQUADRI_IN_ARRIVO?.finestra(f);
      try { if (!w || !w.document) return; } catch (_) { return; }
      osserva(w);
    }
    const eRiquadro = (t) => !!(t && t.tagName && /^i?frame$/i.test(t.tagName));
    function onCaricato(e) { if (eRiquadro(e.target)) riquadro(e.target); }
    function onUscita(e) {
      const w = e.target;
      setTimeout(() => {
        try {
          let a = w.document.activeElement;
          while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
          if (eRiquadro(a)) riquadro(a);
        } catch (_) {}
      }, 0);
    }

    // Tornando Indietro il browser rimette nei campi il testo di prima, senza
    // eventi: è ancora testo dell'utente.
    function adottaRipristinati() {
      let nav = null;
      try { nav = performance.getEntriesByType('navigation')[0]; } catch (_) {}
      if (!nav || nav.type !== 'back_forward') return;
      if (gesti) gesti.adotta(document.querySelectorAll('input, select'));
      for (const el of document.querySelectorAll('input, textarea')) {
        if (!campoDiTesto(el) || diRicerca(el) || !grande(el) || el.value === el.defaultValue) continue;
        aree.set(el, el.defaultValue);
        if (el.tagName.toUpperCase() === 'TEXTAREA') lunghe.add(el);
      }
    }
    adottaRipristinati();
    // In un riquadro Filo si monta al primo tocco: quel che si è scritto prima
    // dell'arrivo di questo script sta nel campo col fuoco.
    if (IS_SUBFRAME && gesti) {
      gesti.adotta([document.activeElement]);
      if (globalThis.SN_PRIMO_GESTO) gesti.primoGesto(globalThis.SN_PRIMO_GESTO);
    }
    const attivo = IS_SUBFRAME && campoDiTesto(document.activeElement);
    if (attivo && !diRicerca(attivo) && areaDi(attivo) === attivo
      && (attivo.isContentEditable || attivo.value !== attivo.defaultValue)) {
      aree.set(attivo, attivo.isContentEditable ? '' : attivo.defaultValue);
      if (attivo.isContentEditable || attivo.tagName.toUpperCase() === 'TEXTAREA') lunghe.add(attivo);
    }
    if (aree.size) { aggiorna(); mandaImpronte(); }

    osserva(window);
    // Pagina tornata dalla cache di navigazione: per il main è un documento nuovo.
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      manda(stato(), false);
      ultimeImpronte = '';
      mandaImpronte();
    });
    // Il testo partito su un collegamento sempre aperto e confermato dal server, o respinto: il main lo legge come una
    // richiesta riuscita o respinta.
    const collegamento = globalThis.SN_COLLEGAMENTO_APERTO;
    if (typeof collegamento === 'string' && collegamento) {
      window.addEventListener(collegamento, (e) => {
        if ((!aree.size && !orfani.length) || typeof e.detail !== 'string' || !e.detail) return;
        invia({ type: MSG.TAB_ACTIVITY, collegamento: e.detail });
      }, true);
      window.addEventListener(`${collegamento}:r`, (e) => {
        if (!aree.size || typeof e.detail !== 'string' || !e.detail) return;
        invia({ type: MSG.TAB_ACTIVITY, collegamentoRespinto: e.detail });
      }, true);
    }
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.FORM_SENT) { try { if (msg.respinto === true) respinto(msg.testo); else partito(msg.testo, msg.lettura); } catch (_) {} return; }
      if (!msg || msg.type !== MSG.FORM_RECHECK) return;
      osserva(window);
      stato();
      try { adotta(msg.impronte); } catch (_) {}
      try { ricomparsi(); } catch (_) {}
      manda(stato(), false);
      mandaImpronte();
      if (msg.testi === true) invia({ type: MSG.TAB_ACTIVITY, daInviare: testiDaInviare() });
    });
  }

  // Le richieste di fuori che agiscono sulla pagina: con Filo spento sul sito non partono (#843).
  const AZIONI_DA_FUORI = new Set([MSG.TOP_FRAME_COMMAND, MSG.BARRA_FUORI, MSG.BARRA_ETICHETTE_CHIEDI, MSG.SHOW_TOAST]);

  // Gli avvisi di sistema li mostra solo la pagina che si sta guardando: in un'altra applicazione nessuno li vedrebbe.
  function inVistaAdesso() {
    return !IS_SUBFRAME && document.visibilityState === 'visible' && document.hasFocus();
  }

  function mostraAvviso(msg) {
    // `rimedio` sceglie solo fra le pagine note di SN_CHAT_ERRORS: l'indirizzo non viaggia nel messaggio.
    Popup?.showToast?.(String(msg.text || ''), {
      duration: Number(msg.duration) || 2800, rimedio: msg.rimedio || null, segnala: typeof msg.segnala === 'string' ? msg.segnala : '',
    });
  }

  // Il segno che legge il ponte del tasto destro (page-preload.js) a ogni clic, rifatto a ogni cambio dell'elenco.
  // Spegnendosi se ne va il menu di Filo già aperto; l'Aiuto aperto resta, perché ci si sta parlando.
  function seguiSpento() {
    const spento = isBlocked();
    if (spento && self.__snFiloSpento !== true) { try { Menu.close(); } catch (_) {} }
    self.__snFiloSpento = spento;
    riferisciAiuto();
  }

  function isBlocked() { return !!motivoBlocco(); }

  // 'pagina' dove Filo non c'è mai, 'sito' dove l'utente l'ha spento; '' altrimenti.
  function motivoBlocco() {
    const url = location.href;
    // Dentro un riquadro «about:blank» e «about:srcdoc» sono contenuto di chi lo ospita, non
    // pagine di sistema: lì il menu deve esserci come ovunque (#405).
    const embeddedAbout = IS_SUBFRAME && /^about:(blank|srcdoc)/i.test(url);
    if (!embeddedAbout && PAGES_WITHOUT_MENU_PREFIXES.some((p) => url.startsWith(p))) return 'pagina';
    const blocklist = settings?.blocklist || [];
    const matches = (host) => !!host && blocklist.some((d) => host === d || host.endsWith('.' + d));
    // Se l'utente ha spento Filo su un sito, deve restare spento anche nei
    // riquadri che quel sito incorpora: il riquadro ha un'altra origine e da
    // solo non lo saprebbe, quindi guarda l'indirizzo della pagina ospite.
    if (matches(hostOfUrl(pageUrl))) return 'sito';
    return matches(location.hostname) ? 'sito' : '';
  }

  function hostOfUrl(url) {
    try { return new URL(String(url || '')).hostname; } catch (_) { return ''; }
  }

  // Indirizzo della pagina che ospita questo frame: arriva dal main, perché da dentro un
  // riquadro di un'altra origine non è leggibile.
  let pageUrl = '';
  // Finché il main non l'ha detto non si sa: vale incognito, e la selezione non parte da sola verso un modello.
  let inIncognito = true;

  async function fetchSettings() {
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.GET_SETTINGS });
      if (res && typeof res.pageUrl === 'string') pageUrl = res.pageUrl;
      if (res && typeof res.incognito === 'boolean') inIncognito = res.incognito;
      return res?.settings || self.SN_CONST.DEFAULT_SETTINGS;
    } catch (_) {
      return self.SN_CONST.DEFAULT_SETTINGS;
    }
  }

  function applyTheme(theme) {
    let resolved = theme;
    if (theme === 'system') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.snTheme = resolved;
  }

  // Token estetici scelti dall'utente per le superfici Filo nella pagina (#146.1).
  // Idempotente, quindi innocuo anche sulle pagine filo://, dove ci pensa pageBootstrap: lì scrive come lui, coi token
  // delle sole pagine di Filo, o toglierebbe l'immagine della home (#2649).
  function applyThemeTokens(tokens) {
    const reg = self.SN_THEME_TOKENS;
    if (reg) reg.applyToDocument(document, tokens || {}, { filo: location.protocol === 'filo:' });
    // I riquadri chiusi sui siti non leggono --sn-font dal documento (lo scrive anche il sito): il carattere glielo
    // diciamo da qui, e la famiglia generica la sceglie SN_FILO_UI (#1342).
    self.SN_FILO_UI?.carattereScelto?.(tokens && tokens.font);
  }

  // Il vero elemento cliccato. Il listener contextmenu vive su window (via il
  // ponte del page-preload): quando l'evento nasce DENTRO uno shadow root (i
  // "componenti" web usati dai siti moderni) `e.target` viene ri-targettizzato
  // all'host del componente, e closest()/tagName non vedono più il link,
  // l'immagine o il campo davvero cliccati. composedPath()[0] attraversa lo
  // shadow boundary e restituisce l'elemento reale.
  // Dentro un riquadro chiuso di Filo (spiegazione, Modifica, feedback) il nodo vero lo sa solo SN_FILO_UI.
  function realTarget(e) {
    const UI = self.SN_FILO_UI;
    if (e && UI?.bersaglio) return UI.bersaglio(e);
    return (typeof e?.composedPath === 'function' && e.composedPath()[0]) || e?.target || null;
  }

  // `closest()` si ferma al confine del componente: sui siti moderni la copertina di una
  // scheda sta in un componente dentro l'<a>, e la risalita tornava null (#444).
  function closestAcrossShadow(el, selector) {
    let node = el;
    while (node) {
      const hit = node.closest?.(selector);
      if (hit) return hit;
      const root = node.getRootNode?.();
      node = (root && root.host) ? root.host : null;
    }
    return null;
  }

  // `elementsFromPoint` di un componente restituisce l'HOST, mai il contenuto: qui si
  // ripete il colpo dentro ogni shadow root, le parti prima del loro host (#444).
  function deepElementsFromPoint(x, y) {
    const out = [];
    const seen = new Set();
    const collect = (root) => {
      let hits = [];
      try { hits = root.elementsFromPoint?.(x, y) || []; } catch (_) { hits = []; }
      for (const el of hits) {
        if (!el || seen.has(el)) continue;
        seen.add(el);
        const ombra = el.shadowRoot || self.SN_FILO_UI?.ombraDi?.(el);
        if (ombra) collect(ombra);
        out.push(el);
      }
    };
    try { collect(document); } catch (_) {}
    return out;
  }

  // ------------------------------------------------------------
  // Handler contextmenu
  // ------------------------------------------------------------
  // ------------------------------------------------------------
  // Il menu che il sito si disegna da sé (#975): «Menu di <sito>» in cima, e la scelta di aprirlo subito.
  // Chi ascolta e il clic rigiocato stanno in src/preload/menu-del-sito.js; la scelta per sito in menuDelSito.siti.
  // ------------------------------------------------------------
  // Il sito è quello del frame cliccato: il menu di un riquadro è del suo sito, non della pagina che lo ospita.
  function hostQui() {
    try { return String(location.hostname || '').toLowerCase().replace(/\.+$/, ''); } catch (_) { return ''; }
  }

  function menuDelSitoPrima() {
    const h = hostQui();
    const siti = settings?.menuDelSito?.siti;
    if (!h || !Array.isArray(siti)) return false;
    return siti.some((d) => typeof d === 'string' && d && (h === d || h.endsWith(`.${d}`)));
  }

  // Il nome che il sito dà a sé stesso; senza, il suo indirizzo. Testo della pagina: niente caratteri che girano la riga.
  const NOME_SITO_MAX = 40;
  function nomeDelSito() {
    const meta = (sel) => { try { return document.querySelector(sel)?.getAttribute('content') || ''; } catch (_) { return ''; } };
    let n = meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]')
      || meta('meta[name="apple-mobile-web-app-title"]');
    n = String(n).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
    if (n.length > NOME_SITO_MAX) n = `${n.slice(0, NOME_SITO_MAX - 1).trimEnd()}…`;
    return n || hostQui().replace(/^www\./, '');
  }

  // La voce c'è se sul cammino del clic la pagina ascolta il tasto destro; col menu del sito già al primo posto,
  // dal menu aperto con Shift c'è sempre: è da lì che si torna a quello di Filo.
  function statoMenuDelSito(e, opzioni) {
    const M = self.__snMenuDelSito;
    if (!M || PAGINA_DI_FILO || !hostQui()) return null;
    const nodo = realTarget(e);
    if (!nodo || self.SN_FILO_UI?.inside?.(nodo)) return null;
    const prima = menuDelSitoPrima();
    if (!(prima && opzioni && opzioni.conMaiusc) && !M.ascolta(nodo)) return null;
    return {
      nodo, prima, nome: nomeDelSito(),
      x: e.clientX, y: e.clientY, sx: e.screenX, sy: e.screenY,
      ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, clic: Date.now(),
    };
  }

  // Dopo il clic sulla voce, non dentro: il clic che risale al documento chiuderebbe il menu appena aperto.
  function apriMenuDelSito(sito) {
    Popup.conta({ misura: 'menu-nativo', voce: 'menu_del_sito:voce' });
    setTimeout(async () => {
      let esito = null;
      try { esito = await self.__snMenuDelSito.apri(sito); } catch (_) { esito = null; }
      if (esito !== 'menu' || sito.prima) return;
      try { await chrome.runtime.sendMessage({ type: MSG.MENU_DEL_SITO_SCELTO }); } catch (_) {}
    }, 0);
  }

  function impostaMenuDelSito(attivo) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.MENU_DEL_SITO_IMPOSTA, attivo, avvisa: true })).catch(() => {}); } catch (_) {}
  }

  // `conMaiusc`: sui siti dove il tasto destro apre il loro menu, Shift porta qui (#975).
  async function onContextMenu(e, opzioni) {
    // Il tasto destro su un'icona del menu aperto è il menu dell'icona (#2555), non un menu nuovo.
    if (Menu.tastoDestroDentro?.(e)) { e.stopPropagation(); return; }
    // Se l'utente tiene Shift premuto, lascia passare il menu nativo (escape hatch); Shift+F10 è la tastiera che chiede il nostro.
    if (e.shiftKey && !(opzioni && opzioni.conMaiusc) && !(Menu.daTastiera && Menu.daTastiera())) {
      if (e.isTrusted) Popup.conta({ misura: 'menu-nativo', voce: 'shift_tasto_destro' });
      return;
    }
    // Prima di ogni attesa: dopo, il cammino dell'evento non c'è più.
    const sito = statoMenuDelSito(e, opzioni);

    // stopPropagation tiene fuori il menu del sito; NON stopImmediatePropagation, che
    // soffocherebbe l'evento del correttore nativo, né preventDefault.
    e.stopPropagation();

    const avviso = self.SN_AVVISI?.avvisoSotto?.(realTarget(e));
    // Il «+N» in cima a una pila parla della pila: le stesse voci dei suoi tasti (#1477.1).
    const pila = self.SN_AVVISI?.pilaDi?.(realTarget(e)) || null;
    if (avviso || (pila && pila.inTesta(realTarget(e)))) { contaContesto(['avviso']); openAvvisoMenu(avviso, e, pila); return; }
    // Il documento trovato dall'Aiuto (#947.3): le azioni di un file, non quelle della pagina.
    const file = self.SN_SIDEBAR?.fileSotto?.(realTarget(e));
    if (file) { contaContesto(['file']); Menu.open({ x: e.clientX, y: e.clientY, items: file.map((a) => ({ type: 'item', label: a.label, onClick: () => a.fn() })) }); return; }
    // I comandi del lettore video (#3491) hanno ognuno il suo menu; sul video restano le voci di ogni video.
    if (self.SN_LETTORE_VIDEO_PAGINA?.menu(e, realTarget(e))) return;

    // Il correttore (#1446): su un segno, il menu del segno; nelle caselle di una riga, che Filo non segna, la parola
    // sotto il cursore. Il resto è il menu normale, che sul campo porta «Correggi tutti gli errori».
    try {
      if (SpellCheck && (SpellCheck.erroriAttivi() || SpellCheck.suggerimentiAttivi() || SpellCheck.segnapostiAttivi())) {
        const rt = realTarget(e);
        // Il valore sopra un segnaposto (#1448) ha il menu del suo segnaposto.
        const valore = SpellCheck.valoreSotto(rt);
        if (valore) {
          contaContesto(['campo']);
          await openSpellMarksMenu(valore.el, { errore: null, suggerimento: valore.segno }, e, sito);
          return;
        }
        const editableEl = SpellCheck.findSupportedEditable(rt);
        if (editableEl) {
          const sotto = SpellCheck.segniSotto(editableEl, e.clientX, e.clientY);
          if (sotto.errore || sotto.suggerimento) {
            contaContesto(['campo']);
            await openSpellMarksMenu(editableEl, sotto, e, sito);
            return;
          }
          // Una parola che il browser segna e Filo no (il dizionario non ancora pronto, un campo mai entrato col fuoco):
          // la proposta del browser, come nelle caselle di una riga.
          const wordCtx = SpellCheck.erroriAttivi() ? SpellCheck.getWordAt(editableEl, e.clientX, e.clientY) : null;
          const lingua = wordCtx && SpellCheck.linguaNelCampo ? SpellCheck.linguaNelCampo(editableEl, wordCtx.start) : '';
          if (wordCtx && !SpellCheck.parolaGiusta(editableEl, wordCtx.word)
            && ((!lingua && SpellCheck.getNativeSuggestions(wordCtx.word).length) || SpellCheck.sbagliataPerIlBrowser(wordCtx.word))) {
            contaContesto(['campo']);
            await openSpellWordMenu(editableEl, wordCtx, e, sito);
            return;
          }
        }
        const inputEl = SpellCheck.erroriAttivi() ? rt?.closest?.('input') : null;
        if (inputEl && isTextLikeInput(inputEl) && !SpellCheck.campoEscluso(inputEl)) {
          const wordCtx = SpellCheck.getInputWordAt?.(inputEl, e.clientX, e.clientY);
          if (wordCtx && !SpellCheck.isInDictionary(wordCtx.word)) {
            contaContesto(['campo']);
            await openSpellWordMenu(inputEl, wordCtx, e, sito);
            return;
          }
        }
      }
    } catch (err) {
      console.error('[SN] correttore, tasto destro: apro il menu normale', err);
    }

    await openNormalMenuAt(e, sito);
  }

  // Su che cosa si apre il box (#1468): bandiere da un elenco chiuso; la chiave, o «misto», la fa il main.
  function contaContesto(bandiere) { if (!MenuIcons.raccoglie()) Popup.conta({ misura: 'contesto-box', bandiere }); }
  // «livelli»: l'elemento trovato sotto un altro che lo copre (i `*Under` ci sono solo senza quello diretto).
  function bandiereDelContesto({ selInfo, linkEl, imgEl, mediaEl, mediaUnder, imgUnder, linkUnder, editable }) {
    const b = [];
    if (selInfo) b.push('selezione');
    if (linkEl || linkUnder) b.push('collegamento');
    if (imgEl || imgUnder) b.push('immagine');
    if (mediaEl || mediaUnder) b.push('media');
    if (editable) b.push('campo');
    if (linkUnder || imgUnder || mediaUnder) b.push('livelli');
    return b.length ? b : ['pagina'];
  }

  // Le azioni dell'avviso e «Chiudi», poi i comandi della sua pila, nello stesso ordine del menu degli avvisi della barra.
  function openAvvisoMenu(avviso, e, pila = null) {
    const items = [];
    if (avviso) {
      const { el, chiudi, azioni } = avviso;
      if (azioni) {
        for (const a of azioni) items.push({ type: 'item', label: a.label, onClick: () => a.fn() });
      } else {
        for (const b of el.querySelectorAll('button')) {
          const label = (b.textContent || '').trim();
          if (label) items.push({ type: 'item', label, onClick: () => b.click() });
        }
      }
      items.push({ type: 'item', label: I18n.t('popup_close'), onClick: () => chiudi() });
    }
    for (const c of (pila ? pila.comandi() : [])) items.push({ type: 'item', label: c.label, onClick: () => c.fn() });
    if (!items.length) return;
    Menu.open({ x: e.clientX, y: e.clientY, items });
  }

  // Solo gli input in cui ha senso una correzione: su password, email e number la
  // spellcheck nativa è disattivata o non significativa.
  function isTextLikeInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (el.disabled || el.readOnly) return false;
    const t = (el.getAttribute('type') || 'text').toLowerCase();
    if (!['text', 'search', ''].includes(t)) return false;
    // La correzione manda al modello la parola e tutto il campo: in una password resa visibile, no (#810.7).
    if (Extract?.campoSegreto?.(el)) return false;
    // Rispetta la disabilitazione esplicita.
    const sc = el.getAttribute('spellcheck');
    if (sc === 'false') return false;
    return true;
  }

  // Sul sito dove Filo è spento il correttore tace e il browser torna a sottolineare da sé (#589.2, #1446).
  function impostazioniDelCorrettore() {
    return isBlocked() ? { featureFlags: { spellcheck: false, spellcheckContext: false }, sitoSpento: true } : settings;
  }

  // Il campo dentro un blocco sigillato (shadow root chiuso, #471) sotto il tasto destro: la regola è quella di Ctrl+Z.
  function ospiteSigillato(target) {
    const el = self.SN_CAMPO_TESTO?.ospiteSigillato?.(document) || null;
    if (!el || self.SN_FILO_UI?.inside?.(el)) return null;
    return el === target || (el.contains && target && el.contains(target)) ? el : null;
  }

  // Che cosa c'è sotto il tasto destro e dove incollerà «Incolla»: lo leggono da qui il menu normale e quello del
  // correttore, prima di ogni attesa. `target`: l'elemento, quando il clic cade su un segno fuori dal suo campo.
  function leggiIlPunto(mouse, target = realTarget(mouse)) {
    // window.getSelection() non vede la selezione dentro <input>/<textarea>: la dà il nodo, per Taglia e Copia.
    const selInfo = Extract.getSelectionWithSentence(target) || getInputSelectionInfo(target);
    const contesto = detectContext(target, mouse.clientX, mouse.clientY);
    const ospite = contesto.editable ? null : ospiteSigillato(target);
    if (ospite) pasteContext = { kind: 'sigillato', el: ospite };
    else if (contesto.editable) capturePasteContext(target);
    else pasteContext = null;
    return {
      ...contesto, target, mouse,
      editable: contesto.editable || !!ospite,
      selInfo: selezioneSottoIlMouse(selInfo, mouse, contesto),
    };
  }

  async function openNormalMenuAt(e, sito = null) {
    // Timestamp del click destro: serve a onNextNativeSuggestion per decidere
    // se il broadcast `_spell:native` arrivato durante l'await sotto è già
    // pertinente a questa apertura del menu (altrimenti lo perdevamo).
    const openedAt = Date.now();
    const punto = leggiIlPunto(e);
    const { selInfo, target } = punto;
    const clipboardHistory = await primaDelMenu(sito, target);
    contaContesto(bandiereDelContesto(punto));
    const items = buildMenuItems({ ...punto, clipboardHistory, sito });

    // Slot riservato per la correzione ortografica nativa: nascosto finché
    // Electron non ci notifica via broadcast la parola misspelled e i
    // suggerimenti. Posizionato in cima al menu come voce principale.
    //
    // Lo riserviamo su OGNI menu normale, non solo sui <input> (#438). Il
    // correttore nativo di Chromium vede il campo anche dove noi non riusciamo a
    // capire cosa è stato cliccato: dentro i blocchi "sigillati" (shadow root
    // chiuso) il bersaglio reale non è raggiungibile da nessuna API di pagina, e
    // lì il menu restava senza correzione pur essendoci una parola sbagliata
    // sotto al cursore. Il broadcast arriva SOLO quando Chromium ha davvero
    // trovato una parola errata sotto al click, quindi su un menu qualunque lo
    // slot resta invisibile e non costa nulla. La sostituzione passa da
    // applyNativeCorrection, che agisce sul campo a fuoco senza doverlo
    // identificare dalla pagina. Resta appeso al correttore: se l'utente lo ha
    // spento, niente slot e niente suggerimenti.
    // Nei campi dove i segni li disegna Filo (#1446) decide il correttore: una parola che sa giusta (un cognome scartato
    // dal modello, una parola ignorata) non riprende dal browser la sua «correzione».
    // «Correggi tutto», «Controlla» e «Annulla correzione» sono icone della griglia (azioniDelContesto).
    const campoDiFilo = SpellCheck?.findSupportedEditable?.(target) || null;
    const wantCorrection = !!SpellCheck && SpellCheck.erroriAttivi();
    let updateCorrection = null;
    if (wantCorrection) {
      items.unshift(
        {
          type: 'correction',
          label: '',
          loading: false,
          hidden: true,
          onClick: null,
          subItems: [],
          onMount: (_root, update) => { updateCorrection = update; },
        },
        { type: 'separator', hidden: true },
      );
    }
    const revealNativeCorrection = (word, suggestions) => {
      const sugg = (suggestions || []).filter((s) => s && s !== word);
      if (!updateCorrection || !sugg.length) return;
      const top = sugg[0];
      const subItems = sugg.slice(1, 5).map((s) => ({
        label: s,
        onClick: () => applyNativeCorrection(word, s),
      }));
      updateCorrection({
        hidden: false,
        label: top,
        loading: false,
        onClick: () => applyNativeCorrection(word, top),
        subItems,
      });
    };

    // Su una selezione lo strato apre il menu accanto al testo, senza coprirlo (#1450).
    Menu.open({ x: e.clientX, y: e.clientY, items, keepOnScroll: !!selInfo, selezione: !!selInfo });

    if (wantCorrection) {
      // Col timestamp di apertura il modulo spellcheck consegna subito un broadcast già
      // arrivato durante l'await qui sopra, invece di lasciarci aspettare.
      SpellCheck.onNextNativeSuggestion?.(({ word, suggestions }) => {
        if (!suggestions?.length || (campoDiFilo && SpellCheck.parolaGiusta(campoDiFilo, word))) return;
        revealNativeCorrection(word, suggestions);
      }, { since: openedAt });
    }
  }

  // Applica un suggerimento nativo sostituendo la SELEZIONE, che è la parola segnata dal
  // correttore: è l'unica strada nei blocchi sigillati (#438), dove il campo è fuori mano.
  function applyNativeCorrection(word, suggestion) {
    if (!suggestion) return;
    if (word && SpellCheck?.accettata) SpellCheck.accettata(word, suggestion);
    try {
      const sel = window.getSelection && window.getSelection();
      const selected = sel ? String(sel) : '';
      if (word && selected.trim() === String(word).trim()) SpellCheck?.scriveFilo?.(document.activeElement, suggestion);
      if (word && selected.trim() === String(word).trim()
          && document.execCommand('insertText', false, suggestion)) return;
    } catch (_) {}
    chrome.runtime.sendMessage({ type: MSG.REPLACE_MISSPELLING, suggestion });
  }

  // Quello che il menu chiede al main prima di aprirsi, insieme: la cronologia degli appunti (solo nello strato dei
  // riquadri, getClipboardHistory) e lo stato delle icone della finestra portate nella fila (Indietro spento senza dove
  // tornare).
  async function primaDelMenu(sito = null, target = null) {
    const [cronologia] = await Promise.all([
      Actions.getClipboardHistory(), Promise.resolve(MenuIcons?.prepara?.()).catch(() => {}), chiediIconaDelSito(sito),
      chiediEccezioniDelSito(), self.SN_CREDENZIALI?.primaDelMenu(target),
    ]);
    return cronologia;
  }

  // #1276.1 — se su questo sito la pubblicità passa: la voce del tasto destro dice cosa farà il clic.
  let eccezioniDelSito = null;
  function chiediEccezioniDelSito() {
    eccezioniDelSito = null;
    if (PAGINA_DI_FILO) return Promise.resolve();
    return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.ECCEZIONI_SITO_STATO }))
      .then((r) => { eccezioniDelSito = r && r.web ? r : null; }, () => {});
  }

  // Salva il target editabile e la sua selezione/range al momento dell'apertura
  // del menu, perché il click sul bottone del menu sposta il focus altrove.
  let pasteContext = null;
  function capturePasteContext(target) {
    pasteContext = contestoDelCampoDi(target);
  }
  function contestoDelCampoDi(target) {
    if (!target) return null;
    const inputEl = target.closest?.('input, textarea');
    if (inputEl && inputEl.matches('input, textarea')) {
      return {
        kind: 'input',
        el: inputEl,
        start: inputEl.selectionStart ?? inputEl.value.length,
        end: inputEl.selectionEnd ?? inputEl.value.length,
      };
    }
    const ceEl = target.closest?.('[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i]');
    if (ceEl) {
      const sel = window.getSelection();
      let range = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (ceEl.contains(r.startContainer)) range = r.cloneRange();
      }
      return { kind: 'ce', el: ceEl, range };
    }
    return null;
  }

  // Una richiesta a Filo parte dalla selezione di adesso (#1434.3). Se il fuoco è in un riquadro di Filo nel documento
  // (l'Aiuto delle sue pagine), la selezione è quella del campo che l'utente ha lasciato per entrarci.
  let campoLasciatoPerFilo = null;
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!el || self.SN_FILO_UI?.inside?.(el) || !isEditable(el)) return;
    campoLasciatoPerFilo = e.relatedTarget && self.SN_FILO_UI?.inside?.(e.relatedTarget) ? contestoDelCampoDi(el) : null;
  }, true);
  function prendiLaSelezioneDiAdesso(el) {
    if (el && self.SN_FILO_UI?.inside?.(el)) {
      pasteContext = campoLasciatoPerFilo && campoLasciatoPerFilo.el.isConnected ? campoLasciatoPerFilo : null;
    } else pasteContext = el && isEditable(el) ? contestoDelCampoDi(el) : null;
  }

  function restorePasteContext() {
    if (!pasteContext) return false;
    const { kind, el } = pasteContext;
    if (!el || !el.isConnected) { pasteContext = null; return false; }
    if (kind === 'input') {
      el.focus();
      try { el.setSelectionRange(pasteContext.start, pasteContext.end); } catch (_) {}
      return true;
    }
    // Il campo sta oltre il confine del blocco: dentro non si entra, si scrive finché il fuoco è ancora lì (#471).
    if (kind === 'sigillato') return document.activeElement === el;
    if (kind === 'ce') {
      el.focus();
      if (pasteContext.range) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(pasteContext.range);
      }
      return true;
    }
    return false;
  }

  // `mediaEl`: il click è sul media, ed è il contesto principale. `mediaUnder`: media sotto
  // al punto cliccato, ripiego SOLO senza altro contesto, o un video di sfondo ruberebbe.
  function findMedia(target, view) {
    const direct = (target?.tagName === 'VIDEO' || target?.tagName === 'AUDIO')
      ? target
      : closestAcrossShadow(target, 'video, audio');
    if (direct) return { mediaEl: direct, mediaUnder: null };
    let under = null;
    for (const el of view.stack) {
      if (el.tagName !== 'VIDEO' && el.tagName !== 'AUDIO') continue;
      if (!sameSurface(target, el, view)) continue;
      under = el;
      break;
    }
    return { mediaEl: null, mediaUnder: under };
  }

  // Immagine e collegamento SOTTO il punto cliccato: le schede sono strati sovrapposti, e
  // senza il ripiego per ogni famiglia lo stesso pixel dà menu diversi (#444).
  function findUnder(view, selector, anchor) {
    for (const el of view.stack) {
      const hit = closestAcrossShadow(el, selector);
      if (hit && sameSurface(anchor, hit, view)) return hit;
    }
    return null;
  }

  // Si adotta da sotto solo ciò che l'utente sta GUARDANDO, o una barra fissa o un manto
  // regalerebbero al menu un collegamento invisibile scelto dalla pagina (#444).
  const SURFACE_SLACK_PX = 4;
  // Sopra questa frazione il più grande CONTIENE il più piccolo invece di coprirlo: le
  // misure vere stanno lontane dalla soglia da tutte e due le parti.
  const CONTAINER_MIN_RATIO = 0.35;

  // Contenimento STRETTO su tutti e quattro i lati: la striscia del titolo condivide i
  // bordi con la copertina, e una tolleranza la scambiava per una copertura.
  function engulfs(outer, inner) {
    return outer.left < inner.left - SURFACE_SLACK_PX
      && outer.top < inner.top - SURFACE_SLACK_PX
      && outer.right > inner.right + SURFACE_SLACK_PX
      && outer.bottom > inner.bottom + SURFACE_SLACK_PX;
  }

  function swallows(outer, inner) {
    if (!engulfs(outer, inner)) return false;
    const areaOuter = outer.width * outer.height;
    const areaInner = inner.width * inner.height;
    return areaInner < areaOuter * CONTAINER_MIN_RATIO;
  }

  // Barre, riquadri dei cookie e inviti stanno in uno strato fisso: quello che finisce lì
  // sotto è contenuto seppellito, non la stessa scheda. Le schede vere non sono mai fisse.
  function inFixedLayer(el) {
    let node = el;
    while (node && node.nodeType === 1) {
      try {
        const p = getComputedStyle(node).position;
        if (p === 'fixed' || p === 'sticky') return true;
      } catch (_) { return false; }
      node = node.parentElement || node.getRootNode?.()?.host || null;
    }
    return false;
  }

  // Seconda prova: se fra il punto cliccato e il candidato non c'è niente di DIPINTO,
  // l'utente lo vede, e la geometria non ha più niente da aggiungere (#444).

  const SELF_PAINTING_TAGS = new Set([
    'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'SVG', 'IFRAME', 'EMBED', 'OBJECT',
    'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'HR', 'PROGRESS', 'METER',
  ]);
  // Sotto questa opacità uno sfondo non copre niente: serve solo a intercettare il mouse,
  // come i veli delle schede.
  const VEIL_ALPHA = 0.05;

  function colorAlpha(css) {
    const v = (css || '').trim();
    if (!v || v === 'transparent' || v === 'none') return 0;
    const m = /^rgba?\(([^)]+)\)$/.exec(v);
    if (!m) return 1;
    const parts = m[1].split(/[,/\s]+/).filter(Boolean);
    if (parts.length < 4) return 1;
    const a = parseFloat(parts[3]);
    return Number.isFinite(a) ? a : 1;
  }

  // Testo dei lettori di schermo ritagliato a un pixel: non deve far passare per opaco un
  // velo vuoto (le righe dei risultati ci infilano spesso il titolo ripetuto).
  function hasVisibleText(el) {
    const t = el.textContent;
    if (!t || !t.trim()) return false;
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      const box = r.getBoundingClientRect();
      return box.width > 2 && box.height > 2;
    } catch (_) {
      return true;
    }
  }

  function paintsSomething(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SELF_PAINTING_TAGS.has(el.tagName)) return true;
    let cs = null;
    try { cs = getComputedStyle(el); } catch (_) { return true; }
    if (!cs) return true;
    if (cs.visibility === 'hidden' || cs.opacity === '0') return false;
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    if (colorAlpha(cs.backgroundColor) > VEIL_ALPHA) return true;
    if (cs.boxShadow && cs.boxShadow !== 'none') return true;
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      if (cs[`border${side}Style`] !== 'none'
        && parseFloat(cs[`border${side}Width`]) > 0
        && colorAlpha(cs[`border${side}Color`]) > VEIL_ALPHA) return true;
    }
    return hasVisibleText(el);
  }

  // `contains()` non vede dentro uno shadow root: «la copertina sta dentro il
  // collegamento» risultava falso proprio sulle schede fatte a componenti.
  function containsAcrossShadow(ancestor, el) {
    if (!ancestor || !el) return false;
    let node = el;
    while (node) {
      if (node === ancestor) return true;
      node = node.parentNode || node.host || null;
    }
    return false;
  }

  // Se il rettangolo non copre il punto cliccato, l'elemento sta nella pila per uno
  // PSEUDO-elemento (il link steso con ::after): lì il rettangolo non misura niente.
  function coversPoint(rect, view) {
    if (!rect || !view) return false;
    return view.x >= rect.left && view.x <= rect.right
      && view.y >= rect.top && view.y <= rect.bottom;
  }

  // La pila arriva nell'ordine in cui si vede: chi sta prima sta sopra. Antenati e
  // discendenti di `el` non contano — per chi guarda un figlio È `el`.
  function coveredAt(el, view) {
    // Senza la pila non possiamo dimostrare niente: in dubbio resta il freno
    // geometrico, cioè il comportamento di prima.
    if (!el || !Array.isArray(view?.stack)) return true;
    for (const other of view.stack) {
      if (other === el) return false;
      if (containsAcrossShadow(el, other) || containsAcrossShadow(other, el)) continue;
      if (!coversPoint(other.getBoundingClientRect?.(), view)) continue;
      if (paintsSomething(other)) return true;
    }
    return true;
  }

  // Quanto del candidato può stare sotto uno strato ESTRANEO restando quello che l'utente
  // guarda: la striscia del titolo copre il 31% e passa, un pannello su mezza scheda no.
  const HIDDEN_FRACTION = 0.45;

  // Senza nessun colore leggibile si risponde 1: nel dubbio la sfumatura copre, perché
  // l'errore imprudente regala al menu un collegamento scelto dalla pagina.
  function minAlphaInCssImage(bg) {
    let min = Infinity;
    const re = /rgba?\([^)]+\)/g;
    let m;
    while ((m = re.exec(bg))) {
      const a = colorAlpha(m[0]);
      if (a < min) min = a;
    }
    if (/\btransparent\b/.test(bg)) min = 0;
    return min === Infinity ? 1 : min;
  }

  // La faccia del candidato sono lui, i suoi parenti DOM e una copertina; tutto il resto,
  // se ne copre più di HIDDEN_FRACTION, lo sta seppellendo.
  function hiddenBehindForeignPaint(cand, view) {
    if (!cand || !Array.isArray(view?.stack)) return false;
    const rb = cand.getBoundingClientRect?.();
    if (!rb || !(rb.width * rb.height > 0)) return false;
    for (const L of view.stack) {
      // Arrivati al candidato o alla sua famiglia DOM: da qui in giù è la sua
      // stessa faccia, non una copertura.
      if (L === cand || containsAcrossShadow(cand, L) || containsAcrossShadow(L, cand)) return false;
      if (!coversPoint(L.getBoundingClientRect?.(), view)) continue;
      // Le copertine sono la faccia della scheda, non una copertura.
      if (COVER_TAGS.has(L.tagName)) continue;
      // A nascondere è uno SFONDO COPRENTE: attorno ai glifi del testo si vede quello che c'è
      // dietro. I gradienti si contano per prudenza, l'immagine di sfondo no: è una copertina.
      let cs = null;
      try { cs = getComputedStyle(L); } catch (_) { continue; }
      if (!cs || cs.visibility === 'hidden') continue;
      const layerOpacity = parseFloat(cs.opacity);
      if (Number.isFinite(layerOpacity) && layerOpacity < 0.5) continue;
      const bg = cs.backgroundImage;
      if (bg && bg !== 'none' && bg.includes('url(')) continue;
      // Una sfumatura trasparente da qualche parte è un velo, non una copertura: nasconde solo
      // quella coprente su tutti i colori.
      const gradientHides = bg && bg !== 'none' ? minAlphaInCssImage(bg) >= 0.5 : false;
      const opaqueBg = gradientHides || colorAlpha(cs.backgroundColor) >= 0.5;
      if (!opaqueBg) continue;
      const r = L.getBoundingClientRect();
      const w = Math.min(r.right, rb.right) - Math.max(r.left, rb.left);
      const h = Math.min(r.bottom, rb.bottom) - Math.max(r.top, rb.top);
      if (w > 0 && h > 0 && (w * h) > rb.width * rb.height * HIDDEN_FRACTION) return true;
    }
    return false;
  }

  // Un contenuto appartiene a un collegamento se ci sta dentro nel DOM o se ne occupa la
  // superficie. Il DOM viene prima: rifare il conto sui rettangoli può solo togliere.
  function belongsTo(el, linkEl, view) {
    if (!el || !linkEl) return false;
    return containsAcrossShadow(linkEl, el) || sameSurface(el, linkEl, view);
  }

  function sameSurface(a, b, view) {
    if (!a || !b) return false;
    const ra = a.getBoundingClientRect?.();
    const rb = b.getBoundingClientRect?.();
    if (!ra || !rb) return false;
    const areaA = ra.width * ra.height;
    const areaB = rb.width * rb.height;
    if (!(areaA > 0) || !(areaB > 0)) return false;
    // I rettangoli valgono solo se sono quelli del punto cliccato: se uno dei due è nella
    // pila per uno pseudo-elemento, il suo rettangolo sta altrove e il conto è rumore.
    if (coversPoint(ra, view) && coversPoint(rb, view)) {
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w <= 0 || h <= 0) return false;
      if ((w * h) * 2 < Math.min(areaA, areaB)) return false;
      // Con fissità diverse i rettangoli non decidono: una barra condivide i bordi con ciò che
      // le scivola sotto. Decide la prova di visibilità, che una barra opaca non passa.
      if (inFixedLayer(a) === inFixedLayer(b)
        && !hiddenBehindForeignPaint(b, view)
        && !swallows(ra, rb) && !swallows(rb, ra)) return true;
    }
    // Prova diretta, e vale da sola: se nessuno dei due ha qualcosa di dipinto davanti, in
    // questo punto sono entrambi sotto gli occhi dell'utente (#444).
    return !coveredAt(a, view) && !coveredAt(b, view);
  }

  // Il riconoscimento sta in un posto solo: il menu si apre da due strade (normale e
  // correzione), e copiato in entrambe lo stesso clic dava due menu diversi.
  function detectContext(target, x, y) {
    const linkEl = closestAcrossShadow(target, Actions.SELETTORE_COLLEGAMENTO);
    const imgEl = target?.tagName === 'IMG' ? target : closestAcrossShadow(target, 'img');
    // Un solo hit-test per tutte e tre le famiglie: è la stessa pila. `view` = la pila PIÙ
    // il punto, perché un rettangolo vale come misura solo se copre quel punto.
    const view = { stack: deepElementsFromPoint(x, y), x, y };
    const { mediaEl, mediaUnder } = findMedia(target, view);
    const imgUnder = imgEl ? null : findUnder(view, 'img', target);
    // Il collegamento lo può dire il DOM (la copertina adottata sta dentro un
    // <a>) prima ancora della pila di strati.
    const linkUnder = linkEl ? null : findLinkUnder(view, target, mediaUnder || imgUnder);
    // Un lettore disegnato dal sito (#1660): solo dove niente altro risponde, come ogni ripiego, e col freno del #444:
    // un filmato sepolto sotto un pannello opaco non è il lettore che l'utente sta guardando (#3052).
    let delLettore = (mediaEl || mediaUnder || imgEl || linkEl || imgUnder || linkUnder) ? null : Actions.mediaDelLettore(target);
    if (delLettore && hiddenBehindForeignPaint(delLettore, view)) delLettore = null;
    return {
      linkEl,
      imgEl,
      mediaEl,
      // I tre `*Under` escono da qui GIÀ VAGLIATI: chi li legge a valle non deve rifare il
      // controllo, né può dimenticarselo.
      mediaUnder: mediaUnder || delLettore,
      imgUnder,
      linkUnder,
      // Gli strati come li ha visti il freno: servono a valle per sapere se copertina e
      // collegamento sono la STESSA scheda, che i soli rettangoli sbagliano (#444).
      layers: view,
      editable: isEditable(target),
    };
  }

  // Prima il DOM: se la copertina adottata sta dentro un <a>, la pagina ha già detto che
  // sono la stessa scheda. Poi la pila: sotto una COPERTINA sì, sotto del testo no (#499).
  const COVER_TAGS = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'PICTURE', 'OBJECT', 'EMBED']);
  function coverInFront(hit, view) {
    if (!Array.isArray(view?.stack)) return false;
    for (const other of view.stack) {
      if (other === hit) return false;
      if (!coversPoint(other.getBoundingClientRect?.(), view)) continue;
      if (COVER_TAGS.has(other.tagName)) return true;
      // Molte copertine vere sono un contenitore con l'immagine di SFONDO, non
      // un tag immagine: per chi guarda è la stessa faccia della scheda.
      try {
        const bg = getComputedStyle(other).backgroundImage;
        if (bg && bg !== 'none') return true;
      } catch (_) {}
    }
    return false;
  }

  function findLinkUnder(view, target, contentUnder) {
    const owner = contentUnder ? closestAcrossShadow(contentUnder, Actions.SELETTORE_COLLEGAMENTO) : null;
    const hit = owner || findUnder(view, Actions.SELETTORE_COLLEGAMENTO, target);
    if (!hit) return null;
    try {
      // Un collegamento che non riceve i click non esiste per il menu (#499): un clic sinistro
      // lì non navigherebbe mai. Quelli trasparenti delle schede vere i click li ricevono.
      if (getComputedStyle(hit).pointerEvents === 'none') return null;
      // Seconda metà: un collegamento che non disegna niente ed è coperto da ciò che non è la
      // sua copertina è invisibile per costruzione, quindi per il menu non esiste (#499).
      if (!owner && !paintsSomething(hit) && !coverInFront(hit, view) && coveredAt(hit, view)) {
        return null;
      }
    } catch (_) {}
    return hit;
  }

  // La regola sta in src/shared/campoTesto.js: la stessa domanda arriva anche dal main,
  // dove su Mac la barra dei menu prende Ctrl/Cmd+Z prima di noi (#527).
  function isEditable(el) {
    return !!(self.SN_CAMPO_TESTO && self.SN_CAMPO_TESTO.campoDiTesto(el));
  }

  function campoVuoto(el) {
    if (!el) return false;
    const v = 'value' in el && typeof el.value === 'string' ? el.value : el.textContent;
    return typeof v === 'string' && v.trim() === '';
  }

  // Menu correzione: rosso = parola sotto il cursore, blu = errore contestuale.

  function getInputSelectionInfo(target) {
    const el = target?.closest?.('input, textarea');
    if (!el || !el.matches?.('input, textarea')) return null;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start == null || end == null || start === end) return null;
    const value = el.value || '';
    const selection = value.slice(start, end).trim();
    if (!selection) return null;
    const s = Extract.segretezza?.(null, el);
    if (s && s.segreto) return { selection, sentence: selection, ...s };
    return { selection, sentence: value.trim() || selection };
  }

  // Una selezione rimasta altrove non decide il menu di un'immagine, un collegamento o un filmato sotto il mouse: vale
  // solo se il clic le sta sopra. Senza, una frase selezionata prima dava a una foto la fila e le voci del testo.
  function selezioneSottoIlMouse(selInfo, punto, { imgEl, linkEl, mediaEl }) {
    if (!selInfo || !(imgEl || linkEl || mediaEl)) return selInfo;
    try {
      const g = window.getSelection();
      if (!g || !g.rangeCount) return selInfo;
      const x = punto.clientX;
      const y = punto.clientY;
      for (let i = 0; i < g.rangeCount; i++) {
        for (const r of g.getRangeAt(i).getClientRects()) {
          if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return selInfo;
        }
      }
      return null;
    } catch (_) {
      return selInfo;
    }
  }

  // Le voci del menu normale per i menu del correttore. Il valore di un segnaposto sta sopra il campo, fuori da lui (#3436).
  async function buildBaseItemsAt(editableEl, mouseEvent, { sito = null, ...opzioni } = {}) {
    const cliccato = realTarget(mouseEvent);
    const punto = leggiIlPunto(mouseEvent, editableEl.contains(cliccato) ? cliccato : editableEl);
    const clipboardHistory = await primaDelMenu(sito, punto.target);
    return buildMenuItems({ ...punto, clipboardHistory, sito, ...opzioni });
  }

  // Le voci del correttore (#2555): proposte e spiegazioni restano testo in cima, le azioni («Ignora», «Aggiungi al
  // dizionario», «Apri la fonte») vanno nella griglia per il loro verbo.
  function separaLeAzioni(voci) {
    const testo = [];
    const azioni = [];
    for (const v of voci) {
      if (v && (v.dinamica || ((v.type === 'item' || !v.type) && v.label && typeof v.onClick === 'function'))) azioni.push(v);
      else if (v) testo.push(v);
    }
    return { testo, azioni };
  }

  // La freccetta di una correzione: le altre proposte del dizionario, poi aggiungi, correggi da sé, gestisci.
  // `parola`: il segno è una parola sola, e allora si può aggiungere al dizionario o correggere da sé d'ora in poi.
  // `esito`: chi tiene la proposta per i contatori sa cosa ne ha fatto la persona (#1461).
  function buildRedSubItems(editableEl, wordCtx, correction, altSuggestions = [], parola = true, esito = () => {}) {
    const items = [];
    const seen = new Set([String(correction || '').toLowerCase()]);
    for (const s of altSuggestions) {
      const v = String(s || '').trim();
      if (!v || seen.has(v.toLowerCase())) continue;
      seen.add(v.toLowerCase());
      items.push({
        label: v,
        onClick: () => {
          esito('accettata');
          SpellCheck.applyFix(editableEl, { start: wordCtx.start, end: wordCtx.end }, v, { expectedSegment: wordCtx.word });
        },
      });
      if (items.length >= 4) break;
    }
    if (items.length) items.push({ type: 'separator' });
    if (parola) {
      items.push({
        label: I18n.t('spell_add_dict'),
        onClick: () => {
          esito('rifiutata');
          SpellCheck.addToDictionary(wordCtx.word);
          Popup.showToast(I18n.t('toast_added_to_dict'));
        },
      });
    }
    if (parola && correction) {
      items.push({
        label: I18n.t('spell_autocorrect'),
        onClick: async () => {
          esito('accettata');
          await SpellCheck.setAutocorrect(wordCtx.word, correction);
          SpellCheck.applyFix(editableEl, { start: wordCtx.start, end: wordCtx.end }, correction, { expectedSegment: wordCtx.word });
          Popup.showToast(I18n.t('toast_autocorrect_saved'));
        },
      });
    }
    items.push({ label: I18n.t('spell_manage'), onClick: () => chrome.runtime.sendMessage({ type: MSG.OPEN_SPELLCHECK_PAGE }) });
    return items;
  }

  // Una parola sola, senza spazi intorno: « il» ripetuto non è una parola da mettere nel dizionario.
  const unaParola = (s) => /^[^\s]+$/.test(String(s || ''));

  // Il perché di un segno, scritto sotto la sua proposta nella stessa voce (#2782), o da solo se non ne ha. Le righe le
  // scrive il correttore: il fumetto del valore di un segnaposto dice le stesse (#1642).
  const perche = (s) => ({ segno: s.segno === 'errore' ? 'errore' : 'suggerimento', righe: SpellCheck.righeDelPerche(s) });

  // «Controlla» su una parola (#1589.9): dove il livello di privacy chiede prima, aprire il menu non manda niente al
  // modello, e questa icona sì, a menu aperto. `manda(anticipata)` chiede il controllo e dice com'è finito; `mostra(stato)`
  // lo scrive nella riga. Dopo il clic l'icona resta al suo posto: un secondo clic non cade su quella accanto.
  function controlloNelMenu({ manda, mostra }) {
    const voce = { type: 'item', dinamica: true, verbo: 'controlla', label: '', onClick: null, tieneAperto: true };
    let inCorso = false;
    const clic = async () => {
      if (inCorso) return;
      inCorso = true;
      mostra('attesa');
      let esito = await manda(false);
      // Il clic ha trovato in viaggio una domanda partita da sola, che non è andata al modello.
      if (esito === 'aspetta') esito = await manda(false);
      inCorso = false;
      mostra(esito);
    };
    const offri = () => { voce.label = I18n.t('spell_controlla'); voce.onClick = clic; };
    if (SpellCheck.aspettaIlClic?.()) offri();
    return {
      voce,
      apri: async () => {
        if (await manda(true) !== 'aspetta' || voce.label) return;
        offri();
        aggiornaFila();
      },
    };
  }
  const NOTE_DEL_CONTROLLO = { attesa: 'spell_controllo_attesa', fatto: 'spell_controllo_niente', senza_proposta: 'spell_errore_generico' };
  const notaDelControllo = (stato, scritto, sopra = []) => ({
    segno: 'suggerimento',
    righe: [...sopra, { testo: I18n.t(NOTE_DEL_CONTROLLO[stato] || 'spell_controllo_fallito', String(scritto || '').trim()) }],
  });

  // Su un errore (#1446): la correzione in cima, un clic; il perché; «Ignora»; «Aggiungi al dizionario» per una parola.
  // Un candidato ancora da giudicare mostra la proposta del dizionario e chiede il controllo rapido, che quando risponde
  // aggiorna la riga nel menu aperto.
  function vociErrore(editableEl, errore) {
    const parola = { word: errore.segment, start: errore.start, end: errore.end };
    // Le proposte del dizionario: quelle che il browser ha mandato col tasto destro, o chieste adesso; arrivate dopo
    // l'apertura del menu, prendono il posto di quelle chieste. Con la lingua del campo riconosciuta valgono solo quelle
    // del dizionario di Filo in quella lingua: il browser propone nelle sue (#2756).
    const lingua = SpellCheck.linguaNelCampo ? SpellCheck.linguaNelCampo(editableEl, errore.start) : '';
    const mandate = unaParola(errore.segment) && !lingua ? SpellCheck.getNativeSuggestions(errore.segment) : [];
    let native = mandate.length ? mandate : (unaParola(errore.segment) ? SpellCheck.proposteDelBrowser(errore.segment, lingua) : []);
    let giudicato = null;
    let nota = '';
    const proposta =(s) => (s.correzioni && s.correzioni.length ? s.correzioni[0] : (s.dubbio ? native[0] : undefined));
    const etichetta = (s, c) => (c === '' ? I18n.t('spell_togli', s.segment.trim()) : c);
    const riga = (s) => {
      const c = proposta(s);
      return {
        hidden: false,
        perche: nota ? notaDelControllo(nota, s.segment, s.dubbio && nota !== 'fatto' ? perche(s).righe : []) : perche(s),
        label: c === undefined ? '' : etichetta(s, c),
        loading: false,
        onClick: c === undefined ? null : () => SpellCheck.correggi(editableEl, s, c),
        subItems: buildRedSubItems(editableEl, parola, c || '', s.dubbio ? native.slice(1) : native, unaParola(s.segment),
          (e) => SpellCheck.esitoSegno?.(editableEl, s, e)),
      };
    };
    const ascolti = [];
    const segui = (fn) => { ascolti.push(fn); };
    let staccato = null;
    let aggiorna = () => {};
    const controllo = errore.dubbio ? controlloNelMenu({
      manda: (anticipata) => {
        const g = SpellCheck.giudicaOra(editableEl, errore, { anticipata });
        if (anticipata && g && g.stato !== 'aspetta') contaAnticipoParola(g.stato === 'in_volo' ? 'in_volo' : 'assente');
        return g ? g.esito : Promise.resolve('fallito');
      },
      mostra: (stato) => { if (!giudicato) { nota = stato; aggiorna(); } },
    }) : null;
    const avvia = () => {
      if (staccato || !ascolti.length) return;
      staccato = SpellCheck.seguiSegno(editableEl, errore, (nuovo) => { if (nuovo && !nuovo.dubbio) for (const fn of ascolti) fn(nuovo); });
      controllo?.apri();
    };
    if (!errore.dubbio && (errore.fonte === 'rapido' || errore.giudicatoDa === 'rapido')) {
      contaUsoDelCorrettore(ACTIONS.SPELLCHECK_SEMANTIC);
      contaAnticipoParola('pronto');
    }
    const items = [
      {
        type: 'correction', ...riga(errore),
        onMount: (_root, update) => {
          let stacca = null;
          if (errore.dubbio) {
            aggiorna = () => update(riga(errore));
            segui((nuovo) => { giudicato = nuovo; nota = ''; update(riga(nuovo)); });
            if (!mandate.length && !lingua && unaParola(errore.segment)) {
              stacca = SpellCheck.onNativeSuggestions(errore.segment, (sugg) => {
                if (giudicato || !sugg || !sugg.length) return;
                native = sugg;
                update(riga(errore));
              });
            }
          }
          avvia();
          return () => { if (staccato) staccato(); if (stacca) stacca(); };
        },
      },
      ...(controllo ? [controllo.voce] : []),
      { type: 'item', label: I18n.t('spell_ocra_ignora'), onClick: () => SpellCheck.ignora(editableEl, errore) },
    ];
    // Un errore fisso resta un errore anche nel dizionario (#1447): la voce non farebbe niente.
    if (unaParola(errore.segment) && errore.fonte !== 'fisso') {
      items.push({
        type: 'item', label: I18n.t('spell_add_dict'), icona: 'dizionario',
        onClick: () => { SpellCheck.aggiungiAlDizionario(editableEl, errore); Popup.showToast(I18n.t('toast_added_to_dict')); },
      });
    }
    items.push({ type: 'separator' });
    return items;
  }

  // Su un segnaposto (#1448): il valore in cima, un clic; il perché con la fonte e la data; «Apri la fonte» o «Cerca di
  // nuovo» quando servono; «Ignora». Il menu aperto segue il segno in ogni stato (#3008): le x della regola riprese dalla
  // rilettura, la ricerca che parte, trova o fallisce. `vivo.suggerimento` è il segno com'è adesso.
  function vociSegnaposto(editableEl, sp, vivo = {}) {
    if (!sp.dubbio) contaUsoDelCorrettore(ACTIONS.SPELLCHECK_CONTEXT);
    vivo.suggerimento = sp;
    const riga = (s) => {
      if (s.cercando) return { hidden: false, perche: perche(s), label: I18n.t('spell_segnaposto_cerco'), loading: true, onClick: null };
      const v = s.correzioni && s.correzioni[0];
      return { hidden: false, perche: perche(s), label: v || '', loading: false, onClick: v ? () => SpellCheck.riempi(editableEl, s) : null };
    };
    const chiaveRiga = (s) => JSON.stringify([s.start, s.end, !!s.cercando, (s.correzioni || [])[0] || '', perche(s)]);
    // Azioni della griglia che dipendono dalla ricerca: sempre passate, senza etichetta la griglia non le disegna.
    const fonte = { type: 'item', dinamica: true, label: '', onClick: null };
    const cercaAncora = { type: 'item', dinamica: true, verbo: 'reload', label: '', onClick: null };
    const azioni = (s) => {
      const url = (s.fonteDato && s.fonteDato.url) || '';
      fonte.label = url ? I18n.t('spell_segnaposto_apri_fonte') : '';
      fonte.onClick = url ? () => Actions.apriInSchedaNuova(url) : null;
      cercaAncora.label = s.ricercaFallita ? I18n.t(s.vocePerCercare || 'spell_segnaposto_riprova') : '';
      cercaAncora.onClick = s.ricercaFallita ? () => SpellCheck.cercaDiNuovo(editableEl, s) : null;
      return JSON.stringify([url, cercaAncora.label]);
    };
    let chiaveAzioni = azioni(sp);
    return [
      {
        type: 'correction', ...riga(sp), senzaFreccia: true,
        onMount: (_root, update) => {
          let mostrata = chiaveRiga(sp);
          return SpellCheck.seguiSegno(editableEl, sp, (nuovo) => {
            if (!nuovo || nuovo.tipo !== 'segnaposto') return;
            vivo.suggerimento = nuovo;
            const k = chiaveRiga(nuovo);
            if (k !== mostrata) { mostrata = k; update(riga(nuovo)); }
            const ka = azioni(nuovo);
            if (ka !== chiaveAzioni) { chiaveAzioni = ka; aggiornaFila(); }
          }, { subito: true });
        },
      },
      fonte,
      cercaAncora,
      { type: 'item', label: I18n.t('spell_ocra_ignora'), onClick: () => SpellCheck.ignora(editableEl, vivo.suggerimento || sp) },
      { type: 'separator' },
    ];
  }

  // Su un suggerimento: il perché con la frase della pagina, la correzione se c'è, «Ignora», e «Valuta» per il parere
  // sul testo intero (#1449). Mai applicato da solo.
  function vociSuggerimento(editableEl, sugg, valutaQui = null, vivo = {}) {
    if (sugg.tipo === 'segnaposto') return vociSegnaposto(editableEl, sugg, vivo);
    if (!sugg.dubbio && (sugg.fonte === 'ragionato' || sugg.giudicatoDa === 'ragionato')) contaUsoDelCorrettore(ACTIONS.SPELLCHECK_CONTEXT);
    const correzioni = sugg.correzioni || [];
    const righe = correzioni.length ? [] : [{ type: 'correction', label: '', perche: perche(sugg), senzaFreccia: true }];
    correzioni.forEach((c, i) => {
      righe.push({
        type: 'correction',
        label: c === '' ? I18n.t('spell_togli', sugg.segment.trim()) : c,
        ...(i === 0 ? { perche: perche(sugg) } : {}),
        loading: false,
        onClick: () => SpellCheck.correggi(editableEl, sugg, c),
        senzaFreccia: true,
      });
    });
    righe.push({ type: 'item', label: I18n.t('spell_ocra_ignora'), onClick: () => SpellCheck.ignora(editableEl, sugg) });
    if (valutaQui) righe.push(buildValutaItem(valutaQui));
    righe.push({ type: 'separator' });
    return righe;
  }

  // «Correggi tutti gli errori» sul campo: solo gli errori confermati, mai i suggerimenti né i candidati in dubbio.
  // `minimo`: sul menu di un errore la voce serve solo se ce n'è almeno un altro.
  function voceCorreggiTutti(editableEl, minimo = 1) {
    const n = SpellCheck.erroriDaCorreggere(editableEl).length;
    if (n < minimo) return null;
    return { type: 'item', label: I18n.t('spell_correggi_tutti', n), onClick: () => SpellCheck.correggiTutti(editableEl) };
  }

  // Dove il livello di privacy chiede prima (#1589) il correttore non manda niente da solo: «Controlla» lo fa partire.
  function voceControlla(editableEl) {
    if (!SpellCheck?.chiedePrima?.(editableEl)) return null;
    return { type: 'item', label: I18n.t('spell_controlla'), onClick: () => SpellCheck.controllaOra(editableEl) };
  }

  // Una correzione preparata mentre si scriveva, mostrata adesso: è qui che la persona usa il correttore (#969).
  function contaUsoDelCorrettore(action) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CONTATORI_USO, action, attesaMs: 0 })).catch(() => {}); } catch (_) {}
  }
  // Com'era il giudizio del modello sulla parola quando la persona ha aperto il menu (#1465).
  function contaAnticipoParola(stato) {
    Popup.conta?.({ misura: 'riquadro', cosa: 'anticipo_al_gesto', funzione: 'correttore_parola', stato });
  }

  // La parola che il correttore ha corretto da sé (#1447): «Annulla correzione» la riporta com'era scritta, e conta
  // come un rifiuto da cui Filo impara.
  function voceAnnullaCorrezione(editableEl, mouseEvent) {
    const v = SpellCheck?.automaticaSotto?.(editableEl, mouseEvent.clientX, mouseEvent.clientY);
    if (!v) return null;
    return { type: 'item', label: I18n.t('spell_annulla_correzione'), onClick: () => SpellCheck.annullaAutomatica(editableEl, v) };
  }

  async function openSpellMarksMenu(editableEl, { errore, suggerimento }, mouseEvent, sito = null) {
    // Su un suggerimento «Valuta» sta col suggerimento, e una volta sola nel menu.
    const valutaQui = suggerimento ? campoDaValutare(editableEl) : null;
    const sopra = [];
    const vivo = { errore, suggerimento };
    if (errore) sopra.push(...vociErrore(editableEl, errore));
    if (suggerimento) sopra.push(...vociSuggerimento(editableEl, suggerimento, valutaQui, vivo));
    const { testo, azioni } = separaLeAzioni(sopra);
    // «Correggi tutto» serve solo se c'è un altro errore oltre a questo, contato sul segno com'è quando la griglia si disegna.
    const correggibile = (s) => s && !s.dubbio && (s.segno === 'errore' || (s.tipo === 'segnaposto' && !s.cercando && s.correzioni?.length));
    const minimoCorreggi = () => 1 + [vivo.errore, vivo.suggerimento].filter(correggibile).length;
    const items = await buildBaseItemsAt(editableEl, mouseEvent, {
      senzaValuta: !!valutaQui, sito, minimoCorreggi, scritte: azioni, senzaControlla: !!(errore && errore.dubbio),
    });
    // La griglia in cima, poi le proposte e le spiegazioni del segno.
    const griglia = items.findIndex((it) => it && it.type === 'row');
    items.splice(griglia + 1, 0, ...testo);
    Menu.open({ x: mouseEvent.clientX, y: mouseEvent.clientY, items, keepOnScroll: true });
  }

  // Una parola di una casella di una riga, che Filo non segna: le proposte del dizionario subito, e il controllo rapido
  // chiesto adesso, che quando dice che è un errore mette la sua correzione in cima. Se non è un errore la riga resta
  // nascosta, o la proposta del dizionario se il dizionario non la conosce. Dove il controllo aspetta un clic lo chiede
  // «Controlla», e la riga dice sempre com'è finito.
  async function openSpellWordMenu(editableEl, wordCtx, mouseEvent, sito = null) {
    const controllo = controlloNelMenu({ manda: (anticipata) => chiediIlGiudizio(anticipata), mostra: (stato) => mostraNota(stato) });
    const items = await buildBaseItemsAt(editableEl, mouseEvent, { sito, scritte: [controllo.voce], senzaControlla: true });
    // Con la lingua del campo riconosciuta, le proposte del dizionario di Filo in quella lingua (#2756).
    const lingua = SpellCheck.linguaNelCampo ? SpellCheck.linguaNelCampo(editableEl, wordCtx.start) : '';
    let native = (!lingua && SpellCheck.getNativeSuggestions?.(wordCtx.word)) || [];
    if (!native.length && SpellCheck.sbagliataPerIlBrowser(wordCtx.word)) native = SpellCheck.proposteDelBrowser(wordCtx.word, lingua);
    let updateCorrection = null;
    // La proposta del menu, per i contatori (#1461): chi l'ha fatta, e cosa ne ha fatto la persona.
    const chiave = `${wordCtx.word}|${wordCtx.start}`;
    const esito = (e) => SpellCheck.esitoProposta?.(editableEl, 'ortografia', chiave, e);
    const applyAt = (corr) => {
      esito('accettata');
      return SpellCheck.applyFix(editableEl, { start: wordCtx.start, end: wordCtx.end }, corr, { expectedSegment: wordCtx.word });
    };
    let nota = '';
    // Il perché del modello, dopo un clic su «Controlla»: la correzione può essere quella che il dizionario proponeva già.
    let motivo = null;
    const riga = (corr, alts) => ({
      hidden: !corr && !nota, label: corr || '', loading: false,
      ...(nota ? { perche: notaDelControllo(nota, wordCtx.word) } : motivo ? { perche: motivo } : {}),
      onClick: corr ? () => applyAt(corr) : null,
      subItems: buildRedSubItems(editableEl, wordCtx, corr || '', alts || [], true, esito),
    });
    const mostraNota = (stato) => {
      nota = stato === 'corretta' ? '' : stato;
      if (nota) updateCorrection?.(riga(mostrata, altre));
    };
    let mostrata = native[0] || '';
    let altre = native.slice(1);
    items.unshift(
      { type: 'correction', ...riga(mostrata, native.slice(1)), onMount: (_root, update) => { updateCorrection = update; } },
      { type: 'separator', hidden: !mostrata },
    );
    // Chiuso senza una scelta: la proposta è ignorata. Dopo, perché il clic che lo chiude arriva prima di chiuderlo.
    Menu.open({
      x: mouseEvent.clientX, y: mouseEvent.clientY, items, keepOnScroll: true,
      alChiudere: () => setTimeout(() => esito('ignorata'), 1500),
    });
    if (mostrata) SpellCheck.propostaMostrata?.(editableEl, 'ortografia', chiave, 'nativo');
    // Qui il modello non aveva preparato niente: il controllo parte adesso.
    if (SpellCheck.modelloErrori?.() && !SpellCheck.aspettaIlClic?.()) contaAnticipoParola('assente');

    const mostra = (corr, alts, modello = 'nativo') => {
      if (!updateCorrection || !corr || corr === wordCtx.word) return;
      mostrata = corr;
      altre = alts || [];
      updateCorrection(riga(corr, altre));
      SpellCheck.propostaMostrata?.(editableEl, 'ortografia', chiave, modello);
    };
    if (!mostrata && !lingua) {
      SpellCheck.onNativeSuggestions?.(wordCtx.word, (sugg) => { if (!mostrata && sugg?.length) mostra(sugg[0], sugg.slice(1)); });
    }
    async function chiediIlGiudizio(anticipata) {
      const giudizio = await SpellCheck.controlloSuRichiesta(editableEl, wordCtx, { anticipata });
      if (!giudizio) return 'fallito';
      if (giudizio.aspetta) return 'aspetta';
      if (!giudizio.errore) return 'fatto';
      if (!giudizio.correzione || giudizio.correzione === wordCtx.word) return 'senza_proposta';
      nota = '';
      if (!anticipata) motivo = perche({ segno: 'errore', fonte: 'rapido', motivo: giudizio.motivo });
      mostra(giudizio.correzione, native.filter((p) => p !== giudizio.correzione), giudizio.modello);
      return 'corretta';
    }
    controllo.apri();
  }

  // #843 — spegne Filo sul sito della scheda (anche dal menu di un riquadro: «questo sito» è quello che si sta visitando).
  // Solo dove c'è un sito con un nome: una pagina di Filo, un IP o «localhost» non entrano nell'elenco.
  function buildSpegniFiloItem() {
    if (PAGINA_DI_FILO || !self.SN_NOMI_SITO) return null;
    let host = '';
    try {
      const u = new URL(pageUrl || location.href);
      if (u.protocol === 'http:' || u.protocol === 'https:') host = u.hostname;
    } catch (_) { host = ''; }
    if (!self.SN_NOMI_SITO.daScritto(host)) return null;
    return {
      type: 'item',
      azione: 'filo-off-on-site',
      label: I18n.t('menu_spegni_filo'),
      onClick: () => {
        try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.FILO_SPENTO_IMPOSTA, spento: true, avvisa: true })).catch(() => {}); } catch (_) {}
      },
    };
  }

  // #405 — i pannelli a tutta superficie (feedback, red-team, sidebar Aiuto)
  // appartengono alla pagina: aperti dentro un riquadro incorporato starebbero
  // dentro un rettangolo di poche centinaia di pixel, tagliati. Dal riquadro
  // chiediamo alla pagina di aprirli; nella pagina si aprono e basta.
  function openSurface(surface, localOpen) {
    if (!IS_SUBFRAME) {
      try { localOpen(); } catch (e) { console.error('[SN] apertura pannello', e); }
      return;
    }
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.RUN_IN_TOP_FRAME, surface })).catch(() => {});
    } catch (_) {}
  }

  // Il menu a icone (#2555): in cima la griglia delle azioni (dell'elemento, poi quelle comuni, le rare dietro il «+»),
  // sotto come testo solo quello che è un dato o una spiegazione. Le azioni le dà l'elenco unico
  // (src/shared/disposizioneIcone.js), chi le esegue sta qui; le voci scritte delle pagine di Filo entrano nella
  // griglia per il loro verbo. Le icone delle azioni sulla pagina intera stanno nella barra laterale (#1246).
  function buildMenuItems({
    selInfo, linkEl, imgEl, mediaEl, mediaUnder, imgUnder, linkUnder, layers, editable, clipboardHistory, target = null,
    senzaValuta = false, sito = null, mouse = null, minimoCorreggi = 1, scritte = [], senzaControlla = false,
  }) {
    // Il contesto lo decide lo stesso ramo che sceglie le spiegazioni, qui sotto.
    const contesto = {};
    const items = buildContextualItems({
      selInfo, linkEl, imgEl, mediaEl, mediaUnder, imgUnder, linkUnder, layers, editable, clipboardHistory, target, senzaValuta,
      contesto,
    });
    Object.assign(contesto, { mouse, minimoCorreggi, senzaControlla });
    // Solo a chi ha un codice Red Team (#991), e in pausa (#896) solo se lo vede. Si richiede a ogni apertura: vale dalla successiva.
    refreshVoceAttacco();
    // Una voce della pagina che ripete il verbo di un'icona sulla stessa cosa (`dato`) resta scritta, sotto la griglia.
    const proprie = vociDellaPagina(target);
    const fila = filaContestuale(contesto, { selInfo, target, clipboardHistory, sito, scritte: [...scritte, ...proprie.filter((v) => !v.dato)] });
    items.unshift(...(fila ? [fila] : []), ...proprie.filter((v) => v.dato).map((v) => ({ ...v, type: 'item' })));
    return items;
  }

  // #576.2 — il riquadro `box` della pagina, ricordato per il sito.
  function nascondiRiquadro(box) {
    const R = self.SN_RIQUADRO_DA_NASCONDERE;
    const selettore = box && R ? R.selettore(box) : '';
    if (!selettore) return;
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.RIQUADRO_NASCONDI, selettore, nota: R.nota(box) })).catch(() => {}); } catch (_) {}
  }

  // #1813.1 — dentro un riquadro incorporato di una pagina del web (non lo strato di Filo, non una pagina di Filo):
  // «Nascondi questo riquadro» toglie il riquadro intero dalla pagina che lo contiene.
  function inRiquadroDelWeb() {
    if (!IS_SUBFRAME || PAGINA_DI_FILO || self.SN_FILO_UI?.nelloStrato === true) return false;
    try {
      const a = location.ancestorOrigins;
      return !!a && a.length > 0 && /^https?:/i.test(a[a.length - 1]);
    } catch (_) { return false; }
  }

  // #1813.1 — i riquadri che si riconoscono dal testo li nasconde la pagina: le regole le chiede a ogni pagina nuova.
  // Parte prima che il preload carichi riquadroDaNascondere.js: il modulo si cerca alla risposta.
  function chiediRiquadriPerTesto() {
    if (IS_SUBFRAME || PAGINA_DI_FILO || !MSG.RIQUADRI_PER_TESTO) return;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.RIQUADRI_PER_TESTO }))
        .then((r) => { if (r && Array.isArray(r.regole) && r.regole.length) self.SN_RIQUADRO_DA_NASCONDERE?.nascondiPerTesto(r.regole); }, () => {});
    } catch (_) {}
  }

  // Le azioni comuni a ogni elemento, quando possono servire (#2555): Aiuto, la lettura in corso, l'originale di una
  // traduzione a metà, la dimensione della pagina, il menu del sito, i cookie di un riquadro, Feedback, Spegni Filo,
  // Red-team.
  function azioniComuni(sito, target = null) {
    const a = {};
    // #576.2 — un annuncio che le liste non conoscono si toglie da qui, e resta tolto su questo sito.
    // Nel lettore video il documento è il video: di riquadri di un sito non ce ne sono.
    const box = !PAGINA_DI_FILO && !IS_SUBFRAME && !self.SN_LETTORE_VIDEO_PAGINA && self.SN_RIQUADRO_DA_NASCONDERE ?self.SN_RIQUADRO_DA_NASCONDERE.scegli(target) : null;
    if (box) a.hideBox = { label: 'Nascondi questo riquadro', onClick: () => nascondiRiquadro(box) };
    else if (inRiquadroDelWeb()) {
      a.hideBox = {
        label: 'Nascondi questo riquadro',
        onClick: () => { try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.RIQUADRO_NASCONDI, incorporato: true })).catch(() => {}); } catch (_) {} },
      };
    }
    // #1276.1 — la pubblicità consentita o bloccata per questo sito soltanto.
    if (eccezioniDelSito && eccezioniDelSito.web) {
      const passa = !!eccezioniDelSito.pubblicita;
      a.ads = {
        label: passa ? 'Blocca la pubblicità qui' : 'Consenti la pubblicità qui',
        acceso: passa,
        onClick: () => { try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.ECCEZIONE_SITO, chi: 'pubblicita', dentro: !passa })).catch(() => {}); } catch (_) {} },
      };
    }
    if (aiutoAcceso()) {
      a.help = {
        // La scorciatoia di sempre, a menu chiuso, accanto al nome: il menu la insegna.
        label: I18n.t('menu_help'), tasti: Tasti.etichettaFilo(Tasti.scorciatoiaFilo('open-help-sidebar')),
        onClick: () => { Popup.conta({ misura: 'strada', id: 'help', via: 'tasto_destro_altro' }); openSurface('help', () => chiediAiuto()); },
      };
    }
    // «Ferma lettura» c'è in QUALSIASI menu mentre si legge: se a leggere è un'altra scheda, lo stop passa dal main.
    if (TTS.isAnyReading()) { const v = TTS.buildStopReadingItem(); a.stopReading = { label: v.label, onClick: v.onClick }; }
    // «Mostra originale» solo quando alla traduzione manca ancora qualcosa: lì l'icona della barra serve a CONTINUARE,
    // quindi il ritorno all'originale deve restare raggiungibile (#407, #408).
    const iconIsRestore = TranslatePage && typeof TranslatePage.showsRestore === 'function' && TranslatePage.showsRestore();
    if (TranslatePage && typeof TranslatePage.canContinue === 'function' && TranslatePage.canContinue() && !iconIsRestore) {
      const v = TranslatePage.buildRestoreOriginalItem();
      a.showOriginal = { label: v.label, onClick: v.onClick };
    }
    const zoom = azioneZoom();
    if (zoom) a.zoom = zoom;
    if (sito) {
      a.siteMenu = {
        label: I18n.t('menu_del_sito').replace('%s', () => sito.nome), fraseOggetto: sito.nome, iconaImg: iconaDelSito || '',
        azione: 'site-own-menu',
        onClick: () => apriMenuDelSito(sito),
        varianti: [sito.prima
          ? { label: I18n.t('menu_del_sito_torna_filo'), onClick: () => impostaMenuDelSito(false) }
          : { label: I18n.t('menu_del_sito_sempre'), onClick: () => impostaMenuDelSito(true) }],
      };
    }
    // #981 — gli strumenti per sviluppatori sull'elemento, solo sui siti e se accesi in Preferenze (decide anche il main).
    if (!PAGINA_DI_FILO && /^https?:$/.test(location.protocol) && settings && settings.strumentiSviluppo && settings.strumentiSviluppo.enabled === true) {
      a.inspect = {
        label: 'Ispeziona',
        onClick: () => { try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.STRUMENTI_ISPEZIONA })).catch(() => {}); } catch (_) {} },
      };
    }
    // #760 — il tasto destro dentro un riquadro di un altro sito riattiva o toglie i cookie del suo servizio.
    const riquadro = (self.SN_RIQUADRO_COOKIE && self.SN_RIQUADRO_COOKIE.voci()) || [];
    if (riquadro[0]) a.cookie = { label: riquadro[0].label, onClick: riquadro[0].onClick };
    a.feedback = { label: 'Invia feedback', onClick: () => openSurface('feedback', () => self.SN_FEEDBACK_UI?.open()) };
    const spegni = buildSpegniFiloItem();
    if (spegni) a.filoOff = { label: spegni.label, onClick: spegni.onClick, azione: spegni.azione };
    if (voceAttacco) a.redteam = { label: 'Invia attacco (Red-team)', onClick: () => openSurface('redteam', () => self.SN_REDTEAM_ATTACK_UI?.open()) };
    return a;
  }

  // L'icona del sito per «Menu di <sito>»: quella della fila delle schede, chiesta al main prima di aprire il menu.
  let iconaDelSito = '';
  function chiediIconaDelSito(sito) {
    iconaDelSito = '';
    if (!sito || IS_SUBFRAME) return Promise.resolve();
    return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.ICONA_DEL_SITO }))
      .then((r) => { iconaDelSito = r && r.ok && typeof r.icona === 'string' ? r.icona : ''; }, () => {});
  }

  // Il Copia del tasto destro non passa dall'evento «copy»: a una pagina di Filo lo dice «filo-copia», sull'elemento
  // cliccato (la chat conta da quale bolla si copia, #1463). Mai sui siti.
  function copiatoNellaPagina(target) {
    if (!PAGINA_DI_FILO) return;
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    try { if (el) el.dispatchEvent(new CustomEvent('filo-copia', { bubbles: true })); } catch (_) {}
  }

  // Le voci che una pagina di Filo dà ai suoi elementi (il segno di un cambio sulla bolla, #867): ogni
  // fornitore in SN_VOCI_PAGINA riceve l'elemento cliccato. Mai sui siti: lì quel nome è della pagina.
  function vociDellaPagina(target) {
    // Il lettore video è di Filo anche se la scheda sta all'indirizzo del video.
    if (!PAGINA_DI_FILO) return (target && self.SN_LETTORE_VIDEO_PAGINA?.voci(target)) || [];
    if (!target) return [];
    const fornitori = Array.isArray(self.SN_VOCI_PAGINA) ? self.SN_VOCI_PAGINA : [];
    const out = [];
    for (const f of fornitori) {
      try {
        const voci = typeof f === 'function' ? f(target) : null;
        if (Array.isArray(voci)) out.push(...voci.filter((v) => v && v.label && typeof v.onClick === 'function'));
      } catch (_) {}
    }
    // Il menu a icone contorna l'elemento su cui la voce agisce (#2555): quello che la voce nomina, o il cliccato.
    return out.map((v) => {
      if (v.bersaglio) return v;
      const el = v.elemento && v.elemento.getBoundingClientRect ? v.elemento : null;
      const r = el ? el.getBoundingClientRect() : null;
      return r && r.width > 0 ? { ...v, elemento: undefined, bersaglio: [{ x: r.left, y: r.top, w: r.width, h: r.height }] } : { ...v, elemento: undefined };
    });
  }

  // Parte nascosta: per difetto la voce manca a chi la vedrebbe fino alla risposta, per eccesso porta tutti in un vicolo cieco.
  // La prima domanda aspetta la lettura del main, così la voce c'è già al primo tasto destro; un cambio lo spinge il
  // main (REDTEAM_VERIFICATO_CHANGED).
  let voceAttacco = false;
  function refreshVoceAttacco(attendi = false) {
    try {
      return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.REDTEAM_VISIBILITY, attendi }))
        .then((r) => { voceAttacco = !!(r && r.ok && r.visible && r.verificato); return voceAttacco; })
        .catch(() => voceAttacco);
    } catch (_) { return Promise.resolve(voceAttacco); }
  }
  refreshVoceAttacco(true);

  // Scelta da un riquadro incorporato: decide la risposta di adesso, non la copia di questa pagina.
  function apriAttaccoSeConsentito() {
    refreshVoceAttacco(true).then((si) => { if (si) self.SN_REDTEAM_ATTACK_UI?.open(); });
  }

  // Livello di zoom della pagina, o null se è alla dimensione reale. Il numero
  // lo tiene il preload, che gira nello stesso mondo isolato di questo file:
  // passare dal documento lo metterebbe a portata del sito, che lo userebbe per
  // rimettersi lo zoom come vuole lui (#686, primo giro di verifica).
  function zoomPagina() {
    return (typeof self !== 'undefined' && self.SN_ZOOM_PAGINA) || null;
  }

  function zoomCorrente() {
    const Z = zoomPagina();
    if (!Z) return null;
    try {
      const p = Z.percentuale();
      return Number.isFinite(p) && p !== 100 ? p : null;
    } catch (_) { return null; }
  }

  // La dimensione della pagina, solo quando NON è quella reale (#686): una pagina rimasta zoomata da un'altra visita
  // spiega da sé perché è così. Il valore è l'icona (#2555): il clic apre i valori, con «Dimensione reale» (lo stesso
  // nome della voce nella barra dei menu), la rotella lo cambia.
  // Valori e rotella vengono dagli scatti di Ctrl +/− (src/shared/zoomPagina.js), non da un elenco a parte.
  function azioneZoom() {
    const p = zoomCorrente();
    const Z = zoomPagina();
    if (p == null || !Z) return null;
    const metti = (v) => {
      try {
        if (v === 100) { Popup.conta({ misura: 'strada', id: 'zoom_reset', via: 'tasto_destro_altro' }); Z.azzera(); }
        else if (typeof Z.imposta === 'function') Z.imposta(v);
      } catch (_) {}
    };
    let scatti = [];
    try { scatti = typeof Z.scatti === 'function' && typeof Z.imposta === 'function' ? Z.scatti() : []; } catch (_) {}
    const valori = [...new Set([...(Array.isArray(scatti) ? scatti : []), 100, p])].sort((a, b) => a - b);
    return {
      label: `Dimensione reale (ora ${p}%)`,
      valore: {
        testo: `${p}%`,
        valori: valori.map((v) => ({
          label: v === 100 ? `Dimensione reale (${Tasti.etichetta('Ctrl+0')})` : `${v}%`, scelto: v === p,
          onClick: () => { if (v !== p) metti(v); },
        })),
        passo: typeof Z.passo === 'function' ? (verso) => {
          try { Z.passo(verso); } catch (_) {}
          setTimeout(aggiornaFila, 60);
        } : null,
      },
      onClick: () => metti(100),
    };
  }

  // «Valuta» (#1449): il campo di testo sotto il tasto destro, se c'è qualcosa da valutare. Mai una password né un pezzo
  // di Filo. L'Aiuto vive nella pagina: un riquadro dello stesso sito (gli editor dei CMS) le passa il campo, che lei
  // legge e corregge da sé; in quello di un altro sito la pagina non arriva, e la voce non c'è.
  function campoDaValutare(target) {
    if (!target || !aiutoAcceso() || !SpellCheck?.testoDelCampo) return null;
    if (IS_SUBFRAME ? !paginaArrivaQui() : !Sidebar?.valuta) return null;
    if (self.SN_FILO_UI?.inside?.(target)) return null;
    let campo = target.closest?.('input, textarea') || null;
    if (campo) {
      if (!isEditable(campo) || Extract.campoSegreto?.(campo)) return null;
      const tipo = String(campo.getAttribute('type') || '').toLowerCase();
      if (campo.tagName === 'INPUT' && !['', 'text', 'search'].includes(tipo)) return null;
    } else campo = globalThis.SN_CAMPO_TESTO.radiceModificabile(target);
    if (campo) campo = self.SN_CAMPO_VALUTATO.da(campo);
    // Il testo vero si legge al clic: qui basta sapere che non è vuoto, senza misurare ogni riga del campo.
    return campo && String(campo.value ?? campo.textContent ?? '').trim() ? campo : null;
  }

  function valutaCampo(campo) {
    const Campo = self.SN_CAMPO_VALUTATO;
    Sidebar.valuta({ campo, testo: Campo.testo(campo), blocchi: Campo.aBlocchi(campo) });
  }

  function buildValutaItem(campo) {
    return {
      type: 'item',
      label: I18n.t('menu_valuta'),
      onClick: () => {
        if (!aiutoAcceso()) { Popup.showToast(I18n.t('help_disabled')); return; }
        if (!IS_SUBFRAME) { valutaCampo(campo); return; }
        // Il campo lo ritrova la pagina dal fuoco: il ponte fra i riquadri non porta elementi.
        try { campo.focus({ preventScroll: true }); } catch (_) {}
        openSurface('valuta', () => {});
      },
    };
  }

  // Ogni riquadro fra qui e la pagina è dello stesso sito: per uno di un altro sito `frameElement` è null.
  function paginaArrivaQui() {
    try {
      for (let w = window; w !== w.top; w = w.parent) if (!w.frameElement) return false;
      return true;
    } catch (_) { return false; }
  }

  // Nella pagina: il campo del riquadro dove «Valuta» ha lasciato il fuoco.
  function valutaDalRiquadro() {
    let el = document.activeElement;
    try {
      while (el && /^(IFRAME|FRAME)$/.test(el.tagName)) el = self.SN_RIQUADRI_IN_ARRIVO?.documento(el)?.activeElement || null;
    } catch (_) { el = null; }
    const campo = el && el.ownerDocument !== document ? campoDaValutare(el) : null;
    if (campo) valutaCampo(campo);
  }

  // Un'azione della griglia su un oggetto (#2555): lo stesso verbo su più oggetti è un'icona sola, e l'ordine degli
  // oggetti (quale fa il clic, quali stanno nel menu dell'icona) lo decide l'elenco unico.
  function suOggetto(azioni, verbo, oggetto, spec) {
    if (!spec || typeof spec.onClick !== 'function') return;
    if (!azioni[verbo] || !azioni[verbo].su) azioni[verbo] = { ...(azioni[verbo] || {}), su: {} };
    azioni[verbo].su[oggetto] = spec;
  }

  // Le azioni di un'immagine: salva, copia (l'immagine, il suo indirizzo), cerca, trascrivi, chiedi. Senza la
  // spiegazione: quella la compone il chiamante, una sola anche quando l'immagine è un collegamento.
  function azioniPerImmagine(imgEl, azioni) {
    const a = azioniDellImmagine(imgEl);
    suOggetto(azioni, 'save', 'immagine', { label: I18n.t('menu_save_image_as'), onClick: a.save, azione: 'copy-download-image' });
    suOggetto(azioni, 'copy', 'immagine', { label: I18n.t('menu_copy_image'), onClick: a.copy, azione: 'copy-download-image' });
    suOggetto(azioni, 'edit', 'immagine', { label: I18n.t('menu_edit_image'), onClick: a.edit, azione: 'foto-ritocco' });
    suOggetto(azioni, 'share', 'indirizzoImmagine', { label: I18n.t('menu_share_image_link'), onClick: a.shareLink, azione: 'share-copy-link' });
    suOggetto(azioni, 'search', 'immagine', { label: I18n.t('menu_search_image'), onClick: a.search, azione: 'search-image', schedaNuova: true });
    suOggetto(azioni, 'transcribe', 'immagine', { label: I18n.t('menu_transcribe'), onClick: a.transcribe, azione: 'ocr' });
    if (aiutoAcceso()) suOggetto(azioni, 'help', 'immagine', { label: I18n.t('fila_ask_image'), onClick: a.ask });
  }

  // Le azioni di un collegamento: l'invito per primo dove c'è (#664), apri, salva il file (solo se punta a un file),
  // copia, per dopo, condividi.
  function azioniPerLink(linkEl, azioni) {
    const a = azioniDelLink(linkEl);
    if (self.SN_WALLET && self.SN_WALLET.inviteCodeFromLink(a.indirizzo)) {
      suOggetto(azioni, 'redeemInvite', 'link', {
        label: I18n.t('menu_redeem_invite'),
        onClick: () => { chrome.runtime.sendMessage({ type: MSG.WALLET_INVITE_OPEN, link: a.indirizzo }).catch(() => {}); },
      });
    }
    suOggetto(azioni, 'openTab', 'link', { label: I18n.t('menu_open_in_new_tab'), onClick: a.openTab, schedaNuova: true });
    if (Actions.isDownloadableLink(linkEl)) suOggetto(azioni, 'save', 'file', { label: I18n.t('menu_save_file'), onClick: a.download, azione: 'download-progress' });
    suOggetto(azioni, 'saveForLater', 'link', { label: I18n.t('menu_save_link_for_later'), onClick: a.saveForLater, azione: 'save-link' });
    suOggetto(azioni, 'share', 'link', { label: I18n.t('menu_share_link'), onClick: a.share, azione: 'share-copy-link' });
  }

  // Su Mac Condividi apre il riquadro del sistema: chi vuole solo l'indirizzo lo trova fra le varianti dell'icona. Altrove
  // Condividi copia già.
  function copieSuMac(contesto, azioni) {
    const su = azioni.share && azioni.share.su;
    if (!su || !Tasti.suMac()) return;
    const { link, img, media } = contesto;
    if (su.link) {
      su.link.copia = {
        label: I18n.t(su.indirizzoImmagine ? 'menu_copy_link_of_link' : 'menu_copy_link'),
        onClick: () => Actions.copyUrlToClipboard(Actions.indirizzoDelLink(link), Actions.nomeDelLink(link)),
      };
    }
    // Un'immagine scritta nella pagina la copia già la voce di Condividi.
    const src = su.indirizzoImmagine ? String(Actions.indirizzoDellImmagine(img) || '') : '';
    if (src && !/^data:/i.test(src)) {
      su.indirizzoImmagine.copia = { label: I18n.t('menu_copy_image_link'), onClick: () => Actions.copiaIndirizzoImmagine(src, { imgEl: img }) };
    }
    const delMedia = su.media ? Actions.indirizzoDelMedia(media, link || null) : null;
    if (delMedia) su.media.copia = { label: I18n.t('menu_copy_link'), onClick: () => Actions.copiaIndirizzoMedia(media, link || null) };
  }

  // Le azioni di un'immagine e di un collegamento, una volta sola: le voci del menu e le icone della fila (#1434) fanno
  // la stessa cosa. Un'immagine senza un indirizzo del web (creata da Filo, #2272) non ha indirizzo da copiare o cercare.
  function azioniDellImmagine(imgEl) {
    const fuori = Actions.indirizzoDellImmagine(imgEl);
    const intera = (fa) => () => fotoFinita(imgEl, fa);
    return {
      copy: intera(() => Actions.copyImage(imgEl)),
      save: intera(() => Actions.downloadImage(imgEl)),
      ...(fuori ? { shareLink: () => Actions.copiaIndirizzoImmagine(fuori, { condividi: true, imgEl }), search: intera(() => Actions.searchImageOnWeb(imgEl)) } : {}),
      transcribe: intera(() => Actions.transcribeImage(imgEl)),
      ask: intera(() => chiediDellImmagine(imgEl)),
      edit: () => modificaFoto(imgEl),
    };
  }
  // Subito dopo una copertura la foto a schermo può essere ancora quella di prima (shared/fotoRitocco.js, segnaAttesa):
  // da qui escono i suoi byte, e si aspetta quella giusta. Se non arriva non esce niente.
  function fotoFinita(imgEl, fa) {
    const manca = () => location.protocol === 'filo:' && imgEl.hasAttribute('data-foto-attesa');
    if (!manca()) return fa();
    document.dispatchEvent(new CustomEvent('filo-foto-finisci'));
    return new Promise((ok) => {
      const fine = () => { clearTimeout(tempo); osserva.disconnect(); ok(manca() ? Popup.showToast(I18n.t('menu_image_unreadable')) : fa()); };
      const osserva = new MutationObserver(() => { if (!manca()) fine(); });
      const tempo = setTimeout(fine, 8000);
      osserva.observe(imgEl, { attributes: true, attributeFilter: ['data-foto-attesa'] });
      if (!manca()) fine();
    });
  }

  // «Modifica» su una foto (#2347): una pagina di Filo che ha già gli strumenti per lei (la home ingrandita, l'Editor) la
  // prende lì annullando l'evento; altrove la foto si apre nella pagina delle foto, coi suoi byte.
  async function modificaFoto(imgEl) {
    if (location.protocol === 'filo:' && !imgEl.dispatchEvent(new CustomEvent('filo-ritocca', { bubbles: true, cancelable: true }))) return;
    const src = imgEl.currentSrc || imgEl.src;
    let dataUrl = '';
    try { dataUrl = await Actions.scaricaImmagine(src, imgEl); } catch (_) {}
    if (!/^data:image\//i.test(dataUrl)) { Popup.showToast(I18n.t('menu_image_unreadable')); return; }
    let nome = imgEl.getAttribute('alt') || '';
    try { if (/^https?:|^filo:|^file:/i.test(src)) nome = nome || decodeURIComponent(new URL(src).pathname.split('/').pop() || ''); } catch (_) {}
    const r = await chrome.runtime.sendMessage({ type: MSG.FOTO_APRI, dataUrl, nome: nome.slice(0, 200) }).catch(() => null);
    if (!r || !r.ok) Popup.showToast((r && r.frase) || I18n.t('menu_edit_image_failed'));
  }
  function azioniDelLink(linkEl) {
    // Un collegamento scritto da un modello di Filo si apre e si scarica solo dal main, dopo la porta delle uscite (#810).
    const diFilo = !!(linkEl.classList && linkEl.classList.contains('filo-md-link') && Popup && Popup.apriCollegamento);
    const indirizzo = Actions.indirizzoDelLink(linkEl);
    return {
      diFilo,
      indirizzo,
      openTab: () => (diFilo ? Popup.apriCollegamento(linkEl) : Actions.apriInSchedaNuova(indirizzo)),
      download: () => (diFilo ? Popup.scaricaCollegamento(linkEl) : Actions.downloadLink(linkEl)),
      saveForLater: () => Actions.saveLink(linkEl),
      share: () => Actions.shareLink(linkEl),
    };
  }

  // «Chiedi a Filo» su un'immagine: l'Aiuto si apre con l'immagine allegata, e la domanda la scrive la persona.
  async function chiediDellImmagine(imgEl) {
    if (!aiutoAcceso()) { Popup.showToast(I18n.t('help_disabled')); return; }
    const src = imgEl.currentSrc || imgEl.src;
    let blob = null;
    try { blob = Actions.blobDaDataUrl(await Actions.scaricaImmagine(src, imgEl)); } catch (_) {}
    if (!blob || !/^image\//i.test(blob.type || '')) { Popup.showToast(I18n.t('menu_image_unreadable')); return; }
    // Un'immagine data: o blob: non ha un nome nell'indirizzo, solo i suoi dati: prende quello dal tipo.
    const nome = (() => {
      try {
        const u = new URL(src);
        return /^(https?|file):$/.test(u.protocol) ? decodeURIComponent(u.pathname.split('/').pop() || '') : '';
      } catch (_) { return ''; }
    })();
    const estensione = (String(blob.type).split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\+.*$/, '');
    try { await Sidebar.allega([new File([blob], nome || `immagine.${estensione}`, { type: blob.type })]); } catch (_) {}
  }

  // L'immagine su cui è disegnata la zona di una mappa: fra quelle che usano la mappa, quella sotto il cursore.
  function immagineDellaZona(area, view) {
    if (!area || area.tagName !== 'AREA') return null;
    const mappa = area.closest('map');
    const nome = String((mappa && (mappa.getAttribute('name') || mappa.id)) || '').toLowerCase();
    if (!nome) return null;
    let usano = [];
    try {
      usano = [...area.getRootNode().querySelectorAll('img[usemap]')]
        .filter((img) => String(img.getAttribute('usemap') || '').toLowerCase() === '#' + nome);
    } catch (_) {}
    return usano.find((img) => view?.stack?.includes(img)) || usano[0] || null;
  }

  // Costruisce gli item della zona contestuale in base a cosa è stato cliccato.
  // Matrice: testo / testo+editabile / video-audio / immagine (+ link) / link /
  // casella input / niente.
  // `contesto` (#1434): qui si scrive per quale elemento è il menu, per la fila in cima: lo decide lo stesso ramo che
  // sceglie le voci, così fila e voci parlano sempre della stessa cosa.
  function buildContextualItems({
    selInfo, linkEl, imgEl, mediaEl, mediaUnder, imgUnder, linkUnder, layers, editable, clipboardHistory, target = null,
    senzaValuta = false, contesto = {},
  }) {
    // Sotto la griglia restano solo le spiegazioni: le azioni le scrive filaContestuale per il contesto scelto qui.
    const items = [];
    const di = (nome, campi = {}) => Object.assign(contesto, { nome, editable, valutaQui, clipboardHistory, ...campi });
    const valutaQui = editable && !senzaValuta ? campoDaValutare(target) : null;
    const spiega = (it) => { items.push(it); };
    const diMedia = (media, link) => di(Actions.eUnFilmatino(media, link) ? 'filmatino' : 'media', { media, link });

    if (selInfo && editable) {
      di(contestoDelCampo(selInfo, target), { segreto: !!selInfo.segreto });
      if (!selInfo.segreto) spiega(Actions.buildInlineExplain(selInfo, { withDeepArrow: true }));
      return items;
    }

    if (selInfo) {
      di('testo', { segreto: !!selInfo.segreto });
      if (!selInfo.segreto) spiega(Actions.buildInlineExplain(selInfo, { withDeepArrow: true }));
      return items;
    }

    // Video/audio cliccato direttamente: un filmato dentro una scheda-link resta soprattutto un filmato, ed è ANCHE il
    // collegamento (#434), a volte steso sopra invece che antenato (#444). La spiegazione è quella del collegamento:
    // una sola, nessuna seconda chiamata AI.
    if (mediaEl) {
      const link = linkEl || linkUnder;
      diMedia(mediaEl, link);
      if (link) spiega(Actions.buildInlineExplainLink(link));
      return items;
    }

    if (imgEl) {
      // Un'immagine dentro un <a> è ANCHE un collegamento (#401), o la copertina STESA SOPRA il link (#444). Una sola
      // spiegazione, quella dell'immagine, l'elemento cliccato.
      const linkOfImg = linkEl || linkUnder;
      di('immagine', { img: imgEl, link: linkOfImg });
      spiega(Actions.buildInlineExplainImage(imgEl, linkOfImg));
      return items;
    }

    if (linkEl) {
      // La zona di una mappa d'immagine è il collegamento cliccato, disegnato su un'immagine (#725.6): le azioni dei
      // due, e la spiegazione parla del collegamento, col suo avviso.
      const immagineZona = immagineDellaZona(linkEl, layers);
      di('link', { link: linkEl });
      if (immagineZona) {
        di('immagine', { img: immagineZona, link: linkEl });
        spiega(Actions.buildInlineExplainLink(linkEl));
        return items;
      }
      // Copertina di un video dentro un link con il player che copre il filmato
      // col suo overlay: il clic destro arriva all'overlay, quindi il <video>
      // non è fra gli antenati e finisce in `mediaUnder`. Per chi guarda è lo
      // stesso identico filmato dentro lo stesso identico link: il menu deve
      // essere lo stesso del ramo qui sopra, overlay o non overlay. Solo se il
      // filmato è DAVVERO quello della scheda, però: dentro il collegamento
      // oppure a occuparne la superficie. Un video di sfondo che si ritrova per
      // caso un link sopra non deve intrufolarsi nel menu di quel link.
      const mediaInLink = belongsTo(mediaUnder, linkEl, layers) ? mediaUnder : null;
      if (mediaInLink) diMedia(mediaInLink, linkEl);
      // Stessa storia con la copertina ferma: le schede la coprono con un velo che regge il
      // titolo, e il clic arriva lì invece che sull'<img> (#444).
      const imgInLink = (!mediaInLink && belongsTo(imgUnder, linkEl, layers)) ? imgUnder : null;
      if (imgInLink) di('immagine', { img: imgInLink, link: linkEl });
      // La spiegazione parla dell'elemento primario: se abbiamo adottato la copertina il primario
      // è lei, o la stessa scheda cambiava argomento a seconda del pixel cliccato (#444).
      spiega(imgInLink ? Actions.buildInlineExplainImage(imgInLink, linkEl) : Actions.buildInlineExplainLink(linkEl));
      return items;
    }

    if (editable) {
      di('cursore');
      return items;
    }

    // Nessun altro contesto, ma sotto al punto cliccato c'è un filmato coperto dall'overlay del player: sono comunque
    // le sue azioni che l'utente cerca. Due cose prese entrambe da sotto devono stare insieme anche fra loro (#444).
    if (mediaUnder) {
      const linkDelMedia = belongsTo(mediaUnder, linkUnder, layers) ? linkUnder : null;
      diMedia(mediaUnder, linkDelMedia);
      if (linkDelMedia) spiega(Actions.buildInlineExplainLink(linkUnder));
      return items;
    }

    // Stessa scheda con l'anteprima ferma: senza questo ramo lo stesso pixel dava menu
    // completo mentre il filmatino suonava e menu vuoto un istante dopo (#444).
    if (imgUnder) {
      const linkOfCover = belongsTo(imgUnder, linkUnder, layers) ? linkUnder : null;
      di('immagine', { img: imgUnder, link: linkOfCover });
      spiega(Actions.buildInlineExplainImage(imgUnder, linkOfCover));
      return items;
    }

    // Un velo trasparente sopra una scheda-link basta a far sparire le voci del collegamento
    // (#444). Barre fisse, modali e manti li ha già scartati `linkUnder`.
    if (linkUnder) {
      di('link', { link: linkUnder });
      spiega(Actions.buildInlineExplainLink(linkUnder));
      return items;
    }

    // Niente sotto il mouse: la fila della pagina, vuota di partenza, dove la persona può portare un'icona della barra.
    di('pagina');
    return items;
  }

  // Taglia, Copia e Cerca sul testo selezionato, una volta sola: le voci e la fila (#1434) fanno la stessa cosa. Su un
  // campo coperto (una password) Taglia e Copia mancano, come nel menu del sistema; su uno segreto manca Cerca.
  function azioniDellaSelezione(selInfo, target) {
    const out = {};
    if (!selInfo) return out;
    if (!selInfo.coperto) {
      out.cut = () => Actions.cutSelection();
      out.copy = () => { Actions.copySelection(selInfo.selection); copiatoNellaPagina(target); };
    }
    if (!selInfo.segreto) out.search = () => Actions.searchTextOnWeb(selInfo.selection);
    return out;
  }

  // Il testo selezionato dove si scrive: con la formattazione la fila mette grassetto e corsivo, in una casella (una
  // barra di ricerca, un'area di testo, un campo «solo testo») taglia, copia e incolla.
  function contestoDelCampo(selInfo, target) {
    return campoRicco(target) && !selInfo.segreto ? 'scrivibile' : 'campo';
  }

  // Il campo dove si scrive con la formattazione (il foglio dell'Editor, un campo ricco di un sito): lì la fila mette
  // grassetto e corsivo. Un campo «solo testo» non ne ha, e resta una casella.
  function campoRicco(target) {
    const el = globalThis.SN_CAMPO_TESTO.radiceModificabile(target);
    return !el || String(el.getAttribute('contenteditable') || '').toLowerCase() === 'plaintext-only' ? null : el;
  }

  // Un comando di formattazione sulla selezione catturata al tasto destro: il clic sulla fila non sposta il fuoco, il
  // campo del collegamento sì, e la selezione si rimette da lì.
  const COLORE_EVIDENZIA = 'rgba(255, 196, 0, 0.42)';
  const coloreUguale = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');
  function formatta(comando, valore) {
    restorePasteContext();
    const conCss = comando === 'hiliteColor';
    try {
      if (conCss) document.execCommand('styleWithCSS', false, true);
      document.execCommand(comando, false, valore);
    } catch (_) {
    } finally {
      if (conCss) { try { document.execCommand('styleWithCSS', false, false); } catch (_) {} }
    }
  }
  // Chromium risponde '' a queryCommandValue('hiliteColor'): il fondo della selezione lo dice solo 'backColor'.
  function evidenziato() {
    try { return coloreUguale(document.queryCommandValue('backColor'), COLORE_EVIDENZIA); } catch (_) { return false; }
  }
  function evidenzia() {
    restorePasteContext();
    formatta('hiliteColor', evidenziato() ? 'transparent' : COLORE_EVIDENZIA);
  }
  // Quali stili ha già la selezione, per accendere le loro icone nella fila: chi preme sa se mette o toglie.
  function statoFormattazione() {
    const s = (c) => { try { return !!document.queryCommandState(c); } catch (_) { return false; } };
    const g = window.getSelection && window.getSelection();
    const nodo = g && g.anchorNode ? (g.anchorNode.nodeType === 1 ? g.anchorNode : g.anchorNode.parentElement) : null;
    return {
      bold: s('bold'), italic: s('italic'), underline: s('underline'), strike: s('strikeThrough'),
      highlight: evidenziato(), link: !!(nodo && nodo.closest && nodo.closest('a[href]')),
    };
  }
  // Il campo vuoto toglie il collegamento che c'era: è quello che vuole chi cancella l'indirizzo e preme Invio.
  function collega(scritto) {
    if (!String(scritto || '').trim()) { formatta('unlink'); return; }
    const url = self.SN_URL_NAV?.collegamentoScritto?.(scritto) || '';
    if (!url) { Popup.showToast(I18n.t('fila_link_non_valido')); return; }
    formatta('createLink', url);
  }
  // Il collegamento proposto: quello che c'è già, la selezione stessa se è un indirizzo, o l'ultima cosa copiata se lo
  // è. Gli appunti solo nelle pagine di Filo: il campo sta nel documento della pagina, e un sito lo leggerebbe.
  function collegamentoProposto(selInfo, clipboardHistory) {
    const U = self.SN_URL_NAV;
    if (!U?.collegamentoScritto) return '';
    const g = window.getSelection && window.getSelection();
    const nodo = g && g.anchorNode ? (g.anchorNode.nodeType === 1 ? g.anchorNode : g.anchorNode.parentElement) : null;
    const gia = nodo && nodo.closest ? nodo.closest('a[href]') : null;
    if (gia) return U.collegamentoScritto(gia.getAttribute('href')) || '';
    const dallaSelezione = U.collegamentoScritto(selInfo && selInfo.selection);
    if (dallaSelezione || !PAGINA_DI_FILO) return dallaSelezione;
    const copie = clipboardHistory && Array.isArray(clipboardHistory.items) ? clipboardHistory.items : [];
    const ultima = copie.find((e) => e && e.type === 'text');
    return (ultima && U.collegamentoScritto(ultima.text)) || '';
  }

  // Le azioni della griglia (#2555) per il contesto scelto da buildContextualItems, con chi le esegue e su quali
  // oggetti. Le azioni che qui non hanno senso (una selezione segreta non si cerca) mancano, e la griglia non le mostra.
  function azioniDelContesto(contesto, { selInfo, target, clipboardHistory, sito }) {
    const nome = contesto && contesto.nome;
    const testo = selInfo ? selInfo.selection : '';
    const sel = azioniDellaSelezione(selInfo, target);
    const azioni = {};
    const daSel = (verbo, k, spec = {}) => { if (sel[k]) suOggetto(azioni, verbo, 'selezione', { onClick: sel[k], ...spec }); };
    const scrittura = nome === 'scrivibile' || nome === 'campo' || nome === 'cursore';
    if (scrittura) {
      const { verbo, ...salvata } = self.SN_CREDENZIALI?.azioneDelCampo() || {};
      if (verbo) azioni[verbo] = { ...salvata, azione: 'gestore-password' };
      if (nome !== 'cursore') {
        daSel('cut', 'cut', { label: I18n.t('menu_cut'), azione: 'copy-cut' });
        daSel('copy', 'copy', { label: I18n.t('menu_copy'), azione: 'copy-cut' });
      }
      const incolla = Actions.buildPasteItem(clipboardHistory);
      azioni.paste = {
        label: incolla.label, onClick: incolla.onClick, azione: incolla.azione, tasti: incolla.shortcut || '',
        cronologia: {
          campo: incolla.campo, forme: incolla.forme, onForma: incolla.onForma,
          history: incolla.history, onPick: incolla.onPickHistory, onRemove: incolla.onRemoveHistory,
          onRestore: incolla.onRestoreHistory, onClear: incolla.onClearHistory,
        },
      };
      // Il modello della dettatura si sceglie dal menu dell'icona: i modelli sono le sue varianti.
      const detta = TTS.buildDictateItem(target);
      if (detta && typeof detta.onClick === 'function') {
        azioni.dictate = {
          label: detta.disabled ? I18n.t('menu_dictate_not_supported') : detta.label, onClick: detta.onClick, disabled: !!detta.disabled,
          tasti: detta.shortcut || '',
          varianti: (detta.subItems || []).filter((x) => x && typeof x.onClick === 'function').map((x) => ({ label: x.label, onClick: x.onClick })),
        };
      }
      if (contesto.valutaQui) { const v = buildValutaItem(contesto.valutaQui); azioni.valuta = { label: v.label, onClick: v.onClick }; }
      const campoDiFilo = SpellCheck?.findSupportedEditable?.(target) || null;
      if (campoDiFilo) {
        const m = contesto.minimoCorreggi;
        const tutti = voceCorreggiTutti(campoDiFilo, (typeof m === 'function' ? m() : m) || 1);
        if (tutti) azioni.correggiTutti = { label: tutti.label, onClick: tutti.onClick };
        const controlla = contesto.senzaControlla ? null : voceControlla(campoDiFilo);
        if (controlla) azioni.controlla = { label: controlla.label, onClick: controlla.onClick };
        const annulla = contesto.mouse ? voceAnnullaCorrezione(campoDiFilo, contesto.mouse) : null;
        if (annulla) azioni.annullaCorrezione = { label: annulla.label, onClick: annulla.onClick };
      }
      if (nome !== 'cursore' && !contesto.segreto) {
        daSel('search', 'search', { label: I18n.t('menu_search_text'), azione: 'search-web', schedaNuova: true });
        const leggi = TTS.buildReadAloudItem(testo);
        if (leggi) suOggetto(azioni, 'readAloud', 'selezione', { label: leggi.label, onClick: leggi.onClick, azione: leggi.azione });
        suOggetto(azioni, 'edit', 'selezione', { label: I18n.t('menu_edit_selection'), onClick: () => EditBox.openEditBox(selInfo.selection) });
      }
    }
    if (nome === 'scrivibile') {
      Object.assign(azioni, {
        bold: { label: I18n.t('fila_bold'), onClick: () => formatta('bold') },
        italic: { label: I18n.t('fila_italic'), onClick: () => formatta('italic') },
        underline: { label: I18n.t('fila_underline'), onClick: () => formatta('underline') },
        strike: { label: I18n.t('fila_strike'), onClick: () => formatta('strikeThrough') },
        highlight: { label: I18n.t('fila_highlight'), onClick: () => evidenzia() },
        clear: { label: I18n.t('fila_clear'), onClick: () => { formatta('removeFormat'); formatta('unlink'); } },
        link: {
          label: I18n.t('fila_link'),
          tieneAperto: true,
          onClick: (ancora) => Menu.openLinkSubmenu(ancora, { valore: collegamentoProposto(selInfo, clipboardHistory), onApplica: (v) => collega(v) }),
        },
      });
      const stato = statoFormattazione();
      for (const k of Object.keys(stato)) azioni[k].acceso = stato[k];
    } else if (nome === 'testo') {
      daSel('copy', 'copy', { label: I18n.t('menu_copy'), azione: 'copy-cut' });
      if (!contesto.segreto) {
        daSel('search', 'search', { label: I18n.t('menu_search_text'), azione: 'search-web', schedaNuova: true });
        suOggetto(azioni, 'translate', 'selezione', { label: I18n.t('fila_translate'), onClick: () => Actions.triggerExplainOrTranslate(ACTIONS.TRANSLATE_SELECTION, selInfo, selectionAnchor()) });
        const leggi = TTS.buildReadAloudItem(testo);
        if (leggi) suOggetto(azioni, 'readAloud', 'selezione', { label: leggi.label, onClick: leggi.onClick, azione: leggi.azione });
      }
    } else if (nome === 'immagine' && contesto.img) {
      azioniPerImmagine(contesto.img, azioni);
      if (contesto.link) azioniPerLink(contesto.link, azioni);
    } else if (nome === 'link' && contesto.link) {
      azioniPerLink(contesto.link, azioni);
    } else if (contesto.media) {
      const m = Actions.azioniDelMedia(contesto.media, contesto.link || null);
      // `azione`: quella del catalogo delle capacità, che il menu misura dal clic alla fine (#1461).
      const comandi = { azione: 'video-audio-controls' };
      if (m.playPause) azioni.playPause = { label: m.playPause.label, nome: m.playPause.label, icona: m.playPause.icona, onClick: m.playPause.onClick, ...comandi };
      // Acceso o spento: l'icona dice com'è l'audio adesso, il nome cosa farà il clic.
      if (m.mute) azioni.mute = { label: m.mute.label, icona: contesto.media.muted ? 'volumeMute' : 'volume', acceso: !contesto.media.muted, onClick: m.mute.onClick, ...comandi };
      if (m.speed) azioni.speed = { label: m.speed.label, valore: m.speed.valore, onClick: m.speed.onClick, ...comandi };
      if (m.loop) azioni.loop = { label: m.loop.label, acceso: !!contesto.media.loop, onClick: m.loop.onClick, ...comandi };
      if (m.pip) azioni.pip = { label: m.pip.label, acceso: !!m.pip.acceso, onClick: m.pip.onClick, azione: 'video-pip' };
      if (m.lettoreVideo) azioni.lettore = { label: m.lettoreVideo.label, onClick: m.lettoreVideo.onClick, azione: 'lettore-video' };
      if (m.controls) azioni.controls = { label: m.controls.label, acceso: !!contesto.media.controls, onClick: m.controls.onClick, ...comandi };
      suOggetto(azioni, 'transcribe', 'media', { label: m.transcribe.label, onClick: m.transcribe.onClick, azione: 'transcribe-media' });
      if (m.lettore) suOggetto(azioni, 'openTab', 'media', { label: m.lettore.label, onClick: m.lettore.onClick, azione: 'lettore-audio' });
      suOggetto(azioni, 'save', 'media', { label: m.save.label, onClick: m.save.onClick, azione: 'copy-download-video' });
      if (contesto.link) azioniPerLink(contesto.link, azioni);
      // Un'icona sola: il filmato si condivide dal collegamento che lo apre, se c'è (Actions.shareMedia).
      const nome = contesto.link ? I18n.t('menu_share_link') : m.share.label;
      azioni.share = { su: { media: { label: nome, onClick: m.share.onClick, azione: 'share-copy-link' } } };
    }
    copieSuMac(contesto, azioni);
    const comuni = azioniComuni(sito, target);
    // Su un'immagine «Chiedi a Filo» allega l'immagine; l'Aiuto senza immagine resta nel menu dell'icona.
    if (comuni.help && azioni.help && azioni.help.su) {
      suOggetto(azioni, 'help', 'elemento', { ...comuni.help, label: I18n.t('menu_help_senza_immagine') });
      delete comuni.help;
    }
    Object.assign(azioni, comuni);
    return azioni;
  }

  // Dove sta, nella pagina, ogni oggetto su cui il menu può agire: il contorno che si vede passando su un'icona.
  function bersagliDel(contesto, selInfo, target) {
    const rett = (el) => {
      try {
        const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        return r && r.width > 0 && r.height > 0 ? [{ x: r.left, y: r.top, w: r.width, h: r.height }] : null;
      } catch (_) { return null; }
    };
    const out = {};
    if (selInfo) {
      const campo = target && target.closest ? target.closest('input, textarea') : null;
      let righe = null;
      if (campo) {
        righe = SpellCheck?.righeNellaCasella?.(campo, campo.selectionStart, campo.selectionEnd) || null;
        // Il campo intero al posto della sua selezione si contorna: sbiadito, direbbe che si taglia tutto.
        out.selezioneImprecisa = !righe;
      } else {
        try {
          const g = window.getSelection();
          if (g && g.rangeCount) righe = [...g.getRangeAt(0).getClientRects()].filter((r) => r.width > 1 && r.height > 1)
            .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
        } catch (_) {}
      }
      out.selezione = (righe && righe.length ? righe : null) || rett(campo);
    }
    if (contesto.img) { out.immagine = rett(contesto.img); out.indirizzoImmagine = out.immagine; }
    if (contesto.link) { out.link = rett(contesto.link); out.file = out.link; }
    if (contesto.media) { out.media = rett(contesto.media); out.indirizzoMedia = out.media; }
    if (contesto.editable) {
      const sigillato = pasteContext && pasteContext.kind === 'sigillato' ? pasteContext.el : null;
      out.campo = rett(campoRicco(target) || (target && target.closest && target.closest('input, textarea, [contenteditable]')) || sigillato);
    }
    // Il riquadro che «Nascondi questo riquadro» toglierà: lo si vede contornato prima del clic.
    if (!IS_SUBFRAME && !PAGINA_DI_FILO && !self.SN_LETTORE_VIDEO_PAGINA && self.SN_RIQUADRO_DA_NASCONDERE) out.riquadro = rett(self.SN_RIQUADRO_DA_NASCONDERE.scegli(target));
    else if (inRiquadroDelWeb()) out.riquadro = [{ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }];
    for (const k of Object.keys(out)) if (!out[k]) delete out[k];
    return out;
  }

  // La griglia in cima al menu (#1434, #2555). `scritte`: le voci che una pagina di Filo dà al suo elemento. La riga
  // del nome a riposo e le frasi degli oggetti: src/content/rigaARiposo.js.
  function aggiornaFila() { MenuIcons?.aggiorna?.(); }
  function filaContestuale(contesto, { selInfo, target, clipboardHistory, sito = null, scritte = [] }) {
    const nome = contesto && contesto.nome;
    if (!nome || !MenuIcons?.fila) return null;
    const rifai = () => azioniDelContesto(contesto, { selInfo, target, clipboardHistory, sito });
    const Riposo = self.SN_RIGA_A_RIPOSO;
    const oggetti = Riposo ? Riposo.oggettiDel(contesto) : {};
    const { selezioneImprecisa, ...bersagli } = bersagliDel(contesto, selInfo, target);
    return MenuIcons.fila(nome, rifai(), {
      bersagli, oggetti, scritte, aspetto: aspettoDelMenu(), rifai,
      sfondo: selezioneImprecisa ? '' : self.SN_PAGE_COLOR?.coloreSotto(target, { fuori: !selInfo }) || '',
      oggetto: Riposo ? Riposo.perIlContesto(contesto, { selInfo, target }) : '',
    });
  }
  function aspettoDelMenu() {
    return self.SN_CONST?.opzioniMenuIcone ? self.SN_CONST.opzioniMenuIcone(settings && settings.menuIcone) : {};
  }
  // «Altro» nel menu di un'icona: la chat si apre con quell'azione come contesto. Senza Aiuto la voce non c'è.
  function chiediDellAzione() {
    if (!aiutoAcceso()) return null;
    return ({ nome = '', oggetto = '', spiegazione = '' } = {}) => {
      const intero = [nome, oggetto].filter(Boolean).join(' ');
      chiediAiuto({ riferimento: { titolo: intero || 'Azione', testo: `Azione «${intero}» del tasto destro. ${spiegazione}`.trim() } });
    };
  }


  let lastMouseEvent = { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 };
  document.addEventListener('mousedown', (e) => {
    lastMouseEvent = { clientX: e.clientX, clientY: e.clientY };
  }, true);

  // Le azioni del tasto destro vivono in src/content/actions.js.

  // La traduzione di pagina (e il suo stato) vive in
  // src/content/translatePage.js (SN_TRANSLATE_PAGE), caricato prima di questo file.

  // ------------------------------------------------------------
  // Sidebar Aiuto (Fase 2)
  // ------------------------------------------------------------
  // L'interruttore dell'Aiuto (#841): spento, nessuna strada apre il pannello e il tasto dice perché.
  function aiutoAcceso() {
    return !(settings && settings.featureFlags && settings.featureFlags.help === false);
  }

  function openHelpSidebar(context) {
    if (!aiutoAcceso()) { Popup.showToast(I18n.t('help_disabled')); return; }
    Sidebar.open(context);
  }
  // #2259 — l'Aiuto è la chat della home accanto alla pagina; dove il main dice di no (alPostoDellAiuto) resta il pannello.
  function chiediAiuto(context) {
    if (!aiutoAcceso()) { Popup.showToast(I18n.t('help_disabled')); return; }
    const riferimento = context && context.riferimento;
    // La home è già la chat: il riferimento lo prende lei.
    if (riferimento && location.protocol === 'filo:'
      && !document.dispatchEvent(new CustomEvent('filo-riferimento', { cancelable: true, detail: riferimento }))) return;
    Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CHAT_ACCANTO, op: 'apri', ...(riferimento ? { riferimento } : {}) })).catch(() => null)
      .then((r) => { if (!(r && r.ok)) Sidebar.open(context); });
  }
  // Le immagini lasciate sulla pagina (#1623): il pannello vive nel frame principale, o nello strato sopra il sito, che
  // nasce solo dove Filo è acceso.
  const nelloStratoQui = self.SN_FILO_UI?.nelloStrato === true;
  Sidebar?.suChiusura?.(() => ((IS_SUBFRAME && !nelloStratoQui) || (!nelloStratoQui && motivoBlocco()) ? 'sito' : aiutoAcceso() ? '' : 'aiuto'));

  // L'icona Aiuto della barra laterale: apre, poi detta, poi ferma (#1432).
  function aiutoPasso() {
    if (!aiutoAcceso()) { Popup.showToast(I18n.t('help_disabled')); return; }
    Sidebar.passo();
  }

  // Alla barra laterale: cosa farà il clic sulla sua icona Aiuto, perché è spenta, e la risposta ancora da leggere.
  // Solo dal frame principale: il pannello vive lì.
  let aiutoRiferito = '';
  let rispostaRiferita = null;
  function riferisciAiuto() {
    if (IS_SUBFRAME || !Sidebar?.stato) return;
    const s = Sidebar.stato();
    const spento = motivoBlocco() || (aiutoAcceso() ? '' : 'aiuto');
    const detta = !!self.SN_ASCOLTO?.ascolta();
    const firma = `${s.pannello}|${s.voce}|${spento}|${s.daPerdere}|${detta}`;
    try {
      if (firma !== aiutoRiferito) {
        aiutoRiferito = firma;
        Promise.resolve(chrome.runtime.sendMessage({ type: MSG.AIUTO_STATO, pannello: s.pannello, voce: s.voce, spento, daPerdere: s.daPerdere, detta })).catch(() => {});
      }
      if (s.nonLetta !== rispostaRiferita) {
        rispostaRiferita = s.nonLetta;
        Promise.resolve(chrome.runtime.sendMessage({ type: MSG.RISPOSTA_IN_ATTESA, fonte: 'aiuto', attesa: s.nonLetta })).catch(() => {});
      }
    } catch (_) {}
  }
  try { Sidebar?.suCambio?.(riferisciAiuto); self.SN_ASCOLTO?.suCambio(riferisciAiuto); } catch (_) {}
  // Tornata dalla cache di navigazione: per il main è un documento nuovo, e il suo Aiuto va ridetto.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    aiutoRiferito = '';
    rispostaRiferita = null;
    riferisciAiuto();
  });

  // ------------------------------------------------------------
  // Messaggi runtime: shortcut, settings update
  // ------------------------------------------------------------
  function rispondiEtichetteBarra(ids) {
    if (IS_SUBFRAME) return;
    try {
      const voci = MenuIcons.statoPerBarra?.(ids) || [];
      if (voci.length) chrome.runtime.sendMessage({ type: MSG.BARRA_ETICHETTE, voci }).catch?.(() => {});
    } catch (_) {}
  }
  // La traduzione comincia e finisce anche senza che la barra lo chieda (dal tasto, dalla chat): l'icona segue lei.
  try {
    TranslatePage?.suTraduzione?.(() => {
      rispondiEtichetteBarra(['translate']);
      if (Menu?.isOpen?.()) MenuIcons.aggiorna?.();
    });
  } catch (_) {}

  function onRuntimeMessage(msg, sender, sendResponse) {
    // #1813.1 — i riquadri nascosti cambiati altrove, o quello incorporato da togliere nel punto del tasto destro.
    if (msg?.type && msg.type === MSG.RIQUADRI_PER_TESTO) {
      if (!IS_SUBFRAME && !PAGINA_DI_FILO) self.SN_RIQUADRO_DA_NASCONDERE?.nascondiPerTesto(msg.regole);
      return;
    }
    if (msg?.type && msg.type === MSG.RIQUADRO_NEL_PUNTO) {
      const R = self.SN_RIQUADRO_DA_NASCONDERE;
      const f = !IS_SUBFRAME && !PAGINA_DI_FILO && R ? R.incorporatoNelPunto(Number(msg.x), Number(msg.y)) : null;
      if (f) nascondiRiquadro(R.scegli(f) || f);
      return;
    }
    if (msg?.type && msg.type === MSG.MENU_IN_UN_RIQUADRO) {
      Popup.menuInUnRiquadro?.(msg.aperto === true);
      return;
    }
    if (msg?.type === MSG.COMBINAZIONE_ESEGUI) {
      self.SN_COMBINAZIONI_PAGINA?.esegui(msg);
      return;
    }
    // #871, #1434 — la disposizione delle icone è cambiata altrove, o un'icona arriva dalla barra laterale.
    if (msg?.type === MSG.ICON_LAYOUT_CHANGED) {
      try { MenuIcons.layoutCambiato?.(msg.layout, { ordine: msg.ordine === true }); } catch (_) {}
      return;
    }
    if (msg?.type === MSG.BARRA_FUORI) {
      try { MenuIcons.dallaBarra?.(msg); } catch (_) {}
      return;
    }
    // Le immagini lasciate sulla fila delle schede o sulla barra (#1623): quelle per la home le prende la home.
    if (msg?.type === MSG.CHAT_ALLEGA) {
      if (msg.dove === 'aiuto' && !IS_SUBFRAME) { try { Promise.resolve(Sidebar?.allegaDaFuori?.(msg)).catch(() => {}); } catch (_) {} }
      return;
    }
    if (msg?.type === MSG.BARRA_ETICHETTE_CHIEDI) {
      rispondiEtichetteBarra(msg.ids);
      return;
    }
    if (msg?.type === MSG.FULLSCREEN_CHANGED) {
      fullscreenAnnunciato = true;
      contentFullscreen = !!msg.fullscreen;
      // Un'icona dello schermo intero portata nella fila mentirebbe fino alla chiusura del menu (#514).
      try { if (Menu?.isOpen?.()) MenuIcons.redrawIconRows?.(); } catch (_) {}
      return;
    }
    // L'Esc consegnato dal main (schermo pieno del sito) si rimette in circolo, e il giro di
    // sempre decide di chi era (#514).
    if (msg?.type === MSG.ESC_INOLTRATO) {
      try { consegnaEsc?.(); } catch (_) {}
      return;
    }
    // Un riquadro incorporato della stessa scheda ha aperto qualcosa sopra lo
    // schermo pieno: il tasto lo chiediamo noi, che siamo il frame principale.
    if (msg?.type === MSG.ESC_CHIEDI_TASTO) {
      try { consegnaChiediEsc?.(); } catch (_) {}
      return;
    }
    // Il toast di sistema arriva a TUTTE le schede: lo mostra solo quella in primo piano.
    // Gli eventi del mouse non attraversano un riquadro, o resterebbero aperti due menu.
    if (msg?.type === MSG.CLOSE_OTHER_MENUS) {
      try { Menu.close(); } catch (_) {}
      return;
    }
    if (msg?.type === MSG.REDTEAM_VERIFICATO_CHANGED) {
      refreshVoceAttacco(true);
      return;
    }
    // Azione di PAGINA dalla barra laterale, o scelta dal menu aperto dentro un riquadro: qui perché solo
    // il frame principale è «la pagina» (#405).
    if (msg?.type === MSG.TOP_FRAME_COMMAND) {
      try {
        if (msg.surface === 'feedback') self.SN_FEEDBACK_UI?.open();
        else if (msg.surface === 'redteam') apriAttaccoSeConsentito();
        else if (msg.surface === 'help') openHelpSidebar();
        else if (msg.surface === 'valuta') valutaDalRiquadro();
        else if (msg.surface === 'traduci') traduciDalTasto();
        else if (msg.daBarra) MenuIcons.runIconAction(msg.iconId);
      } catch (e) { console.error('[SN] azione di pagina dal riquadro', e); }
      // Premuta dalla barra laterale: la barra rilegge come si chiama adesso (Traduci → Mostra originale).
      if (msg.daBarra) setTimeout(() => rispondiEtichetteBarra([msg.iconId]), 60);
      return;
    }
    if (msg?.type === MSG.SHOW_TOAST) {
      // Solo gli avvisi su questa pagina: quelli di Filo vanno nella barra della finestra, che il sito non legge (#1509).
      // Mostrarli anche dentro ogni riquadro incorporato li duplicherebbe (#405).
      if (IS_SUBFRAME) return;
      try { if (inVistaAdesso()) mostraAvviso(msg); } catch (_) {}
      return;
    }
    // Stato della lettura condiviso fra le schede: «Interrompi lettura» deve esserci anche
    // quando a leggere è un'altra.
    if (msg?.type === MSG.TTS_GLOBAL_READING || msg?.type === MSG.TTS_STOP || msg?.type === MSG.TTS_PROVA) {
      TTS.handleBroadcast(msg);
      return;
    }
    if (msg?.type === MSG.SETTINGS_UPDATED) {
      settings = msg.settings;
      seguiSpento();
      applyTheme(settings.theme);
      applyThemeTokens(settings.themeTokens);
      self.SN_AVVISI?.imposta(settings.notifications);
      Tasti.usaScorciatoieFilo(settings.scorciatoie);
      self.SN_COMBINAZIONI_PAGINA?.impostazioni(settings);
      // Colore identità delle tab: i parametri di estrazione possono essere
      // cambiati (a voce o nelle Preferenze). Ricalcola il colore del favicon
      // coi nuovi parametri così la tinta della tab si aggiorna live.
      if (!IS_SUBFRAME) { try { PageColor.reportTabIdentityColor(() => settings && settings.tabColor); } catch (_) {} }
      // SpellCheck.init registra listener globali; per non duplicarli su update
      // usiamo updateSettings (definito apposta da spellcheck.js).
      SpellCheck.updateSettings(impostazioniDelCorrettore());
      // Spento l'Aiuto, il pannello già aperto se ne va come la sua voce (#841.r1).
      if (!aiutoAcceso() && Sidebar.isOpen()) Sidebar.close({ davvero: true });
      return;
    }
    if (msg?.type === MSG.SHORTCUT_TRIGGERED) {
      // Alt+S è un gesto rivolto a Filo: salva anche dove Filo è spento (#839); le altre scorciatoie lì tacciono.
      if (COMANDI_SALVA.has(msg.command)) { suSalvaPerDopo(msg, sendResponse); return; }
      // Alt+T senza selezione è della pagina (#504): un riquadro lo passa a chi lo ospita, che decide, prima di guardare
      // se Filo lì è spento (#504.7): il video di un sito spento va come gli altri riquadri.
      if (IS_SUBFRAME && msg.command === 'translate-selection' && !Extract.getSelectionWithSentence()) {
        openSurface('traduci', () => {});
        sendResponse({ ok: true });
        return;
      }
      if (isBlocked()) {
        // La scorciatoia che qui tace, e perché (#1468): Filo spento sul sito, o una pagina dove Filo non c'è.
        Popup.conta({ misura: 'a-vuoto', comando: String(msg.command || ''), motivo: motivoBlocco() === 'sito' ? 'filo_spento_sul_sito' : 'pagina_interna' });
        return;
      }
      handleShortcut(msg.command, msg.context);
      sendResponse({ ok: true });
    }
  }

  // #839 — Alt+S è la voce «Salva per dopo» del menu: stessa funzione, stessa miniatura, stessa conferma.
  // La conferma arriva qui anche per un salvataggio che la scheda salvata non poteva mostrare: questa è quella davanti.
  const COMANDI_SALVA = new Set(['save-for-later', 'save-for-later-confirm']);

  function suSalvaPerDopo(msg, sendResponse) {
    if (IS_SUBFRAME) return;
    // Alt+S a raffica: questa scheda si chiude subito e il main salva quella dopo (#1283).
    if (msg.command === 'save-for-later' && msg.context && msg.context.raffica && Actions.passaAvanti()) {
      sendResponse({ presa: true, avanti: true });
      return;
    }
    // Anche la conferma torna con la ricevuta: finché nessuna pagina la prende il main la riprova sulla scheda davanti.
    sendResponse({ presa: true });
    if (msg.command === 'save-for-later') {
      try { Menu.close(); } catch (_) {}
      Actions.savePage();
      return;
    }
    const ctx = msg.context || {};
    Actions.showSaveConfirm(ctx.entry, { chiudiScheda: false, conferma: ctx.conferma });
  }

  function selectionAnchor() {
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (r.width || r.height) {
          return { clientX: r.left + r.width / 2, clientY: r.bottom };
        }
      }
    } catch (_) {}
    return lastMouseEvent;
  }

  // Sulle pagine di Filo non c'è niente da tradurre.
  function traduciDalTasto() {
    if (location.protocol === 'filo:' || !TranslatePage || !TranslatePage.dalTasto || !TranslatePage.dalTasto()) {
      Popup.toastErrore('err_no_selection');
    }
  }

  function handleShortcut(command, context) {
    if (isBlocked()) return;
    const selInfo = Extract.getSelectionWithSentence();
    const anchor = selectionAnchor();
    if (command === 'explain-selection') {
      // La spiegazione breve è già inline nel menu: la scorciatoia apre l'approfondimento.
      if (selInfo) Actions.triggerExplainOrTranslate(ACTIONS.EXPLAIN_DEEP, selInfo, anchor);
      else Popup.toastErrore('err_no_selection');
    } else if (command === 'translate-selection') {
      if (selInfo) Actions.triggerExplainOrTranslate(ACTIONS.TRANSLATE_SELECTION, selInfo, anchor);
      // Senza selezione il tasto fa l'icona Traduci (#504); da un riquadro non arriva qui, lo passa prima alla pagina.
      else traduciDalTasto();
    } else if (command === 'open-help-sidebar' || command === 'guida-sulla-pagina') {
      openHelpSidebar(context);
    } else if (command === 'aiuto-dalla-barra') {
      aiutoPasso();
    } else if (command === 'detta-dalla-barra') {
      dettaDallaBarra();
    } else if (command === 'leggi-ad-alta-voce') {
      leggiAdAltaVoce(selInfo);
    }
  }

  // «Detta» della barra laterale (#4318): nel campo col cursore; senza un campo si parla a Filo nell'Aiuto. Di nuovo, ferma.
  const ATTESA_AIUTO_MS = 4000;
  function dettaDallaBarra() {
    if (TTS.dettando()) { TTS.stopDictation(); return; }
    const el = document.activeElement;
    if (el && isEditable(el)) { pasteContext = contestoDelCampoDi(el); TTS.startDictation(); return; }
    const aperto = Sidebar.stato().pannello === 'aperto';
    aiutoPasso();
    if (aperto || !aiutoAcceso()) return;
    const fine = Date.now() + ATTESA_AIUTO_MS;
    const quandoApre = () => {
      const s = Sidebar.stato();
      if (s.pannello === 'aperto') { if (s.voce === 'pronto') Sidebar.passo(); } else if (Date.now() < fine) setTimeout(quandoApre, 80);
    };
    quandoApre();
  }

  // La L del doppio Ctrl (#2377): mentre legge la ferma; se no legge il testo selezionato, o la pagina.
  function leggiAdAltaVoce(selInfo) {
    if (TTS.ttsBusy()) { TTS.stopReading(); return; }
    const voce = selInfo && selInfo.selection ? TTS.buildReadAloudItem(selInfo.selection) : null;
    if (voce) { voce.onClick(); return; }
    const testo = Extract.extractMainTextNodes().map((n) => n.text).join('\n\n') || String((document.body && document.body.innerText) || '');
    if (testo.trim()) TTS.readAloud(testo);
    else Popup.toastErrore('err_no_selection');
  }

  // Lettura ad alta voce e dettatura: src/content/tts.js.

  init();
})();
