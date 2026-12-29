// Sidebar Aiuto: agente vision multi-turn. Espansa mostra la conversazione, collassata la
// sola barra d'input; il click fuori collassa, il fuoco riapre, l'AI può chiedere collapse.
// Su un sito sta nello strato sopra la scheda (#1509.3): patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

(function (global) {
  'use strict';

  const { ACTIONS, PROMPTS } = global.SN_CONST;
  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Popup = global.SN_POPUP;
  // #593 — la porta unica del contenuto esterno. Qui serve per due cose: la
  // nota di sistema resta una frase di Filo su una riga, e quello che viene
  // da fuori (risultati di ricerca, etichette della pagina) entra in
  // cronologia gia imbustato.
  const Esterno = global.SN_ESTERNO;
  const Insieme = global.SN_DOMANDE_INSIEME;
  const gestoVero = (e) => !!global.SN_FILO_UI?.gestoVero(e);

  // Tre posti. Nello strato sopra un sito il pannello è qui e la pagina sotto: la si legge e la si tocca chiedendo al
  // suo frame principale (src/content/aiutoPagina.js). Nel documento di un sito c'è solo la facciata, che apre lo
  // strato e tiene lo stato per la barra e il menu. Sulle pagine di Filo, o senza strato, pannello e pagina stanno qui.
  const nelloStrato = !!global.SN_FILO_UI?.nelloStrato;
  const PaginaQui = {
    leggi: async (a) => global.SN_AIUTO_PAGINA.leggi(a),
    azione: async (page) => global.SN_AIUTO_PAGINA.azione(page),
    evidenzia: async (h) => global.SN_AIUTO_PAGINA.evidenzia(h, (ev) => suAzioneUtente(ev)),
    auto: async (a) => global.SN_AIUTO_PAGINA.auto(a),
    pulisci: async (a) => global.SN_AIUTO_PAGINA.pulisci(a),
  };
  async function chiediSotto(op, args) {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.AIUTO_ALLA_PAGINA, op, args });
      return r && r.ok ? r.esito : null;
    } catch (_) { return null; }
  }
  const PaginaSotto = {
    leggi: (a) => chiediSotto('leggi', a),
    azione: (page) => chiediSotto('azione', { page }),
    evidenzia: (h) => chiediSotto('evidenzia', h),
    auto: (a) => chiediSotto('auto', a),
    pulisci: (a) => chiediSotto('pulisci', a),
  };
  const Pagina = nelloStrato ? PaginaSotto : PaginaQui;
  const azioniDiPagina = () => (global.SN_AIUTO_PAGINA && global.SN_AIUTO_PAGINA.AZIONI) || {};
  // La pagina su cui si lavora come l'ha vista l'ultima lettura: nello strato non è `location`.
  let paginaNota = { url: '', titolo: '' };
  function paginaOra() {
    if (!nelloStrato) return { url: location.href, titolo: document.title };
    if (!paginaNota.url && global.SN_PAGINA_SOTTO) {
      paginaNota = { url: String(global.SN_PAGINA_SOTTO.url || ''), titolo: String(global.SN_PAGINA_SOTTO.titolo || '') };
    }
    return paginaNota;
  }
  // L'indirizzo da cui aspettare la pagina dopo un passo: nello strato lo prende la pagina stessa, quando legge.
  const urlPrimaDelPasso = () => (nelloStrato ? '' : location.href);

  let root = null;
  let stackEntry = null;
  // history per l'AI: { role, content, kind } — kind ∈ 'real'|'action'|null
  let history = [];
  // L'identità di questa conversazione nel filo (#974): nasce a ogni apertura, muore con la chiusura.
  let convFilo = '';
  let collapsed = false;
  // Se true, click fuori dal pannello NON lo collassa (es. AI ha richiesto chat aperta)
  let aiPrefersOpen = false;
  let docClickHandler = null;
  // Chiuso mentre Filo risponde (#1432): il pannello si nasconde invece di sparire, e la risposta resta da aprire.
  let nascosto = false;
  // Ridotto dall'utente (▾, clic fuori): la risposta che arriva non lo riapre da sé, la annuncia la barra laterale.
  let ridottoDallUtente = false;
  let nonLetta = false;
  let inVolo = 0;
  let voce = null;
  let statoVoce = 'pronto';
  let ascoltaCambi = null;

  // Telemetria sessione per la raccolta dei percorsi (pathsCollector.js), che
  // oggi è spenta: il riquadro con pollice su/giù non compare e niente esce.
  // Tutto qui resta locale finché l'utente non clicca pollice su/giù.
  // executedSteps contiene SOLO le azioni effettivamente eseguite dall'utente
  // (o auto-action reveal/hover andate a buon fine), niente value di fill.
  // rawUserMessages serve solo al "judge" lato server come riferimento.
  let session = null;
  let ripiegoDetto = false;
  let ripiegoDaDire = '';
  function diciRipiego() {
    if (!ripiegoDaDire) return;
    const riga = ripiegoDaDire;
    ripiegoDaDire = '';
    appendActionLog(riga)?.classList.add('sn-sidebar-log-intera');
  }
  function newSession() {
    return {
      initialUrl: '',
      executedSteps: [],
      rawUserMessages: [],
      feedbackShown: false,
      webSearchCount: 0,
      documentiCount: 0,
      commentiCount: 0,
      // Per i contatori (#1467): l'esito dell'ultimo turno (null finché è in corso) e i passi, mai cosa c'era nella pagina.
      esito: null,
      passiDaSolo: 0,
      passiCliccati: 0,
      nonTrovati: 0,
      // I documenti davvero cercati: `documentiCount` conta anche le ricerche rifiutate, per il tetto.
      documentiLetti: 0,
      // Chiusa con la × mentre una risposta arrivava: finita prima, qualunque cosa dica poi la risposta.
      chiusaPrima: false,
      // Dal clic sul passo indicato alla risposta che lo segue: una pagina che se ne va qui l'ha portata via il passo.
      dopoPasso: false,
      id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      contata: false,
    };
  }
  const datiSessione = (s) => ({
    esito: s.chiusaPrima ? 'chiusa_prima' : s.esito || (s.dopoPasso ? 'pagina_cambiata' : 'chiusa_prima'), passiDaSolo: s.passiDaSolo,
    passiCliccati: s.passiCliccati, nonTrovati: s.nonTrovati, documenti: s.documentiLetti, id: s.id,
  });
  // Una sessione si conta una volta, quando finisce: chiusa, o portata via dalla pagina che se ne va. Finché è aperta il
  // main ne tiene l'ultimo stato, e la conta lui se la scheda si chiude (chiudere non dà alla pagina nessun evento).
  function contaSessione() {
    const s = session;
    if (!s || s.contata || (inCasella() && !s.rawUserMessages.length)) return;
    s.contata = true;
    try { Popup?.conta?.({ misura: 'aiuto', ...datiSessione(s) }); } catch (_) {}
  }
  function segnaSessione() {
    const s = session;
<<<<<<< 2bdded46b1
    if (!s || s.contata || maiUsata(s)) return;
=======
    if (!s || s.contata || (inCasella() && !s.rawUserMessages.length)) return;
>>>>>>> origin/main
    try { Popup?.conta?.({ misura: 'in-corso', cosa: 'aiuto', ...datiSessione(s) }); } catch (_) {}
  }
  try { window.addEventListener('pagehide', () => contaSessione()); } catch (_) {}
  // Cap difensivo: il prompt dice «max 2» ma l'AI può insistere; le ricerche oltre il
  // limite si ignorano in silenzio.
  const MAX_WEB_SEARCHES_PER_SESSION = 2;
  // Ogni raccolta può far leggere centomila caratteri a un modello (#3063); la seconda sulla stessa pagina non la riscarica.
  const MAX_COMMENTI_PER_SESSIONE = 5;
  // Ogni passo che l'Aiuto fa da solo è una chiamata pagata, e una pagina può chiederne all'infinito (#1049): oltre il
  // tetto di fila si ferma e chiede. Largo, perché aprire una a una trenta sezioni è un uso vero e costa solo un clic.
  const MAX_PASSI_DA_SOLO = 20;
  let passiDaSolo = 0;
  let continuaAperto = null;
  // Le scelte con «Continua» sotto l'ultima risposta interrotta: una risposta nuova o un gesto le spengono (#1302).
  let seguitoAperto = null;
  // «Valuta» (#1449): { campo, mandato, blocchi } dell'ultima valutazione, `mandato` il testo che il modello ne ha visto.
  // Da lì la conversazione risponde col modello della chat. È di chi chiede adesso: una risposta che arriva scrive nel
  // campo della sua domanda (`catena` in turno), mai in questo (#1449.1).
  let valutazione = null;
  // Il documento dell'app (l'Editor) di cui parla la conversazione: cambiato a metà, il modello lo sa.
  let docConversazione = '';

  // Una pagina che si riscrive da capo porta via il pannello: staccato vale chiuso.
  function apertoQui() { return !!(root && root.isConnected); }

  // La pagina di Filo che ha l'Aiuto come sua chat (l'Editor, #1433): il documento che legge e le azioni che lo
  // cambiano. Solo nelle pagine di Filo: altrove quel nome non vale niente.
  function appDellaPagina() {
    const a = location.protocol === 'filo:' ? global.SN_AIUTO_APP : null;
    return a && typeof a.documento === 'function' ? a : null;
  }
<<<<<<< 2bdded46b1
  // `casella`: la pagina tiene l'Aiuto in basso al centro, sempre lì, e non di lato (#3494).
  const inCasella = () => !!appDellaPagina()?.casella;
=======
  // Nei lettori di Filo (#3493) la chat è la casella in fondo al file: sempre lì, si allarga solo quando c'è qualcosa da
  // leggere, e finché nessuno ha chiesto niente non è una sessione.
  const inCasella = () => !!(appDellaPagina() || {}).casella;
  const mutaInCasella = () => inCasella() && !!session && !session.rawUserMessages.length && !history.some((h) => h && h.kind === 'real');
>>>>>>> origin/main

  // `davvero`: anche con una risposta in arrivo (l'Aiuto spento in Preferenze).
  function close({ davvero = false } = {}) {
    if (!root) return;
    // La casella di una pagina non si nasconde: la × ferma il lavoro e ricomincia da vuota.
    if (!davvero && inVolo > 0 && !inCasella()) {
      if (session) { session.chiusaPrima = true; segnaSessione(); }
      if (!nascosto) nascondi();
      return;
    }
    // Chiuso davvero: niente parte più, e una chiamata ancora in volo non si paga fino in fondo.
    fermaLavoro();
    Correzioni.lascia();
    Pagina.pulisci({ hover: true }).catch(() => {});
    evidenziato = null;
    togliNotaPasso();
    passoQui = 0;
    if (docClickHandler) {
      document.removeEventListener('mousedown', docClickHandler, true);
      docClickHandler = null;
    }
    try { stackEntry?.unregister?.(); } catch (_) {}
    stackEntry = null;
    togliAdattaCasella();
    try { root._filoSpiegazioni?.(); } catch (_) {}
    root.remove();
    root = null;
    convFilo = '';
    history = [];
    allegati = { immagini: [], riferimenti: [] };
    aspettaInvio = false;
    documenti = null;
    collapsed = false;
    aiPrefersOpen = false;
    contaSessione();
    session = null;
    nascosto = false;
    ridottoDallUtente = false;
    nonLetta = false;
    // La chat se ne va: la dettatura ancora in corso o in attesa d'invio è annullata, il testo lasciato nella casella tenuto.
    try { voce?.scollega(); } catch (_) {}
    voce = null;
    statoVoce = 'pronto';
    valutazione = null;
    docConversazione = '';
    cambiato();
  }

  function nascondi() {
    nascosto = true;
    Pagina.pulisci({ hover: true }).catch(() => {});
    evidenziato = null;
    togliNotaPasso();
    passoQui = 0;
    try { voce?.ferma(); } catch (_) {}
    root.classList.add('sn-sidebar-nascosta');
    cambiato();
  }

  // Già lì, ridotto o nascosto: «Aiuto» lo mostra intero, con la risposta arrivata nel frattempo.
  function mostra() {
    nascosto = false;
    if (session && session.chiusaPrima) { session.chiusaPrima = false; segnaSessione(); }
    root.classList.remove('sn-sidebar-nascosta');
    expand({ ai: false });
    try { root.querySelector('.sn-sidebar-input textarea')?.focus(); } catch (_) {}
    cambiato();
  }

  function apri(context) {
    apriPannello(context);
    if (context && context.source === 'copia') copiaDaRimandare();
  }
  function apriPannello(context) {
    if (apertoQui()) { mostra(); return; }
    if (root) close({ davvero: true });
    facciata.attiva = false;
    history = [];
    allegati = { immagini: [], riferimenti: [] };
    aspettaInvio = false;
    documenti = null;
    ripiegoDetto = false;
    ripiegoDaDire = '';
    collapsed = false;
    aiPrefersOpen = !inCasella();
    passiDaSolo = 0;
    continuaAperto = null;
    seguitoAperto = null;
    valutazione = null;
    docConversazione = '';
    session = newSession();
    session.apertaDaSola = !!(context && context.source === 'pagina');
    // Ogni apertura è una conversazione sua anche nel filo.
    convFilo = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
      : `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    // Ciò che ha letto la conversazione di prima non vale per questa (#530).
    try { chrome.runtime.sendMessage({ type: MSG.FILO_AIUTO_NUOVO }).catch(() => {}); } catch (_) {}
    // L'URL "iniziale" è quello al momento dell'apertura della sidebar — anche
    // se l'utente è arrivato qui da altre pagine, contano solo le azioni che
    // farà DA QUI in avanti.
    paginaNota = { url: '', titolo: '' };
    const qui = paginaOra();
    session.initialUrl = qui.url;
    segnaSessione();
    // Aperta dal tasto destro su una scheda: una riga di storia non mostrata in chat dice
    // all'agente che la richiesta parte da lì.
    if (context && context.source === 'tab') {
      const ctxTitle = context.title || qui.titolo || '';
      const ctxUrl = context.url || qui.url;
      history.push({
        role: 'user',
        kind: 'action',
        // #593 — titolo e indirizzo della scheda li scrive il sito: la nota
        // dice cosa ha fatto l'utente (quella è la voce di Filo), la scheda va
        // nella busta. Prima entravano fra virgolette dentro «(Sistema: …)»,
        // cioè nel canale che le istruzioni presentano come fidato.
        content: PROMPTS.turnoAutomaticoAiuto({
          nota: 'l\'utente ha aperto Aiuto col tasto destro sulla scheda descritta qui sotto. Aspetta la sua domanda sulla scheda',
          dati: { scheda: { titolo: ctxTitle, url: ctxUrl } },
          perCronologia: true,
        }),
      });
    }
    root = document.createElement('div');
    root.className = `sn-sidebar${inCasella() ? ' sn-sidebar-casella' : ''}`;
    global.SN_FILO_UI?.mark(root);
    // Fonte di invocazione osservabile per i test: c'è solo se aperta dal menu di una scheda.
    if (context && context.source) root.dataset.invokedFrom = context.source;
    root.innerHTML = `
      <div class="sn-sidebar-header">
        <span class="sn-sidebar-title">${I18n.t('menu_help')}</span>
        <div class="sn-sidebar-actions">
          <button class="sn-sidebar-collapse" type="button" title="Collassa">▾</button>
          <button class="sn-sidebar-close" type="button" aria-label="${I18n.t('popup_close')}" title="${I18n.t('popup_close')}">×</button>
        </div>
      </div>
      <div class="sn-sidebar-conv"></div>
      <div class="sn-sidebar-meta"></div>
      <div class="sn-sidebar-allegati" hidden></div>
      <form class="sn-sidebar-input" autocomplete="off">
        <textarea rows="1" placeholder="${appDellaPagina()?.segnaposto || 'Dimmi cosa vuoi fare sulla pagina…'}"></textarea>
        <button type="submit" aria-label="${I18n.t('popup_send')}" title="${I18n.t('popup_send')}">↵</button>
      </form>
    `;
    document.documentElement.appendChild(root);
    // #2388 — le spiegazioni al passaggio; «Spiegami di più» è una domanda nuova di questa conversazione.
    global.SN_SPIEGAZIONI?.attacca(root, { chiedi: (testo) => submit({ userMessage: testo }) });
    // Partecipa allo stacking dei popup: sopra quelli aperti prima, sotto quelli aperti dopo.
    // Con uno z-index fisso altissimo finiva sopra al modale feedback, aperto dopo di lei.
    stackEntry = Popup?.registerStack?.(root) || null;

    root.querySelector('.sn-sidebar-close').addEventListener('click', () => {
      if (!inCasella()) { close(); return; }
      if (inVolo > 0) { collapse({ ai: false }); return; }
      close();
      apri({ source: 'casella' });
    });
    root.querySelector('.sn-sidebar-collapse').addEventListener('click', () => collapse({ ai: false }));
    if (!inCasella()) makeDraggable(root.querySelector('.sn-sidebar-header'));
    const form = root.querySelector('.sn-sidebar-input');
    const ta = form.querySelector('textarea');
    // #2085 — una scheda lasciata sul campo diventa un gettone; all'invio il main ne legge la pagina.
    const G = global.SN_SCHEDE_IN_CHAT;
    gettoni = G ? G.campo(ta, G.azioni()) : null;
    try { togliRilascioScheda(); } catch (_) {}
    togliRilascioScheda = gettoni && global.SN_SCHEDA_TRASCINATA
      ? global.SN_SCHEDA_TRASCINATA.registraChat(form, (s) => !!root && !nascosto && gettoni.aggiungi(s)) : () => {};
    // Un testo lasciato nella casella lo scrive il browser: qui si conta solo da dove veniva (#1471). Le immagini le
    // allega e le conta `allega` (#1471.2): contate anche qui sarebbero un secondo rilascio, annullato.
    ta.addEventListener('drop', (e) => {
      if (!e.isTrusted || global.SN_TIPI_IMMAGINE?.inArrivo(e.dataTransfer)) return;
      let testo = '';
      try { testo = e.dataTransfer.getData('text/plain'); } catch (_) { testo = ''; }
      try { global.SN_POPUP?.conta?.(global.SN_GESTI?.rilascio(e.dataTransfer, 'chat_aiuto', !!testo)); } catch (_) {}
    });
    // Un testo incollato o trascinato nella casella l'ha scritto qualcun altro: la conversazione ha letto (#1840). La
    // regola è quella della home; senza il modulo ogni testo vale di altri, che chiede di più e mai di meno.
    let testoDiAltri = false;
    const altri = global.SN_TESTO_DI_ALTRI ? global.SN_TESTO_DI_ALTRI.crea() : { dopoInput: (_t, v) => !!v };
    ta.addEventListener('input', (e) => { testoDiAltri = altri.dopoInput(e.inputType, ta.value, testoDiAltri); });
    // Parte solo da un tasto o un clic veri: l'invio del modulo lo fa anche il codice del sito (#592.6). Con immagini
    // ancora in preparazione aspetta che siano pronte e parte con tutte (#1623.4): mai una parte sì e una no.
    const invia = () => {
      const text = ta.value.trim();
      if (!text && !allegati.immagini.length && !allegati.riferimenti.length) { aspettaInvio = false; aggiornaTasto(); return; }
      if (inPreparazione()) { aspettaInvio = true; aggiornaTasto(); return; }
      aspettaInvio = false;
      const { immagini, riferimenti } = allegati;
      const schede = gettoni ? gettoni.schede() : [];
      // Un riferimento trascinato porta il testo intero dell'elemento, che può citare altri: conta come incollato.
      if (testoDiAltri || immagini.length || riferimenti.length) {
        try {
          Promise.resolve(chrome.runtime.sendMessage({ type: MSG.FILO_AIUTO_TESTO_DI_ALTRI, immagini: !testoDiAltri && !riferimenti.length })).catch(() => {});
        } catch (_) {}
      }
      testoDiAltri = false;
      ta.value = '';
      adattaCasella(form, ta);
      if (gettoni) gettoni.svuota();
      allegati = { immagini: [], riferimenti: [] };
      disegnaAllegati();
      aggiornaTasto();
      submit({ userMessage: text, immagini, riferimenti, schede });
    };
    inviaQuandoPronte = invia;
    // Ctrl+V di un'immagine e un'immagine lasciata sul pannello entrano come quelle lasciate sulla pagina: solo dall'utente.
    ta.addEventListener('paste', (e) => {
      if (!e.isTrusted) return;
      const files = Array.from(e.clipboardData?.items || []).filter((it) => it.kind === 'file' && /^image\//i.test(it.type || ''))
        .map((it) => it.getAsFile()).filter(Boolean);
      if (!files.length) return;
      e.preventDefault();
      allega(files);
    });
    // «Incolla» del tasto destro e della cronologia degli appunti: l'evento lo manda Filo (src/content/actions.js).
    form.addEventListener('filo:paste-image', (e) => {
      if (!global.SN_FILO_UI?.veroONostro?.(e) || !e.detail?.blob) return;
      e.preventDefault();
      allega([e.detail.blob]);
    });
    const conImmagini = (e) => !!global.SN_TIPI_IMMAGINE?.inArrivo(e.dataTransfer);
    const conRiferimento = (e) => riferimentiAmmessi() && conTipoRiferimento(e.dataTransfer);
    // Sulla casella un indirizzo che non è un'immagine lo scrive il browser: il passaggio si accetta uguale.
    const daPagina = (e) => !!global.SN_INDIRIZZI_TRASCINATI?.forseImmagine(e.dataTransfer);
    for (const tipo of ['dragenter', 'dragover']) {
      root.addEventListener(tipo, (e) => {
        if (!e.isTrusted || !(conImmagini(e) || conRiferimento(e) || daPagina(e))) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = 'copy'; } catch (_) {}
      });
    }
    root.addEventListener('drop', (e) => {
      if (!e.isTrusted) return;
      // Sulla casella il rilascio lo conta già il suo ascoltatore.
      if (rilascio(e, { conta: e.target !== ta })) { e.stopPropagation(); return; }
      if (!conImmagini(e)) return;
      e.preventDefault();
      e.stopPropagation();
      let origine = '';
      try { origine = global.SN_GESTI?.origineDi(e.dataTransfer) || ''; } catch (_) { origine = ''; }
      allega(e.dataTransfer.files, { origine });
    });
    form.addEventListener('submit', (e) => e.preventDefault());
    // Mentre l'Aiuto lavora il tasto è il quadrato che lo ferma (#578.1), e Invio a casella vuota fa lo stesso; con
    // qualcosa scritto Invio manda. Fermare, come chiudere, non chiede un gesto vero: toglie lavoro, non ne aggiunge.
    const tasto = form.querySelector('button[type="submit"]');
    tasto.addEventListener('click', (e) => {
      e.preventDefault();
      if (tasto.dataset.modo === 'ferma') { if (!quadratoAppena(tasto)) fermaDallUtente(); ta.focus(); return; }
      if (tasto.dataset.modo === 'aspetta') { if (gestoVero(e)) { aspettaInvio = false; aggiornaTasto(); } ta.focus(); return; }
      if (gestoVero(e)) invia();
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!gestoVero(e)) return;
        const vuota = !ta.value.trim() && !allegati.immagini.length && !allegati.riferimenti.length;
        if (vuota && lavora()) { if (!e.repeat && !quadratoAppena(tasto)) fermaDallUtente(); return; }
        invia();
      }
    });
    aggiornaTasto();
    // Il tasto microfono: si parla, e la richiesta parte come con l'invio (o resta da correggere). Diretta, non dal
    // modulo: il suo invio non manda più niente (#592.6), e il microfono si accende già solo con un gesto vero.
    voce = global.SN_VOCE_CHAT?.collega({
      campo: ta, contenitore: form, prima: form.querySelector('button[type="submit"]'),
      invia, suStato: (s) => { if (!ta.isConnected) return; statoVoce = s; cambiato(); },
    }) || null;
    // Focus o tasto sull'input → riapri la chat. Ridotto dall'utente lo riapre solo un suo gesto sulla casella: il
    // microfono che ci scrive e ci rimette il cursore no, da qualunque icona l'abbia fermato (#1432).
    ta.addEventListener('focus', () => { if (!ridottoDallUtente) expand({ ai: false }); });
    ta.addEventListener('pointerdown', (e) => { if (e.isTrusted && collapsed) expand({ ai: false }); });
    ta.addEventListener('input', (e) => { if (collapsed && (e.isTrusted || !ridottoDallUtente)) expand({ ai: false }); });
    ta.addEventListener('input', () => adattaCasella(form, ta));
    ta.addEventListener('focus', () => adattaCasella(form, ta));
    togliAdattaCasella();
    const suRidimensiona = () => { if (ta.isConnected) adattaCasella(form, ta); };
    window.addEventListener('resize', suRidimensiona);
    togliAdattaCasella = () => window.removeEventListener('resize', suRidimensiona);

    docClickHandler = (e) => {
      if (!root || collapsed || nascosto) return;
      if (root.contains(e.target)) return;
      // In fondo alla pagina copre il foglio: toccarlo vuol dire volerlo vedere.
      if (aiPrefersOpen && !inCasella()) return;
      collapse({ ai: false });
    };
    document.addEventListener('mousedown', docClickHandler, true);

<<<<<<< 2bdded46b1
    // Aperta dalla pagina, non dall'utente: resta ridotta e non ruba il cursore.
    if (session.apertaDaSola) { collapse({ ai: false }); return; }
    ta.focus();
=======
    if (inCasella()) { root.dataset.spostata = '1'; collapsed = true; root.classList.add('sn-sidebar-casella', 'sn-sidebar-collapsed'); }
    if (!context || context.source !== 'casella') ta.focus();
>>>>>>> origin/main
    cambiato();
  }

  function expand({ ai = false } = {}) {
    if (!root || mutaInCasella()) return;
    // La scelta dell'utente vince su quella del modello: la risposta resta da aprire, e la barra la annuncia.
    if (ai && (ridottoDallUtente || nascosto)) { aiPrefersOpen = true; return; }
    collapsed = false;
    ridottoDallUtente = false;
    root.classList.remove('sn-sidebar-collapsed');
    if (ai) aiPrefersOpen = true;
    if (!nascosto) nonLetta = false;
    cambiato();
  }

  function collapse({ ai = false } = {}) {
    if (!root) return;
    collapsed = true;
    if (!ai) ridottoDallUtente = true;
    root.classList.add('sn-sidebar-collapsed');
    if (ai) aiPrefersOpen = false;
    cambiato();
  }

  // ---------- Lo stato per la barra laterale (#1432) ----------

  const CHIUSO = Object.freeze({ pannello: 'chiuso', voce: 'pronto', nonLetta: false, angolo: false });
  // Nel documento di un sito: il pannello sta nello strato, e qui c'è lo stato che lui manda.
  const facciata = { attiva: false, vivo: false, stato: CHIUSO };
  const inFacciata = () => !nelloStrato && !root && facciata.attiva;

  function stato() {
    if (inFacciata()) return { ...facciata.stato };
    const visibile = apertoQui() && !nascosto;
    return {
      pannello: !visibile ? 'chiuso' : collapsed ? 'ridotto' : 'aperto',
      voce: visibile ? statoVoce : 'pronto',
      nonLetta: apertoQui() && nonLetta,
      // Nel suo angolo in basso a destra: gli avvisi della pagina sotto gli si mettono a sinistra (#845).
      angolo: visibile && !root.dataset.spostata && !inCasella(),
    };
  }

  // Nello strato lo stato va anche alla pagina sotto: è lei che lo dice alla barra laterale e al suo menu.
  let statoDetto = '';
  function cambiato() {
    if (nelloStrato) {
      const s = { ...stato(), vivo: apertoQui() };
      const firma = JSON.stringify(s);
      if (firma !== statoDetto) { statoDetto = firma; chiediSotto('stato', s); }
    }
    if (!nelloStrato) { try { Popup?.accantoAllAiuto?.(inFacciata() && facciata.stato.angolo); } catch (_) {} }
    if (typeof ascoltaCambi !== 'function') return;
    try { ascoltaCambi(stato()); } catch (_) {}
  }

  // Lo stato del pannello nello strato, arrivato alla pagina. true se preso.
  function dalloStrato(s) {
    if (nelloStrato || root || !s || typeof s !== 'object') return false;
    facciata.stato = {
      pannello: ['chiuso', 'ridotto', 'aperto'].includes(s.pannello) ? s.pannello : 'chiuso',
      voce: typeof s.voce === 'string' && s.voce.length <= 40 ? s.voce : 'pronto',
      nonLetta: !!s.nonLetta,
      angolo: !!s.angolo,
    };
    facciata.vivo = !!s.vivo;
    if (facciata.vivo) facciata.attiva = true;
    cambiato();
    return true;
  }

  function comandoAlloStrato(d) {
    try { return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.AIUTO_ALLO_STRATO, ...d })).catch(() => null); } catch (_) { return Promise.resolve(null); }
  }

  // Lo strato non c'è più (andato via con il suo processo): la facciata torna a dire chiuso.
  function lasciaFacciata() {
    facciata.attiva = false;
    facciata.vivo = false;
    facciata.stato = CHIUSO;
    cambiato();
  }
  // Tornata dalla cache di navigazione: lo strato se n'è andato con la navigazione, il suo Aiuto con lui.
  try { window.addEventListener('pageshow', (e) => { if (e.persisted && inFacciata()) lasciaFacciata(); }); } catch (_) {}

  // L'icona Aiuto della barra: il clic fa quello che l'icona mostra, decisi dalla stessa regola.
  function passo(context) {
    const aspetto = global.SN_DISPOSIZIONE_ICONE?.aspettoAiuto?.(stato());
    const detta = aspetto ? aspetto.icona === 'mic' : (stato().pannello === 'aperto');
    if (detta && inFacciata()) {
      comandoAlloStrato({ comando: 'passo' }).then((r) => { if (!(r && r.ok)) { lasciaFacciata(); open(context); } });
      return;
    }
    if (detta && voce) { voce.premi(); return; }
    open(context);
  }

  // «Valuta» del tasto destro su un campo (#1449): il testo intero del campo e la richiesta di giudicarlo, nella
  // conversazione aperta o in una nuova.
  // Su un sito il campo resta nella pagina e l'Aiuto nello strato ne riceve il testo e un numero per ritrovarlo.
  function valuta({ campo, testo, blocchi = false } = {}) {
    const t = String(testo || '');
    if (!campo || !t.trim()) return;
    if (!nelloStrato && !root) {
      const id = global.SN_AIUTO_PAGINA?.campoValutato?.(campo);
      const dati = { invocazione: { source: 'valuta' }, valuta: { campo: id, testo: t, blocchi } };
      if (id && global.SN_RIQUADRI_SOPRA?.apri('aiuto', dati, () => valutaQui(campo, t, blocchi))) { facciata.attiva = true; return; }
    }
    valutaQui(campo, t, blocchi);
  }
  function valutaQui(campo, t, blocchi) {
    apri({ source: 'valuta' });
    if (!root) return;
    valutazione = { campo, mandato: t, blocchi };
    contaValuta('chiesta');
    submit({ valuta: t, daGesto: true });
  }
  // «Valuta» nella famiglia del correttore (#1586): richieste, risposte e correzioni, mai il testo.
  function contaValuta(esito) {
    try { Popup?.conta?.({ misura: 'riquadro', cosa: 'correttore_valuta', esito }); } catch (_) {}
  }

  // Il campo valutato sta qui, o nella pagina sotto lo strato ({ sotto: numero }): lì lo si legge e corregge chiedendo.
  const campoSotto = (c) => !!(c && typeof c === 'object' && typeof c.sotto === 'string');
  const Campo = global.SN_CAMPO_VALUTATO;
  const chiediCampo = async (c, args) => {
    const r = await chiediSotto('campo', { id: c.sotto, ...args });
    return !r || r.sparito ? { sparito: true } : r;
  };
  const campi = {
    async leggi(c) {
      if (!campoSotto(c)) return c && c.isConnected ? { testo: Campo.testo(c), aBlocchi: Campo.aBlocchi(c) } : null;
      const r = await chiediCampo(c, { cosa: 'testo' });
      return typeof r.testo === 'string' ? { testo: r.testo, aBlocchi: !!r.aBlocchi } : null;
    },
    sostituisci: async (c, prima, dopo, vicinoA) => (campoSotto(c)
      ? chiediCampo(c, { cosa: 'sostituisci', prima, dopo, vicinoA }) : Campo.sostituisci(c, prima, dopo, vicinoA)),
    // Il pezzo che una correzione aveva tolto torna fra il testo che gli era rimasto attorno (#1449.3).
    rimetti: async (c, pezzo, sx, dx, vicinoA) => (campoSotto(c)
      ? chiediCampo(c, { cosa: 'rimetti', pezzo, sx, dx, vicinoA }) : Campo.rimetti(c, pezzo, sx, dx, vicinoA)),
    segui(c, suCambio) {
      if (!campoSotto(c)) return Campo.segui(c, suCambio);
      // Il cambio lo dice la pagina col comando «campo» (dallaPagina).
      chiediCampo(c, { cosa: 'segui' });
      return () => { chiediSotto('campo', { id: c.sotto, cosa: 'lascia' }); };
    },
  };
  const Correzioni = global.SN_CORREZIONI_VALUTA.crea({
    campi, gestoVero: (e) => gestoVero(e), estratto, conta: contaValuta,
    riga: (testo) => appendActionLog(testo)?.classList.add('sn-sidebar-log-intera'),
  });

  // Il testo del campo di `v`, se il modello non ha davanti quello di adesso: la domanda dopo lo porta con sé. `sempre`:
  // si torna a un campo dopo averne valutato un altro.
  async function testoCambiato(v, sempre) {
    if (!v) return null;
    const ora = ((await campi.leggi(v.campo)) || {}).testo || '';
    return ora.trim() && (sempre || ora !== v.mandato) ? ora : null;
  }

  function estratto(testo) {
    const s = Array.from(String(testo || '').replace(/\s+/g, ' ').trim());
    return s.length > 120 ? `${s.slice(0, 119).join('')}…` : s.join('');
  }

  // Su un sito l'Aiuto si apre nello strato sopra la scheda, mai nel suo documento (#1509.3). Se lo strato non si può
  // fare si apre qui, come prima.
  function open(context) {
    if (nelloStrato || root) { apri(context); return; }
    const invocazione = context && typeof context === 'object'
      ? { source: String(context.source || ''), title: String(context.title || ''), url: String(context.url || '') }
      : null;
    if (global.SN_RIQUADRI_SOPRA?.apri('aiuto', { invocazione }, () => apri(context))) { facciata.attiva = true; return; }
    apri(context);
  }

  function isOpen() { return apertoQui() || (inFacciata() && facciata.vivo); }

  // `davvero`: anche con una risposta in arrivo (l'Aiuto spento in Preferenze).
  function chiudi(opts) {
    if (inFacciata()) { comandoAlloStrato({ comando: 'chiudi', davvero: !!(opts && opts.davvero) }); return; }
    close(opts);
  }

  // Nello strato: quello che la pagina sotto chiede al pannello.
  function dallaPagina(d) {
    if (!nelloStrato || !d || typeof d !== 'object') return;
    if (d.comando === 'passo') passo();
    else if (d.comando === 'chiudi') close({ davvero: !!d.davvero });
    else if (d.comando === 'posa') posaDelPasso(Number(d.id) || 0, d.rect || null);
    else if (d.comando === 'azione') suAzioneUtente(d);
    else if (d.comando === 'campo') Correzioni.cambiato((c) => campoSotto(c) && c.sotto === String(d.id));
  }

  // ---------- La nota del passo, nello strato (#1509.3) ----------
  // Su un sito la cornice del passo sta nella pagina, che la tiene sul bersaglio e dice qui dove sta; nota, valore
  // proposto e «Accetta» stanno qui, dove il sito non li legge e non li preme, e il pannello si scosta dal bersaglio.
  let passoQui = 0;
  let notaPasso = null;
  function mostraNotaPasso(h) {
    togliNotaPasso();
    passoQui = h.id;
    if (!nelloStrato || (!h.note && h.action !== 'fill')) return;
    const tip = document.createElement('div');
    tip.className = 'sn-highlight-tip sn-nota-del-passo';
    global.SN_FILO_UI?.mark(tip);
    tip.style.zIndex = '2147483500';
    tip.style.visibility = 'hidden';
    if (h.note) {
      const nota = document.createElement('div');
      nota.className = 'sn-highlight-note';
      nota.textContent = h.note;
      tip.appendChild(nota);
    }
    if (h.action === 'fill') {
      const valore = document.createElement('div');
      valore.className = 'sn-highlight-value';
      valore.textContent = h.value ? `«${h.value}»` : '';
      const accetta = document.createElement('button');
      accetta.type = 'button';
      accetta.className = 'sn-highlight-accept';
      accetta.textContent = '✓ Accetta';
      accetta.addEventListener('click', (e) => {
        e.preventDefault();
        if (!gestoVero(e) || accetta.disabled) return;
        accetta.disabled = true;
        chiediSotto('accetta', { id: h.id }).then((r) => {
          if (r && r.ok) { if (notaPasso && notaPasso.id === h.id) togliNotaPasso(); return; }
          if (accetta.isConnected) accetta.disabled = false;
        });
      });
      tip.append(valore, accetta);
    }
    document.documentElement.appendChild(tip);
    notaPasso = { id: h.id, el: tip };
  }
  function togliNotaPasso() {
    if (notaPasso) { try { notaPasso.el.remove(); } catch (_) {} }
    notaPasso = null;
  }
  // Sopra il bersaglio, o sotto se in alto non c'è posto; null: il bersaglio non c'è più.
  function posaDelPasso(id, rect) {
    if (!id || id !== passoQui) return;
    if (!rect) { togliNotaPasso(); return; }
    ensureNotOverTarget(rect);
    if (!notaPasso || notaPasso.id !== id) return;
    const tip = notaPasso.el;
    tip.style.maxWidth = `${Math.min(360, window.innerWidth - 16)}px`;
    const alto = tip.offsetHeight || 24;
    let top = rect.top - alto - 6;
    if (top < 4) top = rect.bottom + 6;
    tip.style.left = `${Math.max(4, rect.left)}px`;
    tip.style.top = `${top}px`;
    tip.style.visibility = '';
  }

  // ---------- Drag header ----------

  // Anche spostato, nell'angolo degli avvisi della barra (carte larghe al più 392px) il pannello sta sopra di
  // loro (--filo-avvisi-barra, #588.5); altrove resta dove l'hanno messo.
  const ANGOLO_PX = 400;
  const bassoPer = (px, left, w) => (left + w > window.innerWidth - ANGOLO_PX
    ? `max(${Math.round(px)}px, var(--filo-avvisi-barra, 0px))`
    : `${Math.round(px)}px`);

  // Drag dall'header. Mantiene l'ancoraggio al BOTTOM (la barra input resta
  // dov'è quando il pannello si collassa, anche dopo un drag manuale).
  function makeDraggable(handleEl) {
    if (!handleEl || !root) return;
    handleEl.classList.add('sn-sidebar-drag');
    let dragging = false;
    let startX = 0, startY = 0, startLeft = 0, startBottom = 0;
    handleEl.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const rect = root.getBoundingClientRect();
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      startLeft = rect.left;
      startBottom = window.innerHeight - rect.bottom;
      root.style.left = `${rect.left}px`;
      root.style.bottom = bassoPer(startBottom, rect.left, rect.width);
      root.style.right = 'auto';
      root.style.top = 'auto';
      root.dataset.spostata = '1';
      cambiato();
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const w = root.offsetWidth, h = root.offsetHeight;
      const maxLeft = Math.max(0, window.innerWidth - w);
      const maxBottom = Math.max(0, window.innerHeight - h);
      const newLeft = Math.min(maxLeft, Math.max(0, startLeft + dx));
      // muovendo il mouse in basso (dy > 0) il bottom deve diminuire.
      const newBottom = Math.min(maxBottom, Math.max(0, startBottom - dy));
      root.style.left = `${newLeft}px`;
      root.style.bottom = bassoPer(newBottom, newLeft, w);
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }

  // Sposta la sidebar di lato se copre il rettangolo: cambia solo X, il bottom resta.
  function ensureNotOverTarget(rect) {
    if (!root || !rect) return;
    const sr = root.getBoundingClientRect();
    const intersects = !(rect.right <= sr.left || rect.left >= sr.right
                       || rect.bottom <= sr.top || rect.top >= sr.bottom);
    if (!intersects) return;

    const w = root.offsetWidth;
    const margin = 16;
    const targetCenter = (rect.left + rect.right) / 2;
    const newLeft = targetCenter > window.innerWidth / 2
      ? margin
      : Math.max(0, window.innerWidth - w - margin);

    // Mantieni l'ancoraggio bottom: se è già fissato in stile inline tengo quella
    // distanza, altrimenti uso il default 16px.
    const fissato = /^(?:max\()?(-?\d+(?:\.\d+)?)px/.exec(root.style.bottom || '');
    const currentBottom = fissato ? Number(fissato[1]) : 16;
    root.style.left = `${newLeft}px`;
    root.style.right = 'auto';
    root.style.top = 'auto';
    root.style.bottom = bassoPer(currentBottom, newLeft, w);
    root.dataset.spostata = '1';
    cambiato();
  }

  // ---------- Allegati (#1623) ----------

  // Le immagini date all'Aiuto: lasciate sulla pagina o sul pannello, incollate. Il pannello sta nel documento del
  // sito: anteprime e nomi in uno Shadow DOM chiuso. Oltre il tetto si rimpiccioliscono: l'Aiuto non apre file dal
  // disco, e un percorso lo leggerebbe il sito.
  const Allegati = global.SN_CONST.ALLEGATI_CHAT;
  // Un'immagine in preparazione è un segnaposto `{ attesa: true, nome, lotto }` fra le altre (#1623.4): si vede subito,
  // e quando è pronta diventa `{ dataUrl, nome }` al suo posto.
  let allegati = { immagini: [], riferimenti: [] };
  let aspettaInvio = false;
  let inviaQuandoPronte = () => {};
  const inPreparazione = () => allegati.immagini.some((x) => x && x.attesa);
  let gettoni = null;
  let togliRilascioScheda = () => {};
  let togliAdattaCasella = () => {};

  // La richiesta si legge mentre si scrive (#256.15, #933.3): la casella cresce fino al tetto del foglio di stile, e
  // microfono e invio vanno sotto se accanto resterebbe stretta o nasconderebbe di più; a parità non si salta.
  const CASELLA_MIN_PX = 180;
  function adattaCasella(form, ta) {
    // Nascosta non si misura: larga zero, sembrerebbe stretta. Si rimisura quando torna (focus, input, resize).
    if (!form || !ta || !ta.isConnected || !ta.getClientRects().length) return;
    const prova = (sotto) => {
      form.classList.toggle('sn-sidebar-sotto', sotto);
      // Misurata senza barra: con la barra accesa la riga è più corta, e l'altezza presa così lasciava una riga vuota.
      ta.style.overflowY = 'hidden';
      Popup?.autoGrow?.(ta);
      ta.style.overflowY = '';
      const cs = getComputedStyle(ta);
      const testo = ta.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      return { stretta: testo < CASELLA_MIN_PX, nascosto: Math.max(0, ta.scrollHeight - ta.clientHeight) };
    };
    const scegli = () => {
      const era = form.classList.contains('sn-sidebar-sotto');
      const accanto = prova(false);
      if (accanto.stretta) { prova(true); return; }
      if (!accanto.nascosto) return;
      const sotto = prova(true);
      if (sotto.nascosto < accanto.nascosto) return;
      if (sotto.nascosto === accanto.nascosto && era) return;
      prova(false);
    };
    // La casella che cresce ruba spazio alla conversazione dal fondo: l'ultima risposta letta resta in vista.
    const conv = root?.querySelector('.sn-sidebar-conv');
    const inFondo = !!conv && conv.scrollHeight - conv.scrollTop - conv.clientHeight < 2;
    scegli();
    if (inFondo) conv.scrollTop = conv.scrollHeight;
  }
  // Un elemento di Filo trascinato in chat (#1331, filo_design): titolo in grassetto, contenuto in hover e per il
  // modello. Lo scrive chi trascina (src/pages/manage/manageDomande.js), e il contenuto lo dà il main (#2300).
  const conTipoRiferimento = (dt) => !!global.SN_TRASCINO_INTERNO?.porta(dt, 'riferimento');
  // Forma, tetto e testo per il modello: src/shared/riferimentiChat.js, gli stessi della home.
  const formaRiferimento = (v) => global.SN_RIFERIMENTI_CHAT.forma(v);
  // I riferimenti li scrivono solo le pagine di Filo. Lo strato è filo: ma serve sempre un sito: lì valgono come sul sito.
  function riferimentiAmmessi() {
    try { return !nelloStrato && location.protocol === 'filo:'; } catch (_) { return false; }
  }
  function aggiungiRiferimento(r) {
    if (pannelloPerAllegati() !== true) return;
    if (!allegati.riferimenti.some((x) => x.titolo === r.titolo && x.testo === r.testo)) allegati.riferimenti.push(r);
    disegnaAllegati();
    root?.querySelector('.sn-sidebar-input textarea')?.focus();
  }
  // Un riferimento lasciato sul pannello lo prende la chat, e nella casella non si versa il suo testo. Ci arriva anche
  // dal preload, che sul pannello tiene il sito all'oscuro del rilascio (src/preload/rilascio-file.js).
  function rilascio(e, { conta = true } = {}) {
    if (!e || !e.isTrusted) return false;
    // #1623.1 — un'immagine presa da una pagina porta solo indirizzo e HTML: la si scarica e si allega.
    const daPagina = !conTipoRiferimento(e.dataTransfer) && global.SN_INDIRIZZI_TRASCINATI?.forseImmagine(e.dataTransfer)
      ? global.SN_INDIRIZZI_TRASCINATI.immagine(e.dataTransfer) : null;
    if (daPagina) {
      e.preventDefault();
      if (conta) { try { global.SN_POPUP?.conta?.(global.SN_GESTI?.rilascio(e.dataTransfer, 'chat_aiuto', true)); } catch (_) {} }
      allegaDaIndirizzo(daPagina);
      return true;
    }
    // Su un sito il riferimento si ignora: chi lo trascina potrebbe essere il sito, e un testo nascosto dietro un titolo
    // arriverebbe al modello come parola dell'utente. Lì entra il suo testo, a vista nella casella.
    if (!riferimentiAmmessi() || !conTipoRiferimento(e.dataTransfer)) {
      // Un testo lasciato nella casella lo scrive il browser: qui si conta solo da dove veniva (#1471).
      if (conta && e.target?.matches?.('.sn-sidebar-input textarea')) {
        let testo = '';
        try { testo = e.dataTransfer.getData('text/plain'); } catch (_) { testo = ''; }
        try { global.SN_POPUP?.conta?.(global.SN_GESTI?.rilascio(e.dataTransfer, 'chat_aiuto', !!testo)); } catch (_) {}
      }
      return false;
    }
    e.preventDefault();
    let origine = '';
    try { origine = global.SN_GESTI?.origineDi(e.dataTransfer) || ''; } catch (_) { origine = ''; }
    const { aVista, dati } = global.SN_TRASCINO_INTERNO.arriva(e.dataTransfer, 'riferimento');
    // Un riferimento che il main non conosce l'ha scritto altri (una pagina web, un'altra app): il suo testo entra
    // nella casella a vista, come un testo qualunque, e non arriva al modello dietro un titolo.
    dati.then((v) => {
      const r = formaRiferimento(v);
      if (r) aggiungiRiferimento(r);
      else versaNellaCasella(aVista);
      if (conta) { try { global.SN_POPUP?.conta?.(global.SN_GESTI?.rilascio(origine, 'chat_aiuto', !!(r || aVista))); } catch (_) {} }
    });
    return true;
  }
  function versaNellaCasella(testo) {
    const ta = root?.querySelector('.sn-sidebar-input textarea');
    if (!ta || !testo || pannelloPerAllegati() !== true) return;
    ta.focus();
    let scritto = false;
    try { scritto = document.execCommand('insertText', false, testo); } catch (_) { scritto = false; }
    if (!scritto) {
      ta.setRangeText(testo, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  const testoRiferimenti = (riferimenti) => global.SN_RIFERIMENTI_CHAT.perIlModello(riferimenti);
  // Il gettone del riferimento: il titolo in grassetto, e il contenuto in un riquadro all'hover o al fuoco.
  function gettoneRiferimento(r) {
    const v = document.createElement('span');
    v.className = 'rif';
    v.tabIndex = 0;
    const b = document.createElement('b');
    b.textContent = r.titolo;
    const anteprima = document.createElement('span');
    anteprima.className = 'anteprima';
    anteprima.setAttribute('role', 'tooltip');
    anteprima.textContent = r.testo;
    v.append(b, anteprima);
    return v;
  }
  // Da content.js: 'sito' dove Filo è spento (il rilascio resta alla pagina), 'aiuto' con l'Aiuto spento, '' altrimenti.
  let chiusoPerche = () => 'sito';
  const chiuso = () => { try { return String(chiusoPerche() || ''); } catch (_) { return 'sito'; } };
  const ombre = new WeakMap();
  function ombraDi(el, css) {
    let o = ombre.get(el);
    if (!o) {
      o = el.attachShadow({ mode: 'closed' });
      global.SN_SUGGERIMENTO?.ombra?.(el, o);
      const stile = document.createElement('style');
      stile.textContent = css;
      o.appendChild(stile);
      ombre.set(el, o);
    }
    return o;
  }
  const CSS_ALLEGATI = `
:host { display: block; }
.riga { display: flex; flex-wrap: wrap; gap: 10px; padding: 10px 10px 2px; }
.voce { position: relative; display: inline-flex; }
img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; display: block; }
.voce.attesa {
  width: 48px; height: 48px; box-sizing: border-box; border-radius: 8px; border: 1px solid var(--sn-border);
  background: var(--sn-bg); align-items: center; justify-content: center;
}
.voce.attesa::before {
  content: ''; width: 16px; height: 16px; box-sizing: border-box; border-radius: 50%;
  border: 2px solid var(--sn-border); border-top-color: var(--sn-accent);
  animation: gira calc(0.8s * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))) linear infinite;
}
@keyframes gira { to { transform: rotate(360deg); } }
.rif {
  position: relative; display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
  padding: 4px 10px; border-radius: 8px; border: 1px solid var(--sn-border); background: var(--sn-bg); cursor: default;
  transition: border-color calc(120ms * var(--sn-motion, 1)) ease;
}
.rif:hover, .rif:focus-visible { border-color: var(--sn-accent); outline: none; }
.rif b { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rif .togli { position: static; flex: none; }
.anteprima {
  display: none; position: absolute; left: 0; bottom: calc(100% + 6px); z-index: 2;
  width: min(320px, 80vw); max-height: 260px; overflow: auto; padding: 8px 10px; border-radius: 8px;
  white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; font-weight: 400; line-height: 1.45;
  background: var(--sn-bg); color: var(--sn-fg); border: 1px solid var(--sn-border); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
}
.rif:hover .anteprima, .rif:focus-within .anteprima { display: block; }
.bolla .rif { background: transparent; }
.togli {
  all: unset; position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 12px; line-height: 1;
  background: var(--sn-fg); color: var(--sn-bg);
  transition: transform calc(120ms * var(--sn-motion, 1)) ease, background calc(120ms * var(--sn-motion, 1)) ease;
}
.togli:hover, .togli:focus-visible { transform: scale(1.12); background: var(--sn-accent); color: #fff; }
.bolla { display: flex; flex-wrap: wrap; gap: 6px; }
:host(.con-testo) .bolla { margin-bottom: 6px; }
.bolla img { width: auto; height: auto; max-width: 100%; max-height: 160px; }
`;

  function disegnaAllegati() {
    const host = root && root.querySelector('.sn-sidebar-allegati');
    if (!host) return;
    host.hidden = !allegati.immagini.length && !allegati.riferimenti.length;
    const o = ombraDi(host, CSS_ALLEGATI);
    for (const n of Array.from(o.childNodes)) if (n.localName !== 'style') n.remove();
    const riga = document.createElement('div');
    riga.className = 'riga';
    for (const r of allegati.riferimenti) {
      const v = gettoneRiferimento(r);
      const togli = document.createElement('button');
      togli.type = 'button';
      togli.className = 'togli';
      togli.textContent = '×';
      togli.title = 'Togli';
      togli.setAttribute('aria-label', 'Togli dal messaggio');
      togli.addEventListener('click', (e) => {
        if (!gestoVero(e)) return;
        allegati.riferimenti = allegati.riferimenti.filter((x) => x !== r);
        disegnaAllegati();
        root?.querySelector('.sn-sidebar-input textarea')?.focus();
      });
      v.appendChild(togli);
      riga.appendChild(v);
    }
    for (const im of allegati.immagini) {
      // Un'anteprima già disegnata resta lo stesso nodo: la riga non lampeggia a ogni immagine che arriva.
      let v = nodiImmagini.get(im);
      if (!v) {
        v = document.createElement('div');
        v.className = 'voce';
        if (im.attesa) {
          v.classList.add('attesa');
          v.setAttribute('role', 'img');
          v.setAttribute('aria-busy', 'true');
          v.setAttribute('aria-label', 'Immagine in preparazione');
          v.title = im.nome ? `Preparo ${im.nome}…` : 'Preparo l’immagine…';
        } else {
          if (im.nome) v.title = im.nome;
          const img = document.createElement('img');
          img.src = im.dataUrl;
          img.alt = im.nome || 'Immagine allegata';
          v.appendChild(img);
        }
        const togli = document.createElement('button');
        togli.type = 'button';
        togli.className = 'togli';
        togli.textContent = '×';
        togli.title = 'Togli';
        togli.setAttribute('aria-label', 'Togli dal messaggio');
        togli.addEventListener('click', (e) => {
          if (!gestoVero(e)) return;
          allegati.immagini = allegati.immagini.filter((x) => x !== im);
          disegnaAllegati();
          if (aspettaInvio && !inPreparazione()) inviaQuandoPronte();
          root?.querySelector('.sn-sidebar-input textarea')?.focus();
        });
        v.appendChild(togli);
        nodiImmagini.set(im, v);
      }
      riga.appendChild(v);
    }
    o.appendChild(riga);
  }
  const nodiImmagini = new WeakMap();

  // ---------- Immagini in preparazione (#1623.4) ----------

  function segnaposto(nome, lotto = '') {
    const s = { attesa: true, nome: String(nome || '').slice(0, 260), lotto };
    allegati.immagini.push(s);
    return s;
  }
  // Il segnaposto prende l'immagine pronta, o se ne va se non è entrata (o l'utente l'ha tolto intanto).
  function riempi(s, dataUrl) {
    const i = allegati.immagini.indexOf(s);
    if (i >= 0) {
      if (dataUrl) allegati.immagini[i] = { dataUrl, nome: s.nome };
      else allegati.immagini.splice(i, 1);
    }
    disegnaAllegati();
    if (aspettaInvio && !inPreparazione()) inviaQuandoPronte();
  }
  // I segnaposti di un lotto che arriva da fuori (il main, o la pagina sotto lo strato): ognuno lo prende la prima
  // immagine del lotto che arriva, quelli rimasti alla fine se ne vanno.
  function prendiPosto(lotto, nome) {
    const s = lotto && allegati.immagini.find((x) => x.attesa && x.lotto === lotto && !x.preso);
    if (s) { s.preso = true; if (nome) s.nome = String(nome).slice(0, 260); return s; }
    const nuovo = segnaposto(nome, lotto);
    nuovo.preso = true;
    return nuovo;
  }
  function chiudiLotto(lotto) {
    clearTimeout(scadenzeLotti.get(lotto));
    scadenzeLotti.delete(lotto);
    lottiChiusi.add(lotto);
    if (lottiChiusi.size > 200) lottiChiusi.delete(lottiChiusi.values().next().value);
    const prima = allegati.immagini.length;
    allegati.immagini = allegati.immagini.filter((x) => !(x.attesa && x.lotto === lotto && !x.preso));
    return prima - allegati.immagini.length;
  }
  // Un lotto che smette di dare notizie (la pagina sotto ha cambiato indirizzo a metà) non tiene ferma la domanda.
  const LOTTO_SILENZIO_MS = 120000;
  const scadenzeLotti = new Map();
  // Un lotto chiuso non riapre segnaposti, se un suo messaggio arriva in ritardo.
  const lottiChiusi = new Set();
  function rinnovaLotto(lotto) {
    clearTimeout(scadenzeLotti.get(lotto));
    scadenzeLotti.set(lotto, setTimeout(() => {
      const perse = chiudiLotto(lotto);
      if (!perse) return;
      disegnaAllegati();
      Popup?.showToast?.(Allegati.fraseIlleggibili(perse));
      if (aspettaInvio && !inPreparazione()) inviaQuandoPronte();
    }, LOTTO_SILENZIO_MS));
  }
  let lottiDati = 0;
  const nuovoLotto = () => `p${Date.now().toString(36)}${(lottiDati += 1)}`;

  const Immagini = global.SN_IMMAGINI_CHAT;

  // Il pannello pronto a ricevere: false dove Filo è spento, null con l'Aiuto spento (e lo si dice).
  function pannelloPerAllegati() {
    const perche = chiuso();
    if (perche === 'sito') return false;
    if (perche === 'aiuto') { Popup?.showToast?.(I18n.t('help_disabled')); return null; }
    if (!isOpen() || nascosto) open();
    else if (collapsed) expand({ ai: false });
    return true;
  }
  // Quello che non entra lo si dice, tutto in un avviso: nessun file lasciato sparisce in silenzio.
  function allegatiArrivati({ grandi = 0, rotte = 0, altri = 0, nonScaricate = 0, motivo = '' } = {}) {
    disegnaAllegati();
    const frasi = [];
    if (grandi) frasi.push(Allegati.fraseTroppoGrandi(grandi));
    if (rotte) frasi.push(Allegati.fraseIlleggibili(rotte));
    if (nonScaricate) frasi.push(Allegati.fraseNonScaricate(nonScaricate, motivo));
    if (altri) frasi.push(Allegati.fraseNonImmaginiAiuto(altri));
    if (frasi.length) Popup?.showToast?.(frasi.join(' '));
    try { root?.querySelector('.sn-sidebar-input textarea')?.focus(); } catch (_) {}
  }
  const conta = (n) => Math.max(0, Math.floor(Number(n) || 0));
  const RIFIUTO = new Set([400, 413, 415, 422]);
  function togliImmaginiDallaStoria() {
    let n = 0;
    for (const m of history) {
      if (m && Array.isArray(m.immagini) && m.immagini.length) { n += m.immagini.length; delete m.immagini; }
    }
    return n;
  }

  const contiVuoti = (altri = 0) => ({ grandi: 0, rotte: 0, altri, nonScaricate: 0, motivo: '' });

  // Ogni strada passa da qui. `voci`: [{ nome, prendi }], `prendi()` dà il Blob, o { motivo } se non si è potuto
  // scaricare. Oltre il tetto o in un formato che il modello non legge l'immagine si ridisegna.
  async function leggiVoce(v, conti) {
    let preso = null;
    try { preso = await v.prendi(); } catch (_) { preso = null; }
    if (preso && !(preso instanceof Blob)) {
      conti.nonScaricate += 1;
      conti.motivo = conti.motivo || String(preso.motivo || '');
      return '';
    }
    const dataUrl = preso && Immagini ? await Immagini.perLaChat(preso) : '';
    if (!dataUrl) conti.rotte += 1;
    return dataUrl;
  }

  // I segnaposti compaiono subito, ogni immagine prende il suo posto quando è pronta, e quello che non entra si dice
  // tutto in un avviso. Torna se l'Aiuto le ha prese (anche solo per dire perché non entrano).
  async function allegaVoci(voci, conti) {
    if (versoLoStrato()) {
      const perche = chiusoPerAllegati();
      if (perche !== true) return perche;
      const lotto = nuovoLotto();
      if (voci.length) alloStrato({ lotto, attese: voci.length });
      for (const v of voci) {
        const dataUrl = await leggiVoce(v, conti);
        if (dataUrl) alloStrato({ lotto, immagini: [{ dataUrl, nome: v.nome }] });
      }
      alloStrato({ lotto, fine: true, ...conti });
      return true;
    }
    const pronto = pannelloPerAllegati();
    if (!pronto) return pronto === null;
    const posti = voci.map((v) => [v, segnaposto(v.nome)]);
    if (posti.length) disegnaAllegati();
    for (const [v, s] of posti) {
      const dataUrl = await leggiVoce(v, conti);
      if (!root) return true;
      riempi(s, dataUrl);
    }
    allegatiArrivati(conti);
    return true;
  }

  // Tutti i file lasciati: le immagini entrano, degli altri si dice che all'Aiuto non vanno. `origine`: c'è solo per un
  // rilascio, da qualunque punto della pagina o del pannello, e lo conta qui una volta (#1471.2); l'incolla no.
  async function allega(files, { origine = '' } = {}) {
    const tutti = Array.from(files || []).filter(Boolean);
    if (!tutti.length) return false;
    const lista = tutti.filter((f) => global.SN_TIPI_IMMAGINE?.eImmagine(f));
    const conti = contiVuoti(tutti.length - lista.length);
    const buone = lista.filter((f) => f.size <= Allegati.tettoLetturaByte);
    conti.grandi = lista.length - buone.length;
    const preso = await allegaVoci(buone.map((f) => ({ nome: f.name || '', prendi: async () => f })), conti);
    if (origine) { try { global.SN_POPUP?.conta?.(global.SN_GESTI?.rilascio(String(origine), 'chat_aiuto', preso === true)); } catch (_) {} }
    return preso;
  }

  // #1623.1 — un'immagine presa da una pagina: un data: si legge qui, un indirizzo lo scarica il main per conto della
  // scheda da cui è partita.
  function allegaDaIndirizzo({ url, nome }) {
    const prendi = async () => {
      if (/^data:/i.test(url)) return Immagini?.blobDa(url) || null;
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: MSG.IMMAGINE_TRASCINATA, url }); } catch (_) { r = null; }
      if (r && r.ok && typeof r.dataUrl === 'string') return Immagini?.blobDa(r.dataUrl) || null;
      return { motivo: (r && r.motivo) || '' };
    };
    return allegaVoci([{ nome: nome || 'immagine', prendi }], contiVuoti());
  }

  // Dal main (CHAT_ALLEGA, un lotto alla volta: prima quante sono in arrivo, poi le immagini lette), o dalla pagina
  // sotto lo strato.
  async function allegaDaFuori({ lotto = '', attese = 0, fine = false, immagini = [], grandi = 0, rotte = 0, altri = 0, nonScaricate = 0, motivo = '' } = {}) {
    const buone = (Array.isArray(immagini) ? immagini : []).filter((im) => im && /^data:image\//i.test(String(im.dataUrl || '')));
    const conti = { grandi: conta(grandi), rotte: conta(rotte), altri: conta(altri), nonScaricate: conta(nonScaricate), motivo: String(motivo || '').slice(0, 200) };
    const n = Math.min(conta(attese), 200);
    const lot = typeof lotto === 'string' ? lotto.slice(0, 64) : '';
    const chiude = !!fine || !lot;
    const nome = (im) => (typeof im.nome === 'string' ? im.nome : '');
    if (!buone.length && !n && !conti.grandi && !conti.rotte && !conti.altri && !conti.nonScaricate && !(lot && fine)) return false;
    if (versoLoStrato()) {
      if (chiusoPerAllegati() !== true) return false;
      const qui = lot || nuovoLotto();
      if (n) alloStrato({ lotto: qui, attese: n });
      for (const im of buone) {
        const dataUrl = await leggiVoce({ prendi: async () => Immagini?.blobDa(im.dataUrl) || null }, conti);
        if (dataUrl) alloStrato({ lotto: qui, immagini: [{ dataUrl, nome: nome(im) }] });
      }
      if (chiude) alloStrato({ lotto: qui, fine: true, ...conti });
      return true;
    }
    if (!pannelloPerAllegati()) return false;
    if (lot && !lottiChiusi.has(lot)) rinnovaLotto(lot);
    if (n && lot && !lottiChiusi.has(lot) && !allegati.immagini.some((x) => x.lotto === lot)) for (let i = 0; i < n; i++) segnaposto('', lot);
    const posti = buone.map((im) => [im, prendiPosto(lot, nome(im))]);
    disegnaAllegati();
    for (const [im, s] of posti) {
      const dataUrl = await leggiVoce({ prendi: async () => Immagini?.blobDa(im.dataUrl) || null }, conti);
      if (!root) return true;
      riempi(s, dataUrl);
    }
    if (chiude) {
      if (lot) chiudiLotto(lot);
      allegatiArrivati(conti);
      if (aspettaInvio && !inPreparazione()) inviaQuandoPronte();
    }
    return true;
  }

  // Su un sito il pannello sta nello strato (#1509.3): le immagini si leggono qui e gli arrivano una per volta, sotto
  // il suo tetto, dopo i segnaposti; i conti di quelle che non entrano viaggiano con la fine, perché l'avviso le dica una volta.
  const versoLoStrato = () => !nelloStrato && !root && !!global.SN_RIQUADRI_SOPRA && location.protocol !== 'filo:';
  // true se il pannello le può prendere; false dove Filo è spento; con l'Aiuto spento lo si dice, e valgono prese.
  function chiusoPerAllegati() {
    const perche = chiuso();
    if (perche === 'sito') return false;
    if (perche === 'aiuto') { Popup?.showToast?.(I18n.t('help_disabled')); return null; }
    return true;
  }
  function alloStrato(dati) {
    // Senza strato il pannello si apre qui, con lo stesso lotto.
    const qui = () => {
      apri();
      Promise.resolve(allegaDaFuori(dati)).catch(() => {});
    };
    if (global.SN_RIQUADRI_SOPRA.apri('aiuto', { invocazione: null, allegati: dati }, qui)) facciata.attiva = true;
    else qui();
  }

  function immaginiNellaBolla(msg, immagini, riferimenti = []) {
    if (!msg || (!immagini.length && !riferimenti.length)) return;
    const box = document.createElement('div');
    box.className = 'sn-sidebar-msg-immagini';
    if (msg.textContent.trim()) box.classList.add('con-testo');
    const o = ombraDi(box, CSS_ALLEGATI);
    const bolla = document.createElement('div');
    bolla.className = 'bolla';
    for (const r of riferimenti) bolla.appendChild(gettoneRiferimento(r));
    for (const im of immagini) {
      const img = document.createElement('img');
      img.src = im.dataUrl;
      img.alt = im.nome || 'Immagine allegata';
      bolla.appendChild(img);
    }
    o.appendChild(bolla);
    msg.prepend(box);
  }

  function convEl() { return root && root.querySelector('.sn-sidebar-conv'); }

  // #2096 — una domanda scritta dal tasto destro di una pagina di Filo (una voce delle impostazioni): «Spiega cosa fa»
  // la manda, «Chiedi a Filo» la lascia nella casella da finire. Sui siti l'Aiuto sta nello strato: lì non serve.
  function chiediDaPagina(testo, { invia = false } = {}) {
    const t = String(testo || '').trim();
    if (!t || nelloStrato) return false;
    apri({ source: 'menu' });
    const ta = root && root.querySelector('.sn-sidebar-input textarea');
    if (!ta) return false;
    if (invia) { submit({ userMessage: t }); return true; }
    ta.value = `${t} `;
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    ta.focus();
    try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (_) {}
    return true;
  }

  // I tasti dei messaggi, una volta per conversazione a schermo: Rispondi cita nella casella dell'Aiuto.
  const azioniConv = new WeakMap();
  function azioniSu(conv) {
    const A = global.SN_AZIONI_MESSAGGIO;
    if (!conv || !A || azioniConv.has(conv)) return;
    const Md = global.SN_MARKDOWN;
    azioniConv.set(conv, A.attacca(conv, {
      messaggio: '.sn-sidebar-msg-user, .sn-sidebar-msg-assistant',
      testo: (el) => (el.classList.contains('sn-sidebar-msg-assistant') && Md && Md.testo ? Md.testo(el._scritto || '') : el._scritto || ''),
      scritto: (el) => (el.classList.contains('sn-sidebar-msg-assistant') ? el._scritto || '' : ''),
      ruolo: (el) => (el.classList.contains('sn-sidebar-msg-user') ? 'user' : 'filo'),
      rispondi: (_el, testo) => A.citaNelCampo(root && root.querySelector('.sn-sidebar-input textarea'), testo),
      riprova: (el) => (el._riprovaPronto && el._riprovaPronto() ? el._riprova : null),
    }));
  }
  // Le stesse azioni dal tasto destro, sulle pagine di Filo (sui siti il menu non legge le voci della pagina).
  function vociMessaggio(target) {
    const conv = convEl();
    const a = conv && azioniConv.get(conv);
    return a ? a.vociMenu(target) : [];
  }

  // Ogni messaggio mostrato entra nel filo come parte della riga ripiegata di questa conversazione (#974): una
  // strada nuova che risponde ci passa da sé. Errori e note dell'interfaccia no (`nelFilo: false`).
  function nelFiloAiuto(role, text, schede = []) {
    if (!convFilo || !String(text || '').trim()) return;
    // Nell'Editor la riga è del documento («nell'Editor su tesi»), come quella della chat che c'era lì prima.
    let conv = null;
    try { conv = appDellaPagina()?.conversazione?.(convFilo) || null; } catch (_) { conv = null; }
    try {
      chrome.runtime.sendMessage({
        type: MSG.FILO_CONVERSAZIONE_APP, ...(conv || { app: 'aiuto', rif: convFilo, soggetto: paginaOra().titolo }),
        messaggi: [{ role: role === 'user' ? 'user' : 'filo', text: String(text), ...(schede.length ? { schede } : {}) }],
      }).catch(() => {});
    } catch (_) {}
  }

  // Filo ha detto qualcosa che l'utente, che ha ridotto o chiuso il pannello, non vede: la barra lo annuncia (#1432).
  function rispostaArrivata() {
    if (nonLetta || !(nascosto || (collapsed && ridottoDallUtente))) return;
    nonLetta = true;
    cambiato();
  }

  // In fondo alla conversazione, o sotto la domanda di `catena` se intanto ne è arrivata un'altra (#1449.1).
  function mettiInConv(conv, el, catena) {
    let dopo = catena && catena.bolla && catena.bolla.isConnected ? catena.bolla.nextElementSibling : null;
    while (dopo && !dopo.classList.contains('sn-sidebar-msg-user')) dopo = dopo.nextElementSibling;
    conv.insertBefore(el, dopo);
    conv.scrollTop = conv.scrollHeight;
  }

  function appendChatMessage(role, text, { nelFilo = true, catena = null } = {}) {
    if (nelFilo) nelFiloAiuto(role, text);
    const conv = convEl();
    if (!conv) return null;
    if (role === 'assistant') { rispostaArrivata(); spegniSeguito(); }
    const msg = document.createElement('div');
    msg.className = `sn-sidebar-msg sn-sidebar-msg-${role}`;
    // #2096 — Copia e Rispondi al passaggio del mouse, come nella home: il testo come l'ha scritto chi parla.
    if (String(text || '').trim()) { msg.classList.add('sn-con-azioni-msg'); msg._scritto = String(text); }
    azioniSu(conv);
    // #418 — le risposte di Filo hanno la formattazione leggera di popup e chat della home;
    // il testo dell'utente resta letterale.
    if (role === 'assistant' && global.SN_MARKDOWN) {
      msg.innerHTML = global.SN_MARKDOWN.render(text);
    } else {
      msg.textContent = text;
    }
    mettiInConv(conv, msg, catena);
    if (role === 'assistant') diciRipiego();
    return msg;
  }

  // Il tasto che porta dove si toglie l'ostacolo, sotto il messaggio d'errore.
  // Dove si rimedia lo dice SN_CHAT_ERRORS, non un elenco di casi scritto qui.
  // `riprova`: il tasto che rifà il turno, dopo quello del rimedio, come nella chat della home (#2750).
  function mostraRimedio(afterEl, err, riprova = null) {
    const CE = globalThis.SN_CHAT_ERRORS;
    const pagina = CE && CE.rimedioPagina ? CE.rimedioPagina(err) : null;
    if (!afterEl || (!pagina && typeof riprova !== 'function')) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-choices';
    if (pagina) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-sidebar-choice';
      btn.textContent = pagina.label;
      if (pagina.title) btn.title = pagina.title;
      btn.addEventListener('click', (e) => {
        if (!gestoVero(e)) return;
        try { chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url: pagina.url }); } catch (_) {}
      });
      wrap.appendChild(btn);
    }
    if (typeof riprova === 'function') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-sidebar-choice sn-sidebar-riprova';
      b.textContent = I18n.t('msg_riprova');
      b.title = I18n.t('msg_riprova_hint');
      // Riprovare spende: un clic finto del sito non lo rifà.
      b.addEventListener('click', (e) => { if (gestoVero(e)) riprova(); });
      wrap.appendChild(b);
    }
    afterEl.insertAdjacentElement('afterend', wrap);
    const conv = convEl();
    if (conv) conv.scrollTop = conv.scrollHeight;
  }

  // Un turno nuovo spegne i «Riprova» di prima: rifatto dopo, quel turno arriverebbe fuori posto.
  function togliRiprova() {
    const conv = convEl();
    if (!conv) return;
    for (const el of conv.querySelectorAll('.sn-sidebar-msg-error')) { delete el._riprova; delete el._riprovaPronto; }
    for (const b of conv.querySelectorAll('.sn-sidebar-riprova')) {
      const riga = b.parentElement;
      b.remove();
      if (riga && !riga.children.length) riga.remove();
    }
  }

  // Render dei bottoni "choices" sotto un messaggio dell'assistente.
  // Click → invia il prompt come messaggio utente e disattiva tutti i bottoni
  // (un solo percorso per turno).
  // `diValuta`: la valutazione da cui nasce la risposta, a cui le sue scelte si riferiscono (#1449.1).
  function renderChoices(afterEl, choices, diValuta = null) {
    if (!afterEl || !choices || !choices.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-choices';
    const chiedeSeguito = (c) => c.prompt === globalThis.SN_CHAT_ERRORS?.CHIEDI_SEGUITO;
    choices.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-sidebar-choice';
      btn.textContent = c.label;
      btn.addEventListener('click', (e) => {
        if (!gestoVero(e) || wrap.classList.contains('sn-sidebar-choices-used')) return;
        // A turno in corso il seguito partirebbe insieme a quel turno: il tasto resta per dopo.
        if (chiedeSeguito(c) && inVolo > 0) return;
        wrap.classList.add('sn-sidebar-choices-used');
        wrap.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        submit({ userMessage: c.prompt, daScelta: true, diValuta });
      });
      wrap.appendChild(btn);
    });
    if (choices.some(chiedeSeguito)) seguitoAperto = wrap;
    afterEl.insertAdjacentElement('afterend', wrap);
    const conv = convEl();
    if (conv) conv.scrollTop = conv.scrollHeight;
  }
  function spegniSeguito() {
    if (!seguitoAperto) return;
    seguitoAperto.classList.add('sn-sidebar-choices-used');
    seguitoAperto.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    seguitoAperto = null;
  }

  // Le correzioni di «Valuta» (#1449) sotto il loro parere. Escono verso il sito, quindi passano prima dalla porta delle
  // uscite, come il testo di un «fill» (#810).
  async function mostraCorrezioni(afterEl, correzioni, catena) {
    if (!afterEl || !correzioni.length) return;
    const fermi = await Promise.all(correzioni.map((c) => campoFermato(c.dopo)));
    const frase = fermi.find(Boolean);
    if (frase) fermata(frase, catena);
    const buone = correzioni.filter((_, i) => !fermi[i]);
    if (!buone.length || !afterEl.isConnected) return;
    const mostrate = await Correzioni.mostra(afterEl, buone, catena.valutazione);
    for (let i = 0; i < mostrate; i++) contaValuta('correzione_mostrata');
    const conv = convEl();
    if (conv) conv.scrollTop = conv.scrollHeight;
  }

  // L'attesa di un passo (#578.1), con le regole della chat della home (patterns/il-filo-dell-attesa.md): niente frasi
  // inventate. Una rotella finché non c'è niente di vero; l'azione in corso la dice lei; il ragionamento vero scorre su
  // una riga sola e un clic lo apre per intero. Sempre testo, mai HTML: il ragionamento può ricopiare la pagina.
  function creaAttesa(catena) {
    const conv = convEl();
    if (!conv) return null;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-attesa';
    wrap.dataset.fase = 'attesa';
    const testa = document.createElement('button');
    testa.type = 'button';
    testa.className = 'sn-sidebar-attesa-testa';
    testa.setAttribute('aria-expanded', 'false');
    testa.setAttribute('aria-label', 'Il ragionamento');
    const rotella = document.createElement('span');
    rotella.className = 'sn-sidebar-rotella';
    rotella.setAttribute('aria-hidden', 'true');
    const riga = document.createElement('span');
    riga.className = 'sn-sidebar-attesa-riga';
    const rigaTesto = document.createElement('span');
    riga.append(rigaTesto);
    testa.append(rotella, riga);
    global.SN_MOTO.alPosto(rotella, 'reasoning', 14);
    const corpo = document.createElement('div');
    corpo.className = 'sn-sidebar-attesa-corpo';
    corpo.hidden = true;
    wrap.append(testa, corpo);
    mettiInConv(conv, wrap, catena);

    const t0 = Date.now();
    let ragionamento = '';
    let azione = '';
    let finita = false;
    const apri = (v) => {
      corpo.hidden = !v;
      testa.setAttribute('aria-expanded', v ? 'true' : 'false');
      wrap.classList.toggle('sn-sidebar-attesa-aperta', v);
      if (v) corpo.scrollTop = finita ? 0 : corpo.scrollHeight;
    };
    testa.addEventListener('click', () => { if (ragionamento) apri(corpo.hidden); });
    const disegna = () => {
      if (finita) return;
      wrap.dataset.fase = azione ? 'azione' : ragionamento ? 'pensa' : 'attesa';
      rigaTesto.textContent = azione || ragionamento.replace(/\s+/g, ' ').trim().slice(-90);
    };
    const chiudi = (fase, testo) => {
      finita = true;
      global.SN_MOTO.inCorso(testa, false);
      wrap.dataset.fase = fase;
      rigaTesto.textContent = testo;
      testa.title = ragionamento ? 'Il ragionamento' : '';
    };
    return {
      el: wrap,
      // L'azione vera che sta accadendo adesso («Leggo la pagina»), '' quando è finita.
      azione(t) { azione = String(t || ''); disegna(); },
      ragiona(pezzo, { intero = false } = {}) {
        if (finita || !pezzo) return;
        // Il ragionamento intero arriva con la risposta: i pezzi in diretta possono restare indietro.
        if (intero) { if (pezzo.length < ragionamento.length) return; ragionamento = pezzo; } else ragionamento += pezzo;
        wrap.classList.add('sn-sidebar-attesa-pensata');
        corpo.textContent = ragionamento;
        if (!corpo.hidden) corpo.scrollTop = corpo.scrollHeight;
        disegna();
      },
      // Risposta arrivata: senza ragionamento non resta niente; con, una riga chiusa che lo riapre.
      fine() {
        if (finita) return;
        if (!ragionamento) { finita = true; wrap.remove(); return; }
        apri(false);
        const s = Math.max(1, Math.round((Date.now() - t0) / 1000));
        chiudi('fatto', `Ragionamento · ${s} s`);
      },
      // Fermato dall'utente: la riga lo dice e il ragionamento a metà resta aperto, come nella home.
      ferma() {
        if (finita) return;
        chiudi('fermato', global.SN_CHAT_ERRORS.FERMATO_QUI);
        if (ragionamento) apri(true);
      },
    };
  }

  function appendActionLog(text, catena = null) {
    const conv = convEl();
    if (!conv) return null;
    const log = document.createElement('div');
    log.className = 'sn-sidebar-log';
    log.textContent = '· ' + text;
    mettiInConv(conv, log, catena);
    return log;
  }

  // ---------- Popup feedback fine-task ----------
  //
  // Render del riquadrino "Ha funzionato?" che appare in chat quando l'AI
  // dichiara conclusa la sessione (status:"done") e l'utente ha eseguito
  // almeno un'azione, solo a raccolta accesa (RACCOLTA_ACCESA in
  // pathsCollector.js, oggi spenta). Le risposte partono via SAVE_PATH.
  function renderFeedbackPrompt() {
    const conv = convEl();
    if (!conv) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-feedback';
    const q = document.createElement('div');
    q.className = 'sn-sidebar-feedback-q';
    q.textContent = 'Ha funzionato? Aiutami a migliorare:';
    wrap.appendChild(q);
    // La domanda da sola sembrava un parere privato, e invece il sì pubblica i passi dove li
    // legge chiunque: va detto qui, dove si sceglie, non solo nella pagina sulla privacy (#584).
    const nota = document.createElement('div');
    nota.className = 'sn-sidebar-feedback-nota';
    // La riga dice cosa succede, e dice il vero: dall'indirizzo e dai nomi dei
    // pulsanti Filo toglie quello che ha la forma di un dato personale, e un
    // modello guarda il resto e blocca tutto il percorso se ci riconosce una
    // persona. Prometteva «senza il tuo nome» quando quel modello, di fatto,
    // non vedeva niente di quello che stava per uscire (#584, terzo giro).
    const tutela = 'Filo toglie prima i dati personali e l’ora; se resta qualcosa che dice chi sei, non lo pubblica.';
    nota.textContent = `Rispondendo condividi i passi di questo percorso in una raccolta che chiunque può leggere. ${tutela}`;
    wrap.appendChild(nota);
    // Il riquadro sta nel documento del sito: i bottoni in uno Shadow DOM chiuso, che la pagina non trova né preme,
    // e il sì alla condivisione nel popup di Filo, che su un sito sta fuori dalla sua portata (#592.6).
    const row = document.createElement('div');
    row.className = 'sn-sidebar-feedback-row';
    const bottoni = row.attachShadow({ mode: 'closed' });
    global.SN_SUGGERIMENTO?.ombra?.(row, bottoni);
    const stile = document.createElement('style');
    stile.textContent = CSS_RISPOSTA;
    bottoni.appendChild(stile);

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'sn-sidebar-feedback-btn';
    up.textContent = '👍 Sì';
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'sn-sidebar-feedback-btn';
    down.textContent = '👎 No';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'sn-sidebar-feedback-skip';
    skip.textContent = '✕';
    skip.title = 'Salta';

    function disableAll() {
      up.disabled = true; down.disabled = true; skip.disabled = true;
    }
    function thanks() {
      const t = document.createElement('div');
      t.className = 'sn-sidebar-feedback-thanks';
      t.textContent = 'Grazie!';
      wrap.appendChild(t);
    }

    // Un no nel popup chiude la domanda: niente parte, e non si ripropone.
    async function rispondi(riuscito) {
      disableAll();
      let ok = false;
      try {
        const Ui = global.SN_CONFIRM_UI;
        ok = !!Ui && await Ui.confirm({
          title: 'Condividi questo percorso?',
          text: `Filo condivide i passi di questo percorso con chi lo userà su questo sito. ${tutela}`,
          okLabel: 'Condividi',
          cancelLabel: 'Non condividere',
        });
      } catch (_) { ok = false; }
      if (!ok) { wrap.classList.add('sn-sidebar-feedback-dismissed'); return; }
      saveCurrentPath(riuscito).catch(() => {});
      thanks();
    }
    up.addEventListener('click', (e) => { if (gestoVero(e)) rispondi(true); });
    down.addEventListener('click', (e) => { if (gestoVero(e)) rispondi(false); });
    skip.addEventListener('click', (e) => {
      if (!gestoVero(e)) return;
      // Niente save, solo dismiss visivo.
      disableAll();
      wrap.classList.add('sn-sidebar-feedback-dismissed');
    });

    bottoni.appendChild(up);
    bottoni.appendChild(down);
    bottoni.appendChild(skip);
    wrap.appendChild(row);
    conv.appendChild(wrap);
    conv.scrollTop = conv.scrollHeight;
    rispostaAperta = { up, down, skip };
  }

  let rispostaAperta = null;
  const CSS_RISPOSTA = `
.sn-sidebar-feedback-btn {
  all: unset;
  cursor: pointer;
  padding: 5px 12px;
  background: var(--sn-bg);
  color: var(--sn-fg);
  border: 1px solid var(--sn-border);
  border-radius: 999px;
  font-size: 12px;
  transition: background calc(120ms * var(--sn-motion, 1)) ease, border-color calc(120ms * var(--sn-motion, 1)) ease;
}
.sn-sidebar-feedback-btn:hover {
  background: var(--sn-accent);
  color: #fff;
  border-color: var(--sn-accent);
}
.sn-sidebar-feedback-btn:disabled { cursor: default; opacity: 0.5; }
.sn-sidebar-feedback-btn:disabled:hover {
  background: var(--sn-bg);
  color: var(--sn-fg);
  border-color: var(--sn-border);
}
.sn-sidebar-feedback-skip {
  all: unset;
  cursor: pointer;
  margin-left: auto;
  padding: 0 6px;
  color: var(--sn-muted);
  font-size: 14px;
  line-height: 1;
}
.sn-sidebar-feedback-skip:hover { color: var(--sn-fg); }
.sn-sidebar-feedback-skip:disabled { opacity: 0.5; cursor: default; }
`;

  // Per gli spec: i bottoni stanno in un root chiuso, i locator non ci arrivano. Centro per un clic vero del mouse.
  function puntoRisposta(quale) {
    const b = rispostaAperta && rispostaAperta[quale];
    if (!b || !b.isConnected) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: b.disabled, label: b.textContent };
  }

  // Se da questa pagina un percorso partirebbe davvero lo sa solo il main, ed è la stessa
  // porta che usa la raccolta: una sola, o il riquadro promette ciò che non accade (#584).
  async function percorsoRaccoglibile() {
    try {
      const r = await chrome.runtime.sendMessage({
        type: MSG.PATH_COLLECTABLE,
        payload: { url: (session && session.initialUrl) || paginaOra().url },
      });
      return !!(r && r.raccoglibile);
    } catch (_) { return false; }
  }

  async function saveCurrentPath(success) {
    if (!session) return;
    try {
      await chrome.runtime.sendMessage({
        type: MSG.SAVE_PATH,
        payload: {
          // Nessun identificativo del mittente da qui, neanche vuoto: il main allega il token
          // dell'installazione, che il server verifica (#585). Uno locale sarebbe autodichiarato.
          session: {
            rawUrl: session.initialUrl,
            rawSteps: session.executedSteps,
            rawUserMessages: session.rawUserMessages,
            success: !!success,
          },
        },
      });
    } catch (_) { /* fail silently — è telemetria best-effort */ }
  }

  function parseAssistantOutput(text, finishReason = null) {
    // Un involucro tagliato a metà (tetto, guasto) si mostra per quello che il modello aveva scritto, non come codice.
    const salvato = globalThis.SN_CHAT_ERRORS?.testoDaInvolucro?.(text, ['text'], finishReason) ?? null;
    const fallback = { display: (salvato ?? (text || '')).trim(), highlight: null, choices: [], status: 'done', collapse: false };
    if (!text) return fallback;
    try {
      const obj = globalThis.SN_CHAT_ERRORS?.involucroIntero?.(text, ['text', 'action', 'highlight', 'choices']) ?? null;
      if (!obj) return fallback;
      // Richiesta di ricerca web: scavalca il flusso normale, la processa submit() prima di
      // rendere la risposta in chat.
      if (obj.action === 'web_search' && typeof obj.query === 'string' && obj.query.trim()) {
        return { kind: 'web_search', query: obj.query.trim().slice(0, 300) };
      }
      if (obj.action === 'commenti') return { kind: 'commenti', domanda: typeof obj.domanda === 'string' ? obj.domanda.trim() : '' };
      // Output speciale: un documento dell'utente (#947.3). Anche detto come l'azione della chat della home, che
      // il modello conosce: da qui la cerca il main, col sì dato fuori dalla pagina.
      const cercaDoc = obj.action === 'documenti' ? obj
        : (obj.action === 'filo' && obj.filo && String(obj.filo.type || '').toUpperCase() === 'CERCA_DOCUMENTI' ? obj.filo : null);
      if (cercaDoc) {
        const cosa = cercaDoc.cosa ?? cercaDoc.query ?? cercaDoc.testo;
        if (typeof cosa === 'string' && cosa.trim()) {
          return {
            kind: 'documenti',
            cosa: cosa.trim().slice(0, 500),
            cartella: typeof cercaDoc.cartella === 'string' ? cercaDoc.cartella.trim().slice(0, 2000) : '',
            display: typeof obj.text === 'string' ? obj.text : '',
          };
        }
      }
      // Output speciale: comando della shell di Filo (icone della barra in alto).
      // Eseguito in autonomia, senza coinvolgere l'utente. "close" è escluso.
      if (obj.action === 'shell' && typeof obj.command === 'string') {
        const allowed = ['home', 'settings', 'apps', 'account', 'fullscreen', 'minimize', 'sidebar', 'sidebar_close', 'sidebar_lock', 'sidebar_unlock'];
        const cmd = obj.command.trim().toLowerCase();
        if (allowed.includes(cmd)) {
          return {
            kind: 'shell',
            command: cmd,
            display: typeof obj.text === 'string' ? obj.text : '',
            status: obj.status === 'continue' ? 'continue' : 'done',
          };
        }
      }
      // Non si esegue qui: passa dal registro dei livelli di sicurezza nel main (vedi submit()).
      if (obj.action === 'filo' && obj.filo && typeof obj.filo === 'object'
        && typeof obj.filo.type === 'string' && obj.filo.type.trim()) {
        return {
          kind: 'filo_action',
          filoAction: obj.filo,
          display: typeof obj.text === 'string' ? obj.text : '',
          status: obj.status === 'continue' ? 'continue' : 'done',
        };
      }
      // La esegue la pagina (src/content/aiutoPagina.js), con runPageAction(), più sotto.
      if (obj.action === 'page' && obj.page && typeof obj.page === 'object'
        && typeof obj.page.op === 'string' && Object.prototype.hasOwnProperty.call(azioniDiPagina(), obj.page.op)) {
        return {
          kind: 'page_action',
          page: obj.page,
          display: typeof obj.text === 'string' ? obj.text : '',
          status: obj.status === 'continue' ? 'continue' : 'done',
        };
      }
      const status = obj.status === 'continue' ? 'continue' : 'done';
      const collapseFlag = typeof obj.collapse === 'boolean' ? obj.collapse : null;
      let highlight = null;
      if (obj.highlight && typeof obj.highlight.selector === 'string') {
        const rawAction = obj.highlight.action;
        const action = (rawAction === 'fill' || rawAction === 'reveal' || rawAction === 'hover')
          ? rawAction : 'click';
        highlight = {
          selector: obj.highlight.selector,
          action,
          value: action === 'fill' ? (obj.highlight.value || '') : '',
          note: typeof obj.highlight.note === 'string' ? obj.highlight.note.trim() : '',
        };
      }
      let choices = [];
      if (Array.isArray(obj.choices)) {
        choices = obj.choices
          .filter((c) => c && typeof c.label === 'string' && typeof c.prompt === 'string'
            && c.label.trim() && c.prompt.trim())
          .slice(0, 5)
          .map((c) => ({ label: c.label.trim(), prompt: c.prompt.trim() }));
      }
      // Il documento da mostrare dopo una ricerca: il numero del candidato (o più d'uno, al massimo tre).
      const file = (Array.isArray(obj.file) ? obj.file : [obj.file])
        .map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
        .filter((n, i, a) => a.indexOf(n) === i).slice(0, 3);
      // Le correzioni di «Valuta» (#1449), tutte: quante ne propone il modello lo decide la lunghezza della risposta.
      const correzioni = (Array.isArray(obj.correzioni) ? obj.correzioni : [])
        .filter((c) => c && typeof c.prima === 'string' && c.prima && typeof c.dopo === 'string' && c.prima !== c.dopo)
        .map((c) => ({ prima: c.prima, dopo: c.dopo, perche: typeof c.perche === 'string' ? c.perche.trim() : '' }));
      return {
        display: typeof obj.text === 'string' ? obj.text : '',
        highlight,
        choices,
        status,
        collapse: collapseFlag,
        file,
        correzioni,
        // Le azioni sul documento dell'Editor (#1433): le applica la pagina, se ne ha uno.
        formatta: Array.isArray(obj.formatta) ? obj.formatta.slice(0, 50) : null,
      };
    } catch (_) {
      return fallback;
    }
  }

  // Le azioni tipizzate non si eseguono qui: passano da executeFiloAction nel main, che
  // consulta il registro dei livelli. La sidebar non è un canale privilegiato.

  // Etichetta breve per la riga di log in chat (cosa Filo ha fatto/sta facendo).
  function filoActionLabel(action) {
    const type = String(action && action.type || '').toUpperCase();
    if (type === 'INVIA_FEEDBACK') return 'invio feedback agli sviluppatori';
    return `azione Filo: ${type.toLowerCase().replace(/_/g, ' ')}`;
  }

  // #590 — Le aperture chieste da qui, per id: se la pagina aperta finisce più tardi su un sito
  // della lista, il main lo dice con APERTURA_FERMATA e la riga «fatto» diventa il blocco.
  const apertureSeguite = new Map();

  function rigaBloccata(label, { host, reason } = {}) {
    const quali = reason === 'lists' ? 'di pubblicità e tracciamento' : reason === 'categoria' ? 'di una categoria che hai scelto di bloccare' : 'bloccati';
    return `${label}: ${host || 'il sito'} è fra i siti ${quali}`;
  }

  // Il perché del blocco sta in fondo alla riga: va a capo invece di finire nei puntini.
  function scriviRigaBloccata(riga, label, dati) {
    if (!riga) return null;
    riga.textContent = '· ' + rigaBloccata(label, dati);
    riga.classList.add('sn-sidebar-log-intera');
    return riga;
  }

  // La notifica se ne va in pochi secondi, il bottone resta. Sta nel DOM della pagina, e un sito uscito nel
  // frattempo dalla lista si apre subito: va avanti solo per il clic dell'utente (#592.16).
  function bottoneApriComunque(dopo, { host, url } = {}) {
    if (!dopo || !/^https?:\/\//i.test(String(url || ''))) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-choices';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-sidebar-choice';
    btn.textContent = `Apri comunque ${host || url}`;
    btn.title = 'Filo ti chiede conferma nella notifica «Sito bloccato»';
    btn.addEventListener('click', (e) => {
      if (!gestoVero(e)) return;
      Promise.resolve().then(() => chrome.runtime.sendMessage({ type: MSG.APRI_COMUNQUE, url })).catch(() => {});
    });
    wrap.appendChild(btn);
    dopo.insertAdjacentElement('afterend', wrap);
    const conv = convEl();
    if (conv) conv.scrollTop = conv.scrollHeight;
  }

  // L'esito di un'azione di Filo nel diario, uguale dopo l'invio diretto e dopo la conferma.
  function scriviEsito(label, action, r) {
    const done = !!(r && r.executed);
    const o = (r && r.output) || null;
    if (!done && o && o.blocked === 'site') {
      bottoneApriComunque(scriviRigaBloccata(appendActionLog(''), label, o), o);
      return false;
    }
    const riga = appendActionLog(esitoAzione(label, done, r));
    if (done && riga && action && action._callId) {
      apertureSeguite.set(action._callId, { riga, label });
      // Il main segue l'apertura per un minuto: oltre, un avviso non arriva più.
      setTimeout(() => apertureSeguite.delete(action._callId), 60_000);
    }
    return done;
  }

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== MSG.APERTURA_FERMATA) return;
      const seguita = apertureSeguite.get(msg.callId);
      if (!seguita) return;
      apertureSeguite.delete(msg.callId);
      bottoneApriComunque(scriviRigaBloccata(seguita.riga, seguita.label, msg), msg);
    });
  } catch (_) {}

  function logFermata(frase) {
    const el = appendActionLog(frase);
    if (el) el.classList.add('sn-sidebar-log-fermata');
  }

  // Un'uscita fermata (#810): oltre alla riga, l'assistente deve saperlo, come per la ricerca fermata. Una volta
  // per domanda con un giro in più, perché lo dica; dopo resta solo nella storia, così un modello che insiste non gira.
  const NOTA_FERMATA = 'l\'azione che avevi chiesto NON è partita, è stata fermata: avrebbe portato fuori un codice, una password, '
    + 'una chiave o dati bancari letti fuori dalla conversazione, e Filo non li lascia uscire a nessun livello. Non riprovarla '
    + 'in un\'altra forma; dillo all\'utente in una riga (se vuole la fa lui a mano)';
  // Un collegamento della risposta fermato al clic: la riga, e la nota nella storia per la domanda dopo. Nessun giro in
  // più, perché l'ha chiesto l'utente e non il modello.
  const NOTA_COLLEGAMENTO = 'l\'utente ha cliccato un collegamento della tua risposta, ma non si è aperto: avrebbe portato '
    + 'fuori un codice, una password, una chiave o dati bancari letti fuori dalla conversazione, e Filo non li lascia uscire '
    + 'a nessun livello. Non riproporlo in un\'altra forma';
  const NOTA_ALTRO_DOCUMENTO = 'l\'utente ha aperto un altro documento: i messaggi di prima parlavano di quello di prima, '
    + 'il documento allegato da qui in poi è quello nuovo';
  function notaFermata(frase) {
    logFermata(frase);
    history.push({ role: 'user', content: PROMPTS.turnoAutomaticoAiuto({ nota: NOTA_COLLEGAMENTO, perCronologia: true }), kind: 'action' });
  }
  let fermataDetta = false;
  function fermata(frase, catena = null) {
    logFermata(frase);
    if (fermataDetta) {
      Insieme.metti(history, catena && catena.domanda, { role: 'user', content: PROMPTS.turnoAutomaticoAiuto({ nota: NOTA_FERMATA, perCronologia: true }), kind: 'action' });
      return;
    }
    fermataDetta = true;
    prossimoPasso({
      catena,
      userAction: `${NOTA_FERMATA}. Procedi ora con il JSON normale (highlight / choices / text / status) usando solo ciò che già sai`,
      preActionUrl: urlPrimaDelPasso(),
    }, 50, epoca);
  }

  // Quello che l'utente ha scritto qui: il main lascia uscire un codice scritto da lui (#810).
  // Il testo dietro una scelta lo scrive il modello, e una pagina ostile può dettarlo: non conta.
  function paroleUtente() {
    return history.filter((h) => h && h.kind === 'real' && !h.daScelta).map((h) => String(h.content || ''));
  }

  // La frase della porta delle uscite se il testo per un campo della pagina porterebbe fuori un segreto, se no ''.
  // Senza una risposta della porta il testo non esce (#1505): un errore vale come fermato.
  const CAMPO_SENZA_PORTA = 'non ho scritto nel campo: il controllo dei dati in uscita non ha funzionato, e senza quel controllo non lascio uscire niente';
  async function campoFermato(testo) {
    if (!String(testo || '').trim()) return '';
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.CONTROLLA_CAMPO, testo: String(testo), parole: paroleUtente() });
      if (!r || r.ok !== true) return CAMPO_SENZA_PORTA;
      return r.blocca ? String(r.frase || CAMPO_SENZA_PORTA) : '';
    } catch (_) { return CAMPO_SENZA_PORTA; }
  }

  async function runFiloAction(action, { etichetta = '' } = {}) {
    const label = etichetta || filoActionLabel(action);
    if (action && String(action.type || '').toUpperCase() === 'NAVIGA' && !action._callId) {
      action._callId = `assistente-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    }
    let res = null;
    try {
      res = await chrome.runtime.sendMessage({ type: MSG.FILO_RUN_ACTION, action, parole: paroleUtente() });
    } catch (_) {}
    if (!res || !res.ok) { appendActionLog(`${label}: non riuscita`); return false; }
    // Un segreto che sarebbe uscito: la riga dice cosa è stato fermato e da dove veniva.
    if (res.output && res.output.blocked === 'segreto') {
      fermata(res.output.frase || `${label}: fermata`);
      return false;
    }

    // Livello ≥ 2: il main non ha eseguito e manda la spiegazione per il popup; solo dopo l'OK
    // l'azione riparte, riclassificata di nuovo nel main.
    if (res.needsConfirm) {
      const Ui = global.SN_CONFIRM_UI;
      const opts = { title: 'Filo chiede conferma', text: res.describe || '', parti: res.parti, avviso: res.avviso || '' };
      // #1664 — le immagini date all'Aiuto che la segnalazione indica, in miniatura come nella chat della home: partono
      // quelle tenute, e il main le accetta solo se erano davvero arrivate al modello.
      const AS = global.SN_ALLEGATI_SEGNALAZIONE;
      const inviaFeedback = String(action.type || '').toUpperCase() === 'INVIA_FEEDBACK' && AS && AS.haAllegati(action);
      if (inviaFeedback) {
        const date = history.filter((m) => m && m.role === 'user' && Array.isArray(m.immagini)).flatMap((m) => m.immagini);
        const r = AS.richiesti(action);
        const voci = r.immagini.filter((n) => typeof date[n - 1] === 'string')
          .map((n) => ({ id: `immagine:${n}`, tipo: 'immagine', nome: `immagine ${n}`, anteprima: date[n - 1] }));
        const scartati = [...r.immagini.filter((n) => typeof date[n - 1] !== 'string').map((n) => `immagine ${n}`),
          ...r.file.map(AS.nomeDi), ...(r.schermata ? ['schermata'] : [])];
        Object.assign(opts, { allegati: voci, scartati, limiti: AS.limiti() });
      }
      let ok = false;
      try {
        ok = Ui
          ? await (res.needsConfirm >= 3 ? Ui.confirmTyped(opts) : Ui.confirm(opts))
          : global.confirm(opts.text);
      } catch (_) { ok = false; }
      if (!ok) {
        try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.FILO_CONFIRM_RIFIUTATA, action })).catch(() => {}); } catch (_) {}
        appendActionLog(`${label}: annullata`);
        return false;
      }
      let c = null;
      try {
        // Una miniatura tolta nel riquadro ha `tieni` falso; le altre partono.
        const tenute = inviaFeedback ? Object.fromEntries(opts.allegati.filter((v) => v.tieni !== false).map((v) => [v.id, v.anteprima])) : null;
        const conferma = {
          type: MSG.FILO_CONFIRM_ACTION, action, assistente: true, parole: paroleUtente(), ...(tenute ? { immaginiAiuto: tenute } : {}),
        };
        c = await chrome.runtime.sendMessage(conferma);
        // La rilettura L0 (#1403.1) ha fermato la segnalazione: il riquadro lo dice, e un secondo sì la manda.
        if (c && !c.executed && c.output && c.output.rilettura && Ui && typeof Ui.dopoRilettura === 'function'
          && await Ui.dopoRilettura(c.output.rilettura)) {
          c = await chrome.runtime.sendMessage({ ...conferma, senzaRilettura: true });
        }
      } catch (_) {}
      if (c && c.output && c.output.blocked === 'segreto') {
        fermata(c.output.frase || `${label}: fermata`);
        return false;
      }
      return scriviEsito(label, action, c);
    }

    // #590 — un blocco muto sembra un guasto: la lista dei siti bloccati si dice.
    return scriviEsito(label, action, res);
  }

  // ---------- Documenti dell'utente (#947.3) ----------
  // La ricerca la fa il main, su un sito solo dopo il sì nel popup di Filo sopra la scheda. Qui arrivano nomi,
  // cartelle coi nomi di Filo e chiavi a caso: le chiavi restano in questo mondo, nel documento del sito c'è il bottone.
  const MAX_DOCUMENTI_PER_SESSIONE = 4;
  const NOTA_DOCUMENTI = 'ho cercato fra i documenti dell\'utente come avevi chiesto; i candidati te li rimando qui sotto come '
    + 'contenuto esterno, fra le marcature. Procedi ora con il JSON normale e, se uno è quello giusto, aggiungi "file": <il suo numero>';
  let documenti = null;
  let letturaDocumenti = null;

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== MSG.AIUTO_DOCUMENTI_AVANZAMENTO || !letturaDocumenti) return;
      letturaDocumenti(Number(msg.fatti) || 0, Number(msg.totali) || 0);
    });
  } catch (_) {}

  const breve = (t, max) => { const s = String(t || ''); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };

  // La riga che dice quanti documenti nuovi sta leggendo l'indice, con «Ferma»: compare solo se la lettura c'è.
  function rigaLettura() {
    let riga = null;
    let testo = null;
    const aggiorna = (fatti, totali) => {
      if (!totali) return;
      if (!riga) {
        riga = appendActionLog('');
        if (!riga) return;
        riga.classList.add('sn-sidebar-log-intera');
        testo = document.createElement('span');
        const ferma = document.createElement('button');
        ferma.type = 'button';
        ferma.className = 'sn-sidebar-log-ferma';
        ferma.textContent = 'Ferma';
        ferma.title = 'Cerca solo fra quelli già letti';
        ferma.addEventListener('click', (e) => {
          if (!gestoVero(e)) return;
          ferma.disabled = true;
          Promise.resolve().then(() => chrome.runtime.sendMessage({ type: MSG.AIUTO_DOCUMENTI_FERMA })).catch(() => {});
        });
        riga.textContent = '· ';
        riga.append(testo, ' ', ferma);
      }
      testo.textContent = `leggo i documenti nuovi: ${Math.min(fatti, totali)} di ${totali}`;
    };
    return { aggiorna, togli: () => { if (riga) riga.remove(); } };
  }

  // La riga dice cosa cerca; finita la ricerca, la stessa riga dice com'è andata.
  async function cercaDocumenti(p) {
    const riga = appendActionLog(`cerco fra i tuoi documenti «${breve(p.cosa, 80)}»`);
    const lettura = rigaLettura();
    letturaDocumenti = lettura.aggiorna;
    let r = null;
    try {
      r = await chrome.runtime.sendMessage({ type: MSG.AIUTO_CERCA_DOCUMENTI, cosa: p.cosa, cartella: p.cartella || '' });
    } catch (_) { r = null; }
    if (letturaDocumenti === lettura.aggiorna) letturaDocumenti = null;
    lettura.togli();
    const esito = !r || !r.ok
      ? `ricerca fra i documenti ${r && r.annullata ? 'annullata' : 'non riuscita'}`
      : (r.cartellaMancante ? `cartella non trovata: ${breve(r.cartellaMancante, 80)}`
        : r.cartellaDiRete ? `cartella su un altro computer, non ci cerco: ${breve(r.cartellaDiRete, 80)}`
        : r.cartellaDatiFilo ? 'è la cartella dei file interni di Filo, dove stanno le tue chiavi: non ci cerco'
        : `${esitoDocumenti(r)} fra i tuoi documenti «${breve(p.cosa, 60)}»${r.fermata ? ', fermata da te' : ''}`);
    const fatta = riga || appendActionLog('');
    if (fatta) {
      fatta.textContent = `· ${esito}`;
      fatta.classList.add('sn-sidebar-log-intera');
    }
    return r;
  }

  function esitoDocumenti(r) {
    const n = Array.isArray(r.candidati) ? r.candidati.length : 0;
    return n ? (n === 1 ? 'uno trovato' : `${n} trovati`) : 'nessuno trovato';
  }

  // I documenti da mostrare sotto la risposta: quelli che indica col numero, fra tutte le ricerche della conversazione
  // (il main numera senza ripetere, #947.5: un numero che non c'è non diventa il bottone di un altro); se non ne indica,
  // quelli dell'ultima ricerca che nomina.
  function fileDaMostrare(parsed, dopoDocumenti) {
    const candidati = (documenti && documenti.candidati) || [];
    if (parsed.file && parsed.file.length) {
      const tutti = (documenti && documenti.perNumero) || new Map();
      return parsed.file.map((n) => tutti.get(n)).filter(Boolean);
    }
    if (!candidati.length || !dopoDocumenti) return [];
    const detto = String(parsed.display || '').toLowerCase();
    return candidati.filter((c) => c.nome && detto.includes(String(c.nome).toLowerCase())).slice(0, 3);
  }

  async function azioneFile(btn, type, c, fallita) {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type, chiave: c.chiave }); } catch (_) { r = null; }
    if (r && r.ok) return true;
    const frase = (r && r.frase) || fallita;
    btn.title = frase;
    appendActionLog(`${breve(c.nome, 60)}: ${frase}`)?.classList.add('sn-sidebar-log-intera');
    return false;
  }

  // Il tasto destro sul bottone apre il menu di Filo con queste voci (content.js, fileSotto).
  const azioniDelFile = new WeakMap();
  function fileSotto(el) {
    if (!root || !el || !root.contains(el)) return null;
    const btn = el.closest ? el.closest('.sn-sidebar-file') : null;
    return (btn && azioniDelFile.get(btn)) || null;
  }

  // Un clic lo apre col programma del sistema; trascinato, è il file vero (la pagina lo riceve come da una cartella,
  // per esempio nel campo per caricarlo); col tasto destro, anche «Mostra nella cartella».
  function bottoneFile(c) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-sidebar-file';
    btn.draggable = true;
    const icona = document.createElement('span');
    icona.className = 'sn-sidebar-file-icona';
    icona.setAttribute('aria-hidden', 'true');
    const ICONE = global.SN_ICONS;
    if (ICONE && typeof ICONE.readDocument === 'function') icona.innerHTML = ICONE.readDocument(15);
    const nome = document.createElement('span');
    nome.className = 'sn-sidebar-file-nome';
    nome.textContent = c.nome || 'Documento';
    btn.append(icona, nome);
    if (c.dove) {
      const dove = document.createElement('span');
      dove.className = 'sn-sidebar-file-dove';
      dove.textContent = c.dove;
      btn.appendChild(dove);
    }
    // Il nome lungo nel bottone finisce coi puntini: al passaggio si legge intero (#947.5).
    btn.title = `${c.nome || 'Documento'} · Apri, o trascinalo nella pagina`;
    btn.addEventListener('click', (e) => {
      if (!gestoVero(e)) return;
      azioneFile(btn, MSG.AIUTO_APRI_FILE, c, 'Il file non si è aperto');
    });
    btn.addEventListener('dragstart', (e) => {
      // Il trascinamento lo fa il sistema col file vero: quello della pagina porterebbe solo il testo del bottone.
      e.preventDefault();
      if (!gestoVero(e)) return;
      azioneFile(btn, MSG.AIUTO_TRASCINA_FILE, c, 'Non sono riuscito a prendere il file');
    });
    azioniDelFile.set(btn, [
      { label: 'Apri', fn: () => azioneFile(btn, MSG.AIUTO_APRI_FILE, c, 'Il file non si è aperto') },
      { label: 'Mostra nella cartella', fn: () => azioneFile(btn, MSG.AIUTO_MOSTRA_FILE, c, 'La cartella non si è aperta') },
    ]);
    return btn;
  }

  function mostraFile(afterEl, candidati) {
    if (!afterEl || !candidati.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'sn-sidebar-files';
    for (const c of candidati) wrap.appendChild(bottoneFile(c));
    afterEl.insertAdjacentElement('afterend', wrap);
    const conv = convEl();
    if (conv) conv.scrollTop = conv.scrollHeight;
  }

  // #3494 — un documento corretto o compilato in Filo torna alla pagina da cui veniva: qui compaiono la copia da
  // trascinare e due righe da incollare. L'invio lo fa l'utente. Nome e testo li dà il main, e al sito non arrivano.
  async function copiaDaRimandare() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.AIUTO_COPIA_PRONTA }); } catch (_) { r = null; }
    if (!r || !r.ok || !root) return;
    const msg = appendChatMessage('assistant', 'La copia è pronta: trascinala nella risposta.', { nelFilo: false });
    if (msg) mostraFile(msg, [{ nome: r.nome, chiave: r.chiave }]);
    if (r.testo) appendChatMessage('assistant', r.testo, { nelFilo: false });
  }
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.AIUTO_MOSTRA_COPIA && !nelloStrato && window === window.top && !chiuso()) open({ source: 'copia' });
    });
  } catch (_) {}

  // Un rifiuto spiegato dal main (uno stile oltre il tetto) arriva all'utente col
  // suo perché, come nel diario della chat: «non riuscita» e basta non dice cosa
  // cambiare (#592).
  function esitoAzione(label, done, r) {
    const o = r && r.output;
    // Una preferenza cambiata si dice col suo nome e il valore («Filo spento su docs.google.com», #843).
    if (done) return o && typeof o.etichetta === 'string' && o.etichetta.trim() ? o.etichetta.trim() : `${label}: fatto`;
    const perche = o && (o.rifiuto || o.invariato) && typeof o.error === 'string' ? o.error.trim() : '';
    if (perche) return `${label}: non applicata, ${perche}`;
    // Un indirizzo fermato per sicurezza dice quale (#1318): «File del computer bloccato per sicurezza: …».
    const fermato = o && typeof o.avviso === 'string' ? o.avviso.trim() : '';
    return fermato ? `${label}: non riuscita, ${fermato.charAt(0).toLowerCase()}${fermato.slice(1)}` : `${label}: non riuscita`;
  }

  // ---------- Azioni SULLA PAGINA (parità col menu tasto destro) ----------
  //
  // Le stesse azioni del menu contestuale su testo, immagini e link: le fa la pagina (src/content/aiutoPagina.js), che
  // dice com'è andata in una riga; quelle che escono passando da Filo (cercare, aprire un link) le fa da qui
  // runFiloAction, con la sua conferma e la sua porta delle uscite.
  async function runPageAction(page) {
    const r = await Pagina.azione(page);
    if (!r) { appendActionLog(`${(azioniDiPagina()[page && page.op] || {}).label || 'azione'}: non riuscita`); return false; }
    if (r.filo && r.filo.action) return runFiloAction(r.filo.action, { etichetta: String(r.filo.etichetta || '') });
    if (r.nonTrovato && session) session.nonTrovati += 1;
    if (r.riga) appendActionLog(String(r.riga));
    return !!r.ok;
  }

  // ---------- Submit / loop ----------

  function buildPayload(userMessage, userAction, esterno, letta, domanda) {
    const qui = paginaOra();
    // history per l'AI: solo {role, content}, niente metadati UI, e niente delle altre domande in volo.
    const aiHistory = Insieme.finoA(history, domanda).map(({ role, content, immagini, schede }) => ({
      ...(immagini && immagini.length
        ? { role, content: [
          { type: 'text', text: `${content}\n\n${PROMPTS.allegatiAiuto(immagini.length)}` },
          ...immagini.map((url) => ({ type: 'image_url', image_url: { url } })),
        ] }
        : { role, content }),
      ...(role === 'user' && schede && schede.length ? { schede } : {}),
    }));
    return {
      url: letta.url || qui.url,
      title: letta.titolo ?? qui.titolo,
      userMessage: userMessage || undefined,
      userAction: userAction || undefined,
      // #593 — il contenuto esterno viaggia SEPARATO dalla nota di sistema, e
      // grezzo: a imbustarlo e' il main, quando compone il messaggio. Qui non
      // si manda una busta gia' fatta, cosi' il punto in cui il testo di
      // terzi diventa prompt resta uno solo.
      esterno: esterno || undefined,
      history: aiHistory,
      screenshot: letta.screenshot || undefined,
      fotoMancante: (!letta.screenshot && letta.fotoMancante) || undefined,
      outline: letta.outline || '',
      viewport: letta.viewport || null,
      origineImmagini: letta.origineImmagini || undefined,
      commenti: letta.commenti || undefined,
    };
  }

  // Quello che si sa della pagina sotto dopo una lettura: indirizzo e titolo, per il filo e per il passo dopo.
  function ricordaPagina(letta) {
    if (!nelloStrato || !letta || typeof letta.url !== 'string' || !letta.url) return;
    paginaNota = { url: letta.url, titolo: String(letta.titolo || '') };
  }

  // Il passo che non parte resta nella cronologia con la fermata, così il modello sa a che punto era anche se l'utente
  // poi scrive altro; «Continua» sta nel documento del sito, e lo preme solo un gesto vero (#592.6).
  function fermaPassiDaSolo(nota, dati, dopoDocumenti, catena) {
    if (continuaAperto) return;
    const fermo = `Poi Filo ti ha fermato: avevi fatto ${MAX_PASSI_DA_SOLO} passi da solo di fila senza che l'utente toccasse niente, `
      + 'e il passo dopo parte solo se te lo chiede lui';
    const prima = String(nota || '').replace(/[\s.]+$/, '');
    Insieme.metti(history, catena.domanda, {
      role: 'user',
      kind: 'action',
      content: PROMPTS.turnoAutomaticoAiuto({ nota: prima ? `${prima}. ${fermo}` : fermo, dati, perCronologia: true }),
    });
    const riga = appendActionLog('', catena);
    if (!riga) return;
    riga.classList.add('sn-sidebar-log-intera', 'sn-sidebar-log-passi');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-sidebar-log-ferma';
    btn.textContent = 'Continua';
    btn.title = `Altri ${MAX_PASSI_DA_SOLO} passi`;
    btn.addEventListener('click', (e) => {
      if (!gestoVero(e) || btn.disabled) return;
      btn.disabled = true;
      if (continuaAperto === btn) continuaAperto = null;
      submit({ userAction: 'l\'utente ha chiesto di proseguire da dove ti eri fermato', preActionUrl: urlPrimaDelPasso(), daGesto: true, dopoDocumenti, catena });
    });
    riga.append(`mi sono fermato dopo ${MAX_PASSI_DA_SOLO} passi fatti da solo `, btn);
    continuaAperto = btn;
    rispostaArrivata();
    expand({ ai: true });
  }

  // submit({ userMessage }) — invio iniziale o domanda dell'utente
  // submit({ userAction }) — proseguimento automatico dopo un'azione utente
  // submit({ userAction, esterno }) — idem, quando la nota deve nominare
  //   qualcosa che viene da fuori: i risultati di una ricerca web, l'etichetta
  //   di un elemento della pagina. Quella roba NON entra nella nota (#593):
  //   viaggia qui e finisce imbustata, dichiarata dati e recintata.
  // Fermare (#578.1) e il pannello tolto dalla pagina (#1049.1) passano da qui: l'epoca cresce, i passi in coda non
  // partono, la chiamata in volo si interrompe nel main e la sua risposta, se arriva lo stesso, non si usa.
  let epoca = 0;
  const turniVivi = new Map();
  const passiInCoda = new Set();
  function lavora() { return turniVivi.size > 0 || passiInCoda.size > 0; }
  // Un turno finito, fermato o fallito lascia la sua domanda in cronologia per quelle dopo.
  function nonAspetta(v) { if (v.catena && v.catena.domanda) v.catena.domanda.aspetta = false; }
  function fermaLavoro() {
    epoca += 1;
    for (const t of passiInCoda) clearTimeout(t);
    passiInCoda.clear();
    const vivi = [...turniVivi.values()];
    turniVivi.clear();
    for (const v of vivi) {
      nonAspetta(v);
      if (v.turno) { try { chrome.runtime.sendMessage({ type: MSG.AIUTO_FERMA, turno: v.turno }).catch(() => {}); } catch (_) {} }
      try { v.attesa?.ferma(); } catch (_) {}
    }
    // Una lettura dei documenti nuovi si ferma come col suo «Ferma»: la ricerca risponde e il turno la lascia cadere.
    if (letturaDocumenti) { try { chrome.runtime.sendMessage({ type: MSG.AIUTO_DOCUMENTI_FERMA }).catch(() => {}); } catch (_) {} }
    aggiornaTasto();
  }
  // Un passo che l'Aiuto fa da solo parte poco dopo il turno che l'ha chiesto, e solo se nel frattempo nessuno l'ha fermato.
  function prossimoPasso(op, ms, mia) {
    if (mia !== epoca) return;
    const t = setTimeout(() => { passiInCoda.delete(t); submit(op); }, ms);
    passiInCoda.add(t);
    aggiornaTasto();
  }
  // Dopo un'attesa il turno prosegue solo se è ancora suo; il pannello che la pagina ha tolto chiude la sessione.
  function finito(mia) {
    if (mia !== epoca) return true;
    if (apertoQui()) return false;
    staccato();
    return true;
  }
  function staccato() {
    if (session && lavora()) session.chiusaPrima = true;
    close({ davvero: true });
  }
  function fermaDallUtente() {
    if (!lavora()) return;
    if (session) { session.esito = 'chiusa_prima'; segnaSessione(); }
    fermaLavoro();
    appendActionLog(global.SN_CHAT_ERRORS.FERMATO_PRIMA)?.classList.add('sn-sidebar-log-fermato');
    // Il modello lo ritrova alla domanda dopo: quello che si era fermato non lo riprende da solo.
    history.push({ role: 'user', kind: 'action', content: PROMPTS.turnoAutomaticoAiuto({ nota: NOTA_FERMATO, perCronologia: true }) });
    try { root.querySelector('.sn-sidebar-input textarea')?.focus(); } catch (_) {}
  }
  const NOTA_FERMATO = 'l\'utente ha fermato il lavoro prima della risposta: i passi rimasti non sono partiti. Non riprenderli se non te lo chiede lui';
  // Il quadrato compare sotto il dito che ha appena mandato: il secondo colpo di un doppio clic non lo preme.
  const quadratoAppena = (b) => Date.now() - Number((b && b.dataset.comparso) || 0) < global.SN_CONST.PAUSA_QUADRATO_MS;
  function aggiornaTasto() {
    const b = root && root.querySelector('.sn-sidebar-input button[type="submit"]');
    if (!b) return;
    const modo = lavora() ? 'ferma' : aspettaInvio ? 'aspetta' : 'invia';
    if (b.dataset.modo === modo) return;
    b.dataset.modo = modo;
    if (modo === 'ferma') {
      b.dataset.comparso = String(Date.now());
      b.style.setProperty('--sn-pausa-quadrato', `${global.SN_CONST.PAUSA_QUADRATO_MS}ms`);
    }
    b.textContent = modo === 'invia' ? '↵' : '';
    const nome = { ferma: 'Ferma', aspetta: 'Parte appena le immagini sono pronte' }[modo];
    b.setAttribute('aria-label', nome || 'Invia');
    b.title = modo === 'aspetta' ? `${nome}: clic per annullare` : nome || I18n.t('popup_send');
  }
  // Il tasto destro sul quadrato e sull'attesa che lavora: «Ferma», subito, come nella home (letto da content.js).
  function vociAttesa(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!el || !root || !root.contains(el) || !lavora()) return [];
    const attesa = el.closest('.sn-sidebar-attesa');
    const quadrato = el.closest('.sn-sidebar-input button[type="submit"]');
    if (!quadrato && !(attesa && !['fatto', 'fermato'].includes(attesa.dataset.fase))) return [];
    return [{ type: 'item', label: 'Ferma', onClick: () => fermaDallUtente() }];
  }
  global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
  if (!global.SN_VOCI_PAGINA.includes(vociAttesa)) global.SN_VOCI_PAGINA.push(vociAttesa);
  if (!global.SN_VOCI_PAGINA.includes(vociMessaggio)) global.SN_VOCI_PAGINA.push(vociMessaggio);
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || !msg.turno || ![MSG.AIUTO_RAGIONAMENTO, MSG.AIUTO_COMMENTI_AVANZAMENTO].includes(msg.type)) return;
      for (const v of turniVivi.values()) {
        if (v.turno !== msg.turno) continue;
        if (msg.type === MSG.AIUTO_RAGIONAMENTO) v.attesa?.ragiona(String(msg.testo || ''));
        else v.attesa?.azione(rigaCommenti(msg));
      }
    });
  } catch (_) {}
  const numero = (n) => globalThis.SN_NUMERI.cifra(Number(n) || 0);
  function rigaCommenti({ raccolti, dichiarati, riassunto }) {
    if (riassunto) return `Riassumo ${numero(raccolti)} commenti`;
    if (!raccolti) return 'Raccolgo i commenti';
    return `Raccolgo i commenti: ${numero(raccolti)}${dichiarati > raccolti ? ` di ${numero(dichiarati)}` : ''}`;
  }
  // Tutti i commenti della pagina (#3063), raccolti dal main. → { riga, nota, commenti } per chi guarda e per il modello.
  async function tuttiICommenti(domanda, vivo) {
    if (session && session.commentiCount >= MAX_COMMENTI_PER_SESSIONE) {
      return {
        riga: `tutti i commenti: già chiesti ${MAX_COMMENTI_PER_SESSIONE} volte in questa conversazione`,
        nota: 'limite di raccolte dei commenti raggiunto per questa conversazione: rispondi con quello che hai già letto.',
      };
    }
    if (session) session.commentiCount += 1;
    vivo.turno = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    vivo.attesa?.azione(rigaCommenti({}));
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.AIUTO_COMMENTI, turno: vivo.turno, domanda }); } catch (_) {}
    vivo.turno = '';
    if (r?.ok) {
      return {
        riga: r.raccolti ? (r.raccolti === 1 ? 'letto 1 commento' : `letti ${numero(r.raccolti)} commenti`) : 'letto il testo della pagina fino in fondo',
        nota: `ho raccolto i commenti della pagina che avevi chiesto: te li rimando qui sotto come contenuto esterno, fra le marcature. ${r.nota}`,
        commenti: r.commenti,
      };
    }
    const perche = String(r?.dettaglio || 'qualcosa non ha risposto');
    return {
      riga: `commenti non raccolti: ${perche}`,
      nota: `la raccolta di tutti i commenti che avevi chiesto non è riuscita (${perche}): dillo all'utente e rispondi solo con quelli già caricati, senza inventarne.`,
    };
  }

  // Chiudere a metà di un turno nasconde il pannello invece di buttare la risposta; i passi che l'Aiuto farebbe da
  // solo, chiuso, non partono. Un pannello che la pagina ha tolto è chiuso anche per loro (#1049.1).
  async function submit(op = {}) {
    if (root && !apertoQui()) { staccato(); return; }
    if (!root || (nascosto && !op.userMessage)) { aggiornaTasto(); return; }
    const mia = epoca;
    const chiave = {};
    const vivo = { turno: '', attesa: null };
    turniVivi.set(chiave, vivo);
    inVolo += 1;
    aggiornaTasto();
    try { await turno(op, mia, vivo); } finally {
      inVolo -= 1;
      turniVivi.delete(chiave);
      nonAspetta(vivo);
      aggiornaTasto();
      segnaSessione();
      // Chiuso mentre pensava e niente da leggere: allora era chiuso davvero.
      if (nascosto && !inVolo && !nonLetta) close({ davvero: true });
    }
  }

  // `ripeti`: il «Riprova» di un turno fallito, il cui messaggio è già a schermo e in cronologia. `diValuta`: la
  // valutazione a cui si riferisce una scelta. `diPrima`: la catena del turno che questo prosegue.
  async function turno({ userMessage: scritto = '', immagini = [], riferimenti = [], schede = [], userAction = '', esterno = null, preActionUrl = '', daScelta = false, dopoDocumenti = false, daGesto = false, valuta = '', ripeti = false, diValuta = null, catena: diPrima = null } = {}, mia = epoca, vivo = {}) {
    if (!root) return;
    // Dalla domanda all'ultimo passo che ne nasce: il campo valutato, la voce in cronologia, la bolla (#1449.1). Con due
    // domande in volo ognuna risponde al suo posto e scrive nel suo campo.
    const altroCampo = !!diValuta && !(valutazione && diValuta.campo === valutazione.campo);
    if (altroCampo) valutazione = diValuta;
    const catena = diPrima || { valutazione, domanda: null, bolla: null };
    vivo.catena = catena;
    const opTurno = { userMessage: scritto, immagini, riferimenti, schede, userAction, esterno, preActionUrl, daScelta, dopoDocumenti, valuta, catena };
    togliRiprova();
    const passo = (op, ms) => prossimoPasso({ ...op, catena }, ms, mia);
    const ricorda = (voce) => Insieme.metti(history, catena.domanda, voce);
    // Le sole immagini, senza testo, sono un messaggio dell'utente come un altro. Un riferimento trascinato arriva
    // al modello col suo contenuto; nella bolla resta il titolo.
    const userMessage = [scritto || (immagini.length ? PROMPTS.soloAllegatiAiuto() : ''), testoRiferimenti(riferimenti)].filter(Boolean).join('\n\n');
    // Il contatore lo azzera solo un gesto vero: scrivere, una scelta, il clic sul passo indicato, «Continua».
    if (userMessage || daGesto) {
      passiDaSolo = 0;
      if (continuaAperto) { continuaAperto.disabled = true; continuaAperto = null; }
      spegniSeguito();
    } else if (++passiDaSolo > MAX_PASSI_DA_SOLO) {
      if (session) session.esito = 'tetto_passi';
      fermaPassiDaSolo(userAction, esterno, dopoDocumenti, catena);
      return;
    } else if (session) {
      session.passiDaSolo += 1;
    }
    if (session) session.esito = null;
    const wasCollapsed = collapsed;
    // Si espande solo se l'utente ha scritto: sui proseguimenti automatici il box non deve
    // riaprirsi mentre il modello elabora.
    if (userMessage || valuta) expand({ ai: false });

    // «Valuta» (#1449): il testo del campo, o quello cambiato da allora che una domanda dopo porta con sé.
    // Con la valutazione ancora in volo il testo non è nella cronologia di questa domanda, e va ripetuto.
    const inAttesa = !!catena.valutazione?.domanda?.aspetta;
    const testoCampo = ripeti ? null : valuta || (userMessage ? await testoCambiato(catena.valutazione, altroCampo || inAttesa) : null);
    if (finito(mia)) return;
    if (testoCampo !== null && !valuta) {
      const era = catena.valutazione;
      catena.valutazione = { ...era, mandato: testoCampo };
      if (valutazione === era) valutazione = catena.valutazione;
    }
    // Nell'Editor il documento viaggia intero fino al tetto (#1475), e il main lo accetta solo da una pagina di Filo.
    // Aperto un altro documento a metà conversazione, il modello lo sa prima della domanda nuova.
    const appPagina = appDellaPagina();
    // Una domanda arrivata mentre un documento lungo finisce di caricarsi lo aspetta: senza, Filo direbbe «fatto» a vuoto.
    if (appPagina?.pronta) { await appPagina.pronta(); if (finito(mia)) return; }
    let letto = null;
    try { letto = appPagina ? appPagina.documento() : null; } catch (_) { letto = null; }
    if (letto && letto.id) {
      if (docConversazione && letto.id !== docConversazione) {
        ricorda({ role: 'user', kind: 'action', content: PROMPTS.turnoAutomaticoAiuto({ nota: NOTA_ALTRO_DOCUMENTO, perCronologia: true }) });
      }
      docConversazione = letto.id;
    }
    if ((userMessage || valuta) && !ripeti) {
      fermataDetta = false;
      const bolla = valuta ? I18n.t('help_valuta_richiesta', estratto(valuta)) : scritto;
      // «Continua» chiede il seguito con parole di Filo, non dell'utente: niente bolla sua (#1302).
      const seguito = daScelta && scritto === globalThis.SN_CHAT_ERRORS?.CHIEDI_SEGUITO;
      if (!seguito) {
        const elBolla = appendChatMessage('user', bolla, { nelFilo: false });
        catena.bolla = elBolla;
        if (elBolla && schede.length && !valuta) global.SN_SCHEDE_IN_CHAT?.nellaBolla(elBolla, bolla, schede, global.SN_SCHEDE_IN_CHAT.azioni());
        immaginiNellaBolla(elBolla, immagini, riferimenti);
        // Nel filo le immagini non si salvano, ma il messaggio c'è e dice quante erano.
        nelFiloAiuto('user', [Allegati.testoNelFilo(bolla, immagini.length), ...riferimenti.map((r) => `Riferimento: ${r.titolo}`)].filter(Boolean).join('\n'), valuta ? [] : schede);
      }
      // Il messaggio entra in cronologia prima della richiesta, anche col testo del campo di «Valuta»: la richiesta lo
      // compone da lì, con le immagini, come ai turni dopo (#1717.1). Le immagini restano per i passi fatti da solo.
      catena.domanda = {
        role: 'user', kind: 'real', aspetta: true,
        content: testoCampo === null ? userMessage : PROMPTS.richiestaValuta({ testo: testoCampo, domanda: userMessage, blocchi: catena.valutazione.blocchi }),
        ...(daScelta ? { daScelta: true } : {}),
        ...(immagini.length ? { immagini: immagini.map((im) => im.dataUrl) } : {}),
        // Le schede lasciate restano col turno: i messaggi dopo ne riportano la pagina, come nella home (#2085).
        ...(schede.length && testoCampo === null ? { schede } : {}),
      };
      history.push(catena.domanda);
      if (testoCampo !== null) catena.valutazione.domanda = catena.domanda;
      // Salva il messaggio raw per il "judge" lato server (vedi pathsCollector).
      // Niente userAction qui: quelli sono note di sistema, non input dell'utente.
      if (session && scritto) session.rawUserMessages.push(scritto);
      if (collapsed && inCasella()) expand({ ai: false });
    }
    if (testoCampo !== null) {
      const tetto = global.SN_CONST.VALUTA_MAX_CARATTERI;
      if (testoCampo.length > tetto) {
        appendActionLog(I18n.t('help_valuta_lungo', tetto.toLocaleString('it-IT', { useGrouping: true })), catena)?.classList.add('sn-sidebar-log-intera');
      }
    }

    const attesa = creaAttesa(catena);
    vivo.attesa = attesa;
    let assistantEl = null;

    // Sui proseguimenti automatici si aspetta la pagina aggiornata prima dello screenshot:
    // senza, l'AI vede quella vecchia e chiede di ripetere il click.
    attesa?.azione('Leggo la pagina');
    const letta = (await Pagina.leggi({ attendi: !!userAction, daUrl: preActionUrl || '', origine: !!userMessage }).catch(() => null)) || {};
    if (finito(mia)) return;
    attesa?.azione('');
    ricordaPagina(letta);
    const payload = buildPayload(userMessage, userAction, esterno, letta, catena.domanda);
    if (catena.valutazione) payload.valuta = true;
    // Il documento va già intero, coi segni dei suoi campi: il testo della pagina sarebbe lo stesso pagato due volte.
    if (letto && letto.tipo === 'word') delete payload.commenti;
    // #2085 — le schede lasciate nel messaggio: le legge il main, con la cornice delle pagine lette.
    if (schede.length && userMessage) payload.schede = schede;
    const conDocumento = () => {
      if (letto) {
        payload.documento = {
          titolo: letto.titolo, testo: letto.testo, avviso: letto.avviso || '',
          ...(letto.selezione ? { selezione: letto.selezione, selezioneTagliata: !!letto.selezioneTagliata } : {}),
          // #1435 — un file di codice ha il suo prompt (prompts.js, fileCodiceAiuto).
          ...(letto.tipo === 'codice' ? { tipo: 'codice', lingua: String(letto.lingua || '').slice(0, 40) } : {}),
          // #3494 — un documento Word o LibreOffice (promptsAiutoEditor.js, documentoWordAiuto).
          ...(letto.tipo === 'word' ? { tipo: 'word', cambiato: !!letto.cambiato } : {}),
        };
      }
    };
    conDocumento();

    // Il turno ha un nome che il main riconosce: gli manda il ragionamento in diretta e lo interrompe al quadrato.
    vivo.turno = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    try {
      const chiedi = () => chrome.runtime.sendMessage({
        type: MSG.AI_REQUEST,
        action: ACTIONS.HELP,
        payload,
        turno: vivo.turno,
        diceRipiego: true,
        conSeguito: true,
        // Un passo che l'Aiuto fa da solo è un giro della stessa richiesta, come i giri di strumenti della chat (#969).
        // «Valuta» è una richiesta dell'utente come un messaggio scritto.
        ...(userMessage || valuta ? {} : { parteDiUnUso: true }),
      });
      let res = await chiedi();
      if (finito(mia)) return;
      // Un modello dalla finestra più stretta rifiuta il documento intero: si rimanda più corto, e lo si dice sotto.
      for (let giro = 0; giro < 3 && letto && !res?.ok; giro++) {
        let corto = null;
        try { corto = appPagina.documento(letto, res, JSON.stringify({ ...payload, screenshot: undefined }).length); } catch (_) { corto = null; }
        if (!corto) break;
        letto = corto;
        conDocumento();
        res = await chiedi();
        if (finito(mia)) return;
      }
      vivo.turno = '';
      if (typeof res?.ragionamento === 'string') attesa?.ragiona(res.ragionamento, { intero: true });
      // Col suo codice: senza, la frase già scritta per l'utente («serve un
      // invito») diventava «qualcosa è andato storto» (#663).
      if (!res?.ok) {
        const CE = globalThis.SN_CHAT_ERRORS;
        throw CE ? CE.fromResponse(res, I18n.t('err_provider_failed'))
          : new Error(res?.error || I18n.t('err_provider_failed'));
      }
      // Risposta pagata coi crediti di Filo perché OpenRouter ha rifiutato la chiave (#662): la
      // riga della chat, una volta per serie, non a ogni passo che l'agente fa da solo.
      // Sotto la risposta, come in chat: la scrive il prossimo messaggio di Filo (o la fine del turno).
      if (res.keyFallback && res.keyFallback.line) {
        // La riga è già nella conversazione, o la scrive questo turno: l'avviso non la ripete.
        if (!ripiegoDetto) ripiegoDaDire = res.keyFallback.line;
        Popup?.ripiegoMostrato?.(convEl());
        ripiegoDetto = true;
      } else {
        ripiegoDetto = false;
      }
      const parsed = parseAssistantOutput(res.text, res.finishReason);
      // Una ricerca chiesta dal modello è un turno a metà: il seguito lo dice il turno dopo.
      if (session) {
        session.esito = parsed.status === 'done' && !['web_search', 'documenti', 'commenti'].includes(parsed.kind) ? 'fatto' : null;
        session.dopoPasso = false;
      }

      // L'AI ha chiesto una ricerca: si esegue e si rilancia un turno coi risultati come nota
      // di sistema, così l'AI può produrre il JSON normale.
      if (parsed.kind === 'web_search') {
        if (session && session.webSearchCount >= MAX_WEB_SEARCHES_PER_SESSION) {
          attesa?.fine();
          appendActionLog('ricerca web: limite raggiunto, ignorata', catena);
          try { Popup?.conta?.({ misura: 'ricerca-web-tetto' }); } catch (_) {}
          passo({
            userAction: 'limite di ricerche web raggiunto per questa sessione. Rispondi ora con il JSON normale usando solo ciò che già sai (pagina, llms.txt, percorsi noti).',
            preActionUrl: urlPrimaDelPasso(),
          }, 50);
          return;
        }
        if (session) session.webSearchCount += 1;
        // #593 — I RISULTATI NON SONO UNA NOTA DI FILO.
        //
        // Titolo, indirizzo e riassunto di ogni risultato li scrive chi
        // possiede quella pagina. Finivano impastati in una stringa che il
        // prompt rendeva come «(Sistema: …)», cioè col timbro di Filo: bastava
        // comparire fra i primi risultati per dare ordini all'agente, e senza
        // nemmeno una chiave (il ripiego di ricerca è pubblico). Adesso la
        // nota dice soltanto che la ricerca è stata fatta — quella è la voce
        // di Filo — e i risultati viaggiano a parte, per essere imbustati.
        let ricercaWeb = null;
        let esitoVuoto = '';
        attesa?.azione('Cerco sul web');
        try {
          const r = await chrome.runtime.sendMessage({ type: MSG.WEB_SEARCH, query: parsed.query, parole: paroleUtente() });
          if (finito(mia)) return;
          attesa?.fine();
          // #810 — la domanda avrebbe portato fuori un segreto: la ricerca non parte, e né la
          // riga né la nota ripetono la domanda.
          if (r && r.blocked === 'segreto') {
            logFermata(r.frase || 'non ho fatto la ricerca');
            esitoVuoto = 'la ricerca web che avevi chiesto NON è partita: la domanda conteneva un codice, una password, una chiave o dati bancari letti fuori dalla conversazione, e Filo non li lascia uscire a nessun livello. Non riprovarla in altra forma; dillo all\'utente in una riga (se vuole la fa lui a mano)';
          } else {
            appendActionLog(`ricerca web${r?.ok ? '' : ' non riuscita'}: "${parsed.query}"`, catena);
          }
          if (r?.ok && Array.isArray(r.results) && r.results.length) {
            ricercaWeb = { query: parsed.query, provider: r.provider || '', results: r.results };
          } else if (!esitoVuoto) {
            esitoVuoto = r?.ok
              ? 'la ricerca web che avevi chiesto non ha dato nessun risultato'
              : `ricerca web che avevi chiesto: ${PROMPTS.ricercaWebNonRiuscita(r?.reason || r?.error)}`;
          }
        } catch (_) {
          if (finito(mia)) return;
          attesa?.fine();
          esitoVuoto = 'la ricerca web che avevi chiesto è fallita per un errore di rete';
        }
        const note = ricercaWeb
          ? 'ho eseguito la ricerca web che avevi chiesto; i risultati te li rimando qui sotto come contenuto esterno, fra le marcature. Procedi ora con il JSON normale (highlight / choices / text / status)'
          : `${esitoVuoto}. Procedi ora con il JSON normale (highlight / choices / text / status) usando solo ciò che già sai`;
        // Mostra anche un placeholder assistant così l'utente vede che è
        // successo qualcosa (altrimenti la chat sembra "saltare un turno").
        // La query la scrive il modello, spesso ricopiando la pagina: anche qui
        // niente a capo e niente marcature.
        ricorda({ role: 'assistant', content: `(ho richiesto una ricerca web: "${Esterno.perCanaleSistema(parsed.query)}")` });
        passo({
          userAction: note,
          esterno: ricercaWeb ? { ricercaWeb } : null,
          preActionUrl: urlPrimaDelPasso(),
        }, 50);
        return;
      }

      if (parsed.kind === 'commenti') {
        const r = await tuttiICommenti(parsed.domanda, vivo);
        if (finito(mia)) return;
        attesa?.fine();
        appendActionLog(r.riga);
        history.push({ role: 'assistant', content: '(ho chiesto di raccogliere tutti i commenti della pagina)' });
        passo({
          userAction: `${r.nota} Procedi ora con il JSON normale (highlight / choices / text / status)`,
          esterno: r.commenti ? { commenti: r.commenti } : null,
          preActionUrl: urlPrimaDelPasso(),
        }, 50);
        return;
      }

      // Caso speciale: un documento dell'utente (#947.3). La ricerca la fa il main; il turno dopo il modello ha i
      // candidati e ne indica uno col numero.
      if (parsed.kind === 'documenti') {
        attesa?.fine();
        if (parsed.display) {
          appendChatMessage('assistant', parsed.display, { catena });
          ricorda({ role: 'assistant', content: parsed.display });
        }
        ricorda({ role: 'assistant', content: `(ho chiesto di cercare fra i documenti dell'utente: "${Esterno.perCanaleSistema(parsed.cosa)}")` });
        if (session && session.documentiCount >= MAX_DOCUMENTI_PER_SESSIONE) {
          appendActionLog('ricerca fra i documenti: limite raggiunto, ignorata');
          passo({
            userAction: 'limite di ricerche fra i documenti raggiunto per questa conversazione. Rispondi ora con il JSON normale usando solo ciò che già sai',
            preActionUrl: urlPrimaDelPasso(),
          }, 50);
          return;
        }
        if (session) session.documentiCount += 1;
        const r = await cercaDocumenti(parsed);
        if (finito(mia)) return;
        if (!r || !r.ok) {
          // Rifiutata dalla persona: l'ha fermato lei prima che finisse; non riuscita: un errore.
          if (session) session.esito = r && r.annullata ? 'chiusa_prima' : 'errore';
          if (r && r.annullata) {
            ricorda({
              role: 'user',
              kind: 'action',
              content: PROMPTS.turnoAutomaticoAiuto({ nota: 'l\'utente non ha dato l\'OK alla ricerca fra i suoi documenti: non riproporla se non te la richiede lui', perCronologia: true }),
            });
          }
          expand({ ai: true });
          diciRipiego();
          return;
        }
        if (session) session.documentiLetti += 1;
        const perNumero = (documenti && documenti.perNumero) || new Map();
        const nuovi = Array.isArray(r.candidati) ? r.candidati : [];
        for (const c of nuovi) if (c && Number.isInteger(c.n)) perNumero.set(c.n, c);
        documenti = { cercato: r.cercato, candidati: nuovi, perNumero };
        // Il main rimette i candidati interi; questi, senza chiavi, sono quelli che la cronologia ricorda.
        const perCronologia = {
          cercato: r.cercato,
          risultati: documenti.candidati.map(({ chiave, ...c }) => c),
          indice: r.indice || null,
          fermata: !!r.fermata,
          cartellaMancante: r.cartellaMancante || '',
          cartellaDiRete: r.cartellaDiRete || '',
        };
        passo({ userAction: NOTA_DOCUMENTI, esterno: { documenti: perCronologia }, preActionUrl: urlPrimaDelPasso(), dopoDocumenti: true }, 50);
        return;
      }

      // I bottoni della barra vivono nella shell, non nella pagina: l'utente non potrebbe
      // cliccarli, quindi li eseguiamo noi.
      if (parsed.kind === 'shell') {
        attesa?.fine();
        const human = {
          home: 'home', settings: 'impostazioni', apps: 'app',
          account: 'account', fullscreen: 'schermo intero', minimize: 'riduci a icona',
        }[parsed.command] || parsed.command;
        let okShell = false;
        try {
          const r = await chrome.runtime.sendMessage({ type: MSG.SHELL_ACTION, command: parsed.command, assistente: true });
          okShell = !!(r && r.ok);
        } catch (_) {}
        appendActionLog(okShell ? `comando Filo: ${human}` : `comando Filo non riuscito: ${human}`);
        if (okShell && session) {
          session.executedSteps.push({ selector: `shell:${parsed.command}`, action: 'shell', retracted: false });
        }
        if (parsed.display) {
          appendChatMessage('assistant', parsed.display, { catena });
          ricorda({ role: 'assistant', content: parsed.display });
        }
        // Le azioni shell non cambiano il DOM che l'agente vede, o sostituiscono la pagina: si
        // prosegue solo su status «continue» e solo se la pagina non è cambiata.
        if (parsed.status === 'continue' && okShell && parsed.command !== 'home') {
          const note = `ho eseguito il comando Filo "${parsed.command}". Valuta lo stato e prosegui, oppure chiudi con status:"done".`;
          passo({ userAction: note, preActionUrl: urlPrimaDelPasso() }, 200);
        } else {
          expand({ ai: true });
        }
        diciRipiego();
        return;
      }

      if (parsed.kind === 'filo_action') {
        attesa?.fine();
        if (parsed.display) {
          appendChatMessage('assistant', parsed.display, { catena });
          ricorda({ role: 'assistant', content: parsed.display });
        }
        await runFiloAction(parsed.filoAction);
        expand({ ai: true });
        diciRipiego();
        return;
      }

      if (parsed.kind === 'page_action') {
        attesa?.fine();
        if (parsed.display) {
          appendChatMessage('assistant', parsed.display, { catena });
          ricorda({ role: 'assistant', content: parsed.display });
        }
        const ok = await runPageAction(parsed.page);
        // Se l'agente vuole concatenare passi (status:"continue") e l'azione è
        // andata a buon fine, prosegue con una nota di sistema; altrimenti chiude.
        if (parsed.status === 'continue' && ok && !(azioniDiPagina()[parsed.page.op] || {}).chiude) {
          const note = `ho eseguito l'azione di pagina "${parsed.page.op}". Valuta lo stato e prosegui, oppure chiudi con status:"done".`;
          passo({ userAction: note, preActionUrl: urlPrimaDelPasso() }, 200);
        } else {
          expand({ ai: true });
        }
        diciRipiego();
        return;
      }

      attesa?.fine();
      // Nell'Editor il modello cambia la formattazione del documento: la fa la pagina, col suo punto di ripristino e
      // l'«Annulla», anche a pannello chiuso a metà turno: è la modifica chiesta, non un segno sulla pagina.
      // Era chiesta per il documento letto alla partenza: se nel frattempo ne è aperto un altro, quello non si tocca.
      const conFormati = !!(appPagina && typeof appPagina.applica === 'function' && parsed.formatta && parsed.formatta.length);
      let toccati = 0;
      if (conFormati) {
<<<<<<< 2bdded46b1
        try { toccati = appPagina.applica(parsed.formatta, (letto && letto.id) || ''); } catch (_) { toccati = 0; }
        if (toccati === null) parsed.display = `Nel frattempo hai aperto un altro documento: la modifica era per «${(letto && letto.titolo) || 'il documento di prima'}», e non l'ho fatta. Tornaci e chiedimelo di nuovo.`;
        // Un'app con strumenti suoi dice lei cosa non le è riuscito, tutto o in parte.
        else if (typeof appPagina.nonFatto === 'function' && appPagina.nonFatto()) parsed.display = [toccati ? parsed.display : '', appPagina.nonFatto()].filter(Boolean).join('\n\n');
=======
        try { toccati = await appPagina.applica(parsed.formatta, (letto && letto.id) || ''); } catch (_) { toccati = 0; }
        if (typeof toccati === 'string') { parsed.display = toccati; toccati = 0; } else if (toccati === null) parsed.display = `Nel frattempo hai aperto un altro documento: la modifica era per «${(letto && letto.titolo) || 'il documento di prima'}», e non l'ho fatta. Tornaci e chiedimelo di nuovo.`;
>>>>>>> origin/main
        else if (!toccati && parsed.formatta.some((a) => a && a.op === 'sostituisci')) parsed.display = 'Non ho cambiato il file: il pezzo da sostituire non c\'è più com\'era, o c\'è più di una volta. Chiedimelo di nuovo.';
        else if (!toccati && parsed.formatta.some((a) => a && a.op === 'riscrivi')) parsed.display = 'Non ho cambiato il testo: la parte selezionata non è più com\'era. Selezionala di nuovo e chiedimelo.';
        else if (!toccati) parsed.display = 'Non ho trovato testo a cui applicare la formattazione.';
        else if (!parsed.display) parsed.display = 'Fatto.';
      }
      // Per i contatori (#1465), come contava la chat dell'Editor che c'era prima.
      if (appPagina && typeof appPagina.conta === 'function' && letto && toccati !== null) {
        const conta = (campi) => { try { appPagina.conta({ oltreTetto: !!letto.tagliato, ...campi }); } catch (_) {} };
        if (scritto && scritto === globalThis.SN_CHAT_ERRORS?.CHIEDI_SEGUITO) conta({ continua: true });
        conta(!conFormati ? { formati: 0 } : toccati ? { formati: toccati } : { nonTrovato: true });
      }
      // Se il modello non ha messo testo ma c'è solo un highlight di routine,
      // mostriamo comunque una riga discreta in chat (es. "→ passo successivo")
      // così l'utente sa che la chat ha avuto una risposta, anche se silenziosa.
      const daMostrare = fileDaMostrare(parsed, dopoDocumenti);
      // Fermata al tetto di lunghezza (#1097.3): la riga sotto lo dice, e «Continua» chiede il seguito come nelle altre chat.
      const interrotta = globalThis.SN_CHAT_ERRORS?.rispostaInterrotta?.(res.finishReason);
      // Fermata prima che il testo cominciasse: la bolla resta sospesa e la riga sotto dice perché (#1302).
      // Il seguito di una risposta fermata dentro un blocco di codice lo riapre, o si leggerebbe come testo (#1302).
      if (parsed.display && scritto && scritto === globalThis.SN_CHAT_ERRORS?.CHIEDI_SEGUITO) {
        const prima = [...history].reverse().find((m) => m && m.role === 'assistant');
        parsed.display = globalThis.SN_CHAT_ERRORS.seguitoNelRecinto(prima ? String(prima.content || '') : '', parsed.display);
      }
      const displayText = parsed.display || (parsed.highlight ? '→ passo evidenziato sulla pagina' : (daMostrare.length ? 'Eccolo:' : (interrotta ? '…' : '(risposta vuota)')));
      assistantEl = appendChatMessage('assistant', displayText, { nelFilo: !!parsed.display, catena });
      // Quanta parte di un documento troppo lungo ha letto, sotto la risposta (#1475).
      if (letto && letto.tagliato && letto.nota) appendActionLog(letto.nota, catena);
      if (interrotta) appendActionLog(interrotta, catena);
      if (interrotta && !(parsed.choices && parsed.choices.length)) {
        parsed.choices = [{ label: 'Continua', prompt: globalThis.SN_CHAT_ERRORS.CHIEDI_SEGUITO }];
      }

      if (userAction && !userMessage) {
        ricorda({
          role: 'user',
          // Stessa funzione che compone il messaggio in partenza (#593): qui
          // cambia solo la coda, perché la cronologia non deve ripetere a ogni
          // turno l'invito a valutare screenshot e outline.
          content: PROMPTS.turnoAutomaticoAiuto({ nota: userAction, dati: esterno, perCronologia: true }),
          kind: 'action',
        });
      }
      // Con delle correzioni il modello deve ritrovare nei turni dopo quali ha proposto: gli torna la sua risposta intera.
      const conCorrezioni = !!(catena.valutazione && parsed.correzioni && parsed.correzioni.length);
      if (valuta) contaValuta(conCorrezioni ? 'con_correzioni' : 'senza_correzioni');
      // Fermata prima del testo: al «Continua» il modello ritrova la nota, non un turno vuoto che un host rifiuta.
      ricorda({ role: 'assistant', content: conCorrezioni ?res.text : (parsed.display || res.text || interrotta) });

      if (parsed.choices && parsed.choices.length) {
        renderChoices(assistantEl, parsed.choices, catena.valutazione);
      }
      // Dopo le scelte: inserito subito sotto il messaggio, il documento resta sopra di loro.
      mostraFile(assistantEl, daMostrare);
      // Le correzioni stanno subito sotto il parere, sopra documento e scelte.
      if (conCorrezioni) await mostraCorrezioni(assistantEl, parsed.correzioni, catena);

      // Il tooltip usa SOLO highlight.note, non il testo della chat, per non duplicare il
      // messaggio; per i fill il riquadro resta comunque (valore + Accetta).
      evidenziato = null;
      togliNotaPasso();
      passoQui = 0;
      await Pagina.pulisci({}).catch(() => null);
      if (finito(mia)) return;
      // Chiuso dall'utente, la pagina non si tocca: della risposta resta il testo da aprire.
      if (parsed.highlight && !nascosto) {
        const act = parsed.highlight.action;
        if (act === 'reveal' || act === 'hover') {
          // Eseguita da noi, senza l'utente: validazione e whitelist stanno in
          // Highlight.autoAction, nella pagina.
          const result = (await Pagina.auto({ selector: parsed.highlight.selector, act }).catch(() => null))
            || { ok: false, reason: 'pagina non raggiungibile', etichetta: '' };
          const targetLabel = String(result.etichetta || '');
          if (result.ok) {
            if (session) session.executedSteps.push({
              selector: parsed.highlight.selector,
              action: act,
              retracted: false,
            });
            const msg = act === 'reveal'
              ? (targetLabel ? `sezione aperta: ${targetLabel}` : 'sezione aperta')
              : (targetLabel ? `menu aperto su ${targetLabel}` : 'menu aperto');
            appendActionLog(msg, catena);
            if (parsed.status === 'continue') {
              // #593 — l'etichetta la scrive il sito e il selettore lo propone
              // il modello leggendo il sito: nessuno dei due è una frase di
              // Filo, quindi nessuno dei due entra nel canale «(Sistema: …)».
              // La nota dice cosa ha fatto Filo; l'elemento va nella busta.
              const aiNote = act === 'reveal'
                ? 'ho eseguito reveal sull\'elemento qui sotto: la sezione è ora aperta. Outline e screenshot sono aggiornati'
                : 'ho eseguito hover sull\'elemento qui sotto: il menu è ora aperto. Outline e screenshot sono aggiornati';
              passo({
                userAction: aiNote,
                esterno: { elementoPagina: { etichetta: targetLabel, selettore: parsed.highlight.selector } },
                preActionUrl: urlPrimaDelPasso(),
              }, 150);
            }
          } else {
            // Reveal rifiutato dalla whitelist o bersaglio mancante:
            // si chiede all'AI di correggersi senza toccare la pagina.
            const aiNote = act === 'reveal'
              ? `reveal rifiutato (motivo: ${result.reason}). L'elemento non è un disclosure sicuro (details/aria-expanded+aria-controls non-link non-submit). Usa "click" con highlight per chiedere conferma all'utente, oppure scegli un altro target.`
              : `hover non eseguibile (motivo: ${result.reason}). Selector non trovato o azione fallita.`;
            appendActionLog(act === 'reveal' ? 'reveal rifiutato' : 'hover fallito', catena);
            if (session && result.reason === 'selector-not-found') session.nonTrovati += 1;
            if (parsed.status === 'continue') {
              passo({ userAction: aiNote, preActionUrl: urlPrimaDelPasso() }, 50);
            }
          }
        } else {
          // Il testo proposto per un campo esce verso il sito: prima passa dalla porta delle uscite (#810).
          const fermo = act === 'fill' ? await campoFermato(parsed.highlight.value) : '';
          if (finito(mia)) return;
          if (fermo) {
            fermata(fermo, catena);
            parsed.highlight = null;
          } else {
            // Il gesto dell'utente sul passo torna con il suo id: uno vecchio, dopo un passo nuovo, non conta.
            const h = { ...parsed.highlight, id: ++passiIndicati, segui: parsed.status === 'continue' };
            evidenziato = h.segui ? h : null;
            mostraNotaPasso(h);
            const mostrato = await Pagina.evidenzia({
              id: h.id, selector: h.selector, note: h.note || '', action: h.action, value: h.value, segui: h.segui,
            }).catch(() => null);
            if (!(mostrato && mostrato.ok) && passoQui === h.id) { togliNotaPasso(); passoQui = 0; }
            if (mostrato && mostrato.ok === false && session) session.nonTrovati += 1;
          }
        }
      }

      // Collapse: se l'AI ha deciso vale il suo valore; altrimenti le choices vanno cliccate e
      // la chat resta aperta, un highlight silenzioso collassa, negli altri casi resta aperta.
      const isAutoHighlight = !!(parsed.highlight
        && (parsed.highlight.action === 'reveal' || parsed.highlight.action === 'hover'));
      let shouldCollapse;
      if (parsed.collapse !== null) shouldCollapse = parsed.collapse;
      else if (parsed.choices && parsed.choices.length) shouldCollapse = false;
      else if (isAutoHighlight) shouldCollapse = collapsed; // mantieni stato: il turno successivo decide
      else shouldCollapse = !!parsed.highlight;

      if (shouldCollapse) collapse({ ai: true });
      else expand({ ai: true });

      const meta = root.querySelector('.sn-sidebar-meta');
      if (meta) {
        const eur = res.costEur ? ` • ${globalThis.SN_NUMERI.euro(res.costEur, 4)}` : '';
        const prov = res.provider ? ` • ${res.provider}` : '';
        meta.textContent = `${I18n.t('popup_model')}: ${res.model}${prov}${eur}`;
      }

      // Popup feedback 👍/👎 a fine task: solo se l'AI dice "done", c'è almeno
      // un'azione realmente eseguita, e non l'abbiamo già mostrato nella sessione.
      if (parsed.status === 'done'
          && session && !session.feedbackShown
          && session.executedSteps.length > 0) {
        session.feedbackShown = true;
        // …e solo se da qui partirebbe davvero qualcosa. Da un server di prova,
        // dall'intranet, dal disco di rete e dalle pagine interne di Filo non
        // si raccoglie niente (#584, sesto giro), e a raccolta spenta da
        // nessuna parte (#897): chiedere lì vuol dire promettere una
        // condivisione che non avviene. La domanda la fa il processo
        // principale, con la stessa porta che usa la raccolta.
        if (await percorsoRaccoglibile()) {
          // Chat sempre aperta quando chiediamo feedback (l'utente deve vederlo).
          expand({ ai: true });
          renderFeedbackPrompt();
        }
      }
    } catch (err) {
      // Fermato o staccato nel frattempo: l'errore è quasi sempre l'interruzione stessa, e non è di nessuno.
      if (finito(mia)) return;
      if (session) { session.esito = 'errore'; session.dopoPasso = false; }
      attesa?.fine();
      const raw = err?.message || String(err);
      // #360 — la chat non è un log: «fetch failed» non dice niente all'utente. Stessa
      // traduzione della chat della home e di quella dei mazzi.
      const CE = globalThis.SN_CHAT_ERRORS;
      const errText = /context invalidated/i.test(raw)
        ? 'L\'estensione è stata ricaricata. Aggiorna la pagina (F5) per ricollegare la sidebar.'
        : (CE ? CE.sentence(err) : raw);
      assistantEl = appendChatMessage('assistant', errText, { nelFilo: false, catena });
      assistantEl.classList.add('sn-sidebar-msg-error');
      // La bolla d'errore la legge chi ha chiesto: si conta il tipo, mai la frase (#1461).
      try { global.SN_POPUP?.conta?.({ misura: 'errore-modello', code: String((err && (err.code || err.errorCode)) || ''), status: Number(err && err.status) || 0 }); } catch (_) {}
      // La frase nomina la pagina dove si rimedia; da un sito qualunque
      // l'utente non sa come arrivarci, quindi la strada sta qui sotto (#663). Accanto, «Riprova» (#2750): rifà lo
      // stesso turno, finché dopo l'errore non è successo altro. Dopo un'estensione ricaricata rifarlo non serve.
      const lunghezza = Insieme.lunga(history, catena.domanda);
      const errEl = assistantEl;
      if (!/context invalidated/i.test(raw)) {
        errEl._riprovaPronto = () => errEl.isConnected && !inVolo && Insieme.lunga(history, catena.domanda) === lunghezza;
        errEl._riprova = () => {
          if (!errEl._riprovaPronto()) return;
          const riga = errEl.nextElementSibling && errEl.nextElementSibling.classList.contains('sn-sidebar-choices') ? errEl.nextElementSibling : null;
          errEl.remove();
          if (riga) riga.remove();
          submit({ ...opTurno, daGesto: true, ripeti: true });
        };
      }
      mostraRimedio(assistantEl, err, errEl._riprova);
      // Rifiutata una richiesta con immagini in cronologia: restando, ogni domanda dopo fallirebbe uguale.
      if (RIFIUTO.has(Number(err && err.status))) {
        const tolte = togliImmaginiDallaStoria();
        if (tolte) Popup?.showToast?.(Allegati.fraseImmaginiTolte(tolte));
      }
      // In caso d'errore, se l'utente aveva la chat collassata e questo è
      // un proseguimento automatico, ripristina lo stato precedente.
      if (wasCollapsed && !userMessage) collapse({ ai: false });
    }
  }

  // L'utente ha eseguito l'azione che l'AI aveva indicato (click sul target o accept di un fill): lo dice la pagina,
  // col nome dell'elemento e l'indirizzo di prima del clic, e la cornice l'ha già tolta. Si chiede il passo successivo.
  let passiIndicati = 0;
  let evidenziato = null;
  function suAzioneUtente(ev) {
    const highlight = evidenziato;
    if (!root || !highlight || !ev || Number(ev.id) !== highlight.id) return;
    evidenziato = null;
    togliNotaPasso();
    passoQui = 0;
    const label = String(ev.etichetta || '');
    let logText, aiNote;
    if (highlight.action === 'fill') {
      logText = label ? `testo inserito in ${label}` : 'testo inserito';
      aiNote = 'l\'utente ha accettato il suggerimento di fill e il testo è stato inserito nel campo qui sotto';
    } else {
      logText = label ? `click su ${label}` : 'click eseguito';
      // #593 — il nome dell'elemento lo scrive il sito: va nella busta, non
      // nella nota. Prima entrava fra parentesi dentro «(Sistema: …)».
      aiNote = 'l\'utente ha cliccato sull\'elemento che avevi indicato, descritto qui sotto';
    }
    if (session) { session.passiCliccati += 1; session.dopoPasso = true; segnaSessione(); }
    // Telemetria: niente value, anche per un fill — il contenuto dei campi può essere sensibile.
    if (session) session.executedSteps.push({
      selector: highlight.selector,
      action: highlight.action,
      retracted: false,
    });
    appendActionLog(logText);
    // URL catturato PRIMA del click, così la pagina vede il cambio di route e aspetta quella nuova prima della foto.
    submit({
      userAction: aiNote,
      esterno: { elementoPagina: { etichetta: label, selettore: highlight.selector } },
      preActionUrl: String(ev.daUrl || ''),
      daGesto: true,
    });
  }

  global.SN_SIDEBAR = {
    open, close: chiudi, isOpen, ensureNotOverTarget, paroleUtente, notaFermata, fileSotto, passo, stato, allega, allegaDaFuori, valuta, rilascio,
    suCambio: (fn) => { ascoltaCambi = typeof fn === 'function' ? fn : null; },
    // Un'immagine lasciata dove la pagina non la vuole è dell'Aiuto, salvo dove Filo è spento.
    accoglieRilascio: () => chiuso() !== 'sito',
    contiene: (n) => !!(root && n && root.contains(n)),
    suChiusura: (fn) => { if (typeof fn === 'function') chiusoPerche = fn; },
    dalloStrato, dallaPagina, chiediDaPagina,
  };
  // Hook di test: esercita il ponte azioni-Filo (popup di conferma + dispatch)
  // senza dover passare dal modello. Stesso pattern di window.__filoDashActions.
  const P = () => global.SN_AIUTO_PAGINA;
  global.__filoSidebarTest = {
    runFiloAction, filoActionLabel,
    // Le parole dell'utente che una conferma rimanda al main, come __filoDashActions.scriveUtente (#810).
    scriveUtente: (testo) => { history.push({ role: 'user', content: String(testo || ''), kind: 'real' }); },
    runPageAction, parseAssistantOutput,
    resolveImageEl: (p) => P().resolveImageEl(p),
    resolveLinkEl: (p) => P().resolveLinkEl(p),
    resolveActionText: (p) => P().resolveActionText(p),
    // Il riquadrino «Ha funzionato?»: da lì il percorso finisce in una raccolta
    // che legge chiunque, quindi quello che c'è scritto è una promessa (#584).
    // `renderFeedbackPrompt` lo disegna e basta; chi decide se chiedere è
    // `percorsoRaccoglibile`, ed è quella la porta che vale.
    renderFeedbackPrompt, percorsoRaccoglibile, puntoRisposta,
    // Le anteprime stanno in un'ombra chiusa: cosa c'è nella casella, e dove sta la × di una per un clic vero.
    allegati: () => allegati.immagini.filter((im) => !im.attesa).map((im) => ({ nome: im.nome, byte: im.dataUrl.length })),
    inPreparazione: () => allegati.immagini.filter((im) => im.attesa).length,
    riferimenti: () => allegati.riferimenti.map((r) => ({ titolo: r.titolo, testo: r.testo })),
    // Il gettone i-esimo nella casella: dove sta, e se il riquadro col contenuto è aperto (all'hover o al fuoco).
    gettoneRiferimento: (i) => {
      const host = root && root.querySelector('.sn-sidebar-allegati');
      const o = host && ombre.get(host);
      const v = o && o.querySelectorAll('.rif')[i];
      if (!v) return null;
      const r = v.getBoundingClientRect();
      const a = v.querySelector('.anteprima');
      return { x: r.x + 12, y: r.y + r.height / 2, aperta: getComputedStyle(a).display !== 'none', testo: a.textContent, grassetto: getComputedStyle(v.querySelector('b')).fontWeight };
    },
    riferimentiNelleBolle: () => Array.from(root ? root.querySelectorAll('.sn-sidebar-msg-user') : [])
      .map((m) => { const box = m.querySelector('.sn-sidebar-msg-immagini'); const o = box && ombre.get(box); return o ? Array.from(o.querySelectorAll('.rif b')).map((b) => b.textContent) : []; }),
    puntoTogli: (i) => {
      const host = root && root.querySelector('.sn-sidebar-allegati');
      const o = host && ombre.get(host);
      const b = o && o.querySelectorAll('.togli')[i];
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    immaginiNelleBolle: () => Array.from(root ? root.querySelectorAll('.sn-sidebar-msg-user') : [])
      .map((m) => { const box = m.querySelector('.sn-sidebar-msg-immagini'); const o = box && ombre.get(box); return o ? o.querySelectorAll('img').length : 0; }),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
