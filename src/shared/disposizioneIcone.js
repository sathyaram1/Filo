// Dove sta ogni icona: nella barra laterale (in alto, in basso) o solo nel suo «+» (#4318), nella fila contestuale del
// tasto destro e nel suo «Altro…», una per contesto (#1434). Solo dati e funzioni pure: la scrive il main.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

(function (global) {
  'use strict';

  // Le zone della barra: sopra e sotto il vuoto, e ciò che sta solo nell'elenco del «+». `primary` (la riga del tasto
  // destro di prima) vive solo nei salvati vecchi: migra() la versa nella barra.
  const ZONE = Object.freeze(['bar', 'basso', 'secondary']);
  const IN_VISTA = Object.freeze(['bar', 'basso']);

  // ── L'elenco unico delle azioni del tasto destro (#2555) ────────────────────────────────────────────────────────────
  // Ogni azione è un verbo: nome breve (quello della riga del nome), icona, il verbo per le frasi, il tasto singolo a
  // menu aperto e le parole con cui un'etichetta scritta lo nomina (le voci date come testo dalle pagine di Filo).
  // Ogni menu si costruisce da qui. Un verbo nuovo del tasto destro entra qui con la sua icona: la sentinella
  // (tests/unit/azioniDelMenu.test.mjs) vuole icona e nome, icone diverse e tasti diversi nello stesso menu.
  const v = (nome, icona, tasto, verbo, parole = []) => Object.freeze({ nome, icona, tasto, verbo, parole: Object.freeze(parole) });
  const VERBI = Object.freeze({
    copy: v('Copia', 'copy', 'c', 'copiare', ['copia']),
    cut: v('Taglia', 'cut', 'x', 'tagliare', ['taglia']),
    paste: v('Incolla', 'clipboard', 'v', 'incollare', ['incolla']),
    search: v('Cerca', 'search', 'f', 'cercare', ['cerca']),
    translate: v('Traduci', 'translate', 't', 'tradurre', ['traduci']),
    readAloud: v('Leggi', 'readAloud', 'l', 'leggere ad alta voce', ['leggi', 'ascolta']),
    dictate: v('Detta', 'mic', 'd', 'dettare', ['detta', 'parla']),
    edit: v('Modifica', 'pencil', 'e', 'modificare', ['modifica', 'correggi', 'cambia', 'scrivi']),
    valuta: v('Valuta', 'checklist', 'r', 'valutare', ['valuta']),
    correggiTutti: v('Correggi tutto', 'checkAll', 'a', 'correggere', []),
    controlla: v('Controlla', 'readDocument', 't', 'controllare', ['controlla']),
    annullaCorrezione: v('Annulla', 'undoCorrection', 'z', 'annullare la correzione'),
    bold: v('Grassetto', 'bold', 'b', 'mettere in grassetto'),
    italic: v('Corsivo', 'italic', 'i', 'mettere in corsivo'),
    underline: v('Sottolinea', 'underline', 'u', 'sottolineare', ['sottolinea']),
    link: v('Collega', 'link', 'k', 'collegare', ['collega']),
    highlight: v('Evidenzia', 'highlight', 'g', 'evidenziare', ['evidenzia']),
    strike: v('Barrato', 'strike', 'w', 'barrare', ['barra']),
    clear: v('Togli stile', 'eraser', 'y', 'togliere la formattazione'),
    save: v('Salva', 'download', 's', 'salvare', ['salva', 'scarica']),
    openTab: v('Apri', 'openTab', 'a', 'aprire', ['apri', 'riapri la pagina', 'vai', 'gioca']),
    ask: v('Chiedi', 'sparkles', 'k', 'chiedere a Filo', ['chiedi', 'spiega', 'spiegami']),
    transcribe: v('Trascrivi', 'transcribe', 't', 'trascrivere', ['trascrivi']),
    saveForLater: v('Per dopo', 'saveForLater', 'd', 'tenere per dopo'),
    // Prendere l'indirizzo di qualcosa ha l'aeroplanino, anche detto «Copia link» (#3069.5): i due fogli sono la cosa
    // stessa. Il clic segue il nome della voce: «Copia…» copia, Condividi apre il riquadro dove c'è (#3069.2).
    share: v('Condividi', 'share', 'p', 'condividere', ['condividi', 'invia', 'copia l\'indirizzo', 'copia link', 'copia il link',
      'copia url', 'copia l\'url', 'copia il collegamento']),
    redeemInvite: v('Invito', 'ticket', 'u', 'usare l\'invito', ['usa']),
    playPause: v('Riproduci', 'play', 'k', 'riprodurre', ['riproduci']),
    mute: v('Audio', 'volume', 'm', 'accendere o spegnere l\'audio', ['metti muto', 'togli il muto']),
    next: v('Avanti', 'forward', 'n', 'passare al brano dopo', ['avanti']),
    speed: v('Velocità', 'timer', 'e', 'cambiare la velocità'),
    loop: v('Ripeti', 'repeat', 'r', 'ripetere in continuo', ['ripeti']),
    pip: v('Finestra mobile', 'pip', 'i', 'staccare in una finestra mobile'),
    // Solo dove il filmato ha un file suo, raggiungibile fuori dalla pagina (#3491).
    lettore: v('Lettore di Filo', 'lettore', 'v', 'aprire nel lettore di Filo'),
    controls: v('Controlli','sliders', 'w', 'mostrare i controlli'),
    // La f del logo (#3069.7): il fumetto resta solo ai feedback.
    help: v('Chiedi a Filo', 'filoLogo', 'h', 'chiedere a Filo', ['aiuto', 'chiedi a filo']),
    stopReading: v('Ferma lettura', 'stopReading', 'q', 'fermare la lettura'),
    showOriginal: v('Originale', 'showOriginal', 'o', 'tornare al testo originale'),
    zoom: v('Dimensione', 'zoomPagina', '0', 'cambiare la dimensione'),
    siteMenu: v('Menu del sito', 'list', 'n', 'aprire il menu del sito'),
    feedback: v('Feedback', 'feedback', 'j', 'mandare un feedback', ['segnala']),
    filoOff: v('Spegni Filo', 'power', '8', 'spegnere Filo', ['spegni filo', 'accendi filo']),
    redteam: v('Red-team', 'redteam', '7', 'inviare un attacco'),
    // #981: solo sui siti e con gli strumenti per sviluppatori accesi in Preferenze.
    inspect: v('Ispeziona', 'terminal', '9', 'ispezionare', ['ispeziona']),
    cookie: v('Cookie', 'cookie', '6', 'decidere i cookie'),
    // Le voci delle pagine di Filo e dei loro menu: si riconoscono dalla prima parola dell'etichetta.
    reply: v('Rispondi', 'reply', 'r', 'rispondere', ['rispondi']),
    quote: v('Cita', 'quote', 'q', 'citare', ['cita']),
    undo: v('Annulla', 'undo', 'z', 'annullare', ['annulla']),
    redo: v('Rifai', 'redo', 'y', 'rifare', ['rifai']),
    hide: v('Nascondi', 'eyeOff', 'h', 'nascondere', ['nascondi', 'ripiega', 'chiudi lo', 'chiudi le']),
    show: v('Mostra', 'eye', 'o', 'mostrare', ['mostra', 'srotola', 'guarda', 'vedi']),
    remove: v('Togli', 'remove', 't', 'togliere', ['togli', 'rimuovi', 'non tenerla', 'non tenerlo', 'scollega', 'non scaricare',
      'non rispondere']),
    delete: v('Elimina', 'trash', 'x', 'eliminare', ['elimina', 'cancella', 'dimentica', 'svuota']),
    putBack: v('Rimetti', 'putBack', 'b', 'rimettere', ['rimetti', 'riavvolgi']),
    rename: v('Rinomina', 'rename', 'n', 'rinominare', ['rinomina', 'dai un nome']),
    duplicate: v('Duplica', 'duplicate', 'u', 'duplicare', ['duplica']),
    move: v('Sposta', 'move', 'm', 'spostare', ['sposta', 'metti nel «+»', 'metti in fila', 'metti in catalogo']),
    export: v('Esporta', 'export', 'e', 'esportare', ['esporta']),
    // I file di un archivio (#3496).
    extract: v('Estrai', 'extract', 'e', 'estrarre', ['estrai']),
    stop: v('Ferma', 'stop', 's', 'fermare', ['ferma', 'annulla invio', 'interrompi', 'non aspettare più']),
    run: v('Esegui', 'run', 'g', 'eseguire', ['esegui', 'avvia', 'lancia']),
    reload: v('Rileggi', 'reload', 'l', 'rileggere', ['rileggi', 'ricarica', 'rigenera', 'aggiorna']),
    keep: v('Tieni', 'pin', 'p', 'tenere', ['tieni', 'tienila', 'metti fra i preferiti']),
    add: v('Aggiungi', 'plus', 'w', 'aggiungere', ['aggiungi', 'nuovo', 'nuova', 'metti nella griglia']),
    // Verbi che una prima parola condivisa portava altrove («Riprendi» non è «Riproduci», «Regala» non è «Invito»):
    // la sentinella tiene la tabella di quale verbo vuole ogni etichetta scritta.
    resume: v('Riprendi', 'resume', 'p', 'riprendere', ['riprendi']),
    retry: v('Riprova', 'retry', 'r', 'riprovare', ['riprova']),
    redownload: v('Riscarica', 'redownload', 's', 'scaricare di nuovo', ['ri-scarica', 'riscarica']),
    topUp: v('Ricarica conto', 'credits', 'c', 'ricaricare il conto', ['ricarica il conto']),
    setAs: v('Imposta', 'target', 'i', 'impostare', ['imposta come', 'metti come']),
    // «Metti» da solo non basta: la graffetta è solo di ciò che si allega («Metti muto» non lo fa).
    put: v('Metti', 'attach', 'm', 'mettere', ['metti nel messaggio']),
    apply: v('Applica', 'check', 'a', 'applicare', ['applica']),
    archive: v('Archivia', 'archive', 'v', 'archiviare', ['archivia']),
    trust: v('Fiducia', 'user', 'f', 'segnare fidato', ['segna fidata', 'segna fidato']),
    narrow: v('Restringi', 'shrink', 'r', 'restringere', ['restringi', 'riduci']),
    back: v('Torna', 'back', 'b', 'tornare', ['torna']),
    wait: v('Aspetta', 'hourglass', 'w', 'aspettare', ['aspetta']),
    discuss: v('Discuti', 'discuss', 'd', 'discutere', ['discutiamone', 'discuti']),
    close: v('Chiudi', 'close', 'c', 'chiudere', ['chiudi', 'salta', 'sblocca e chiudi']),
    folder: v('Cartella', 'folder', 'f', 'aprire la cartella', ['mostra nella cartella', 'apri cartella', 'apri la cartella',
      'cartella']),
    settings: v('Regola', 'options', 'j', 'regolare', ['regola', 'impostazioni', 'impostazione', 'preferenze',
      'apri la voce in preferenze']),
    lock: v('Blocca', 'lock', 'k', 'tenere aperto', ['tieni aperto', 'blocca', 'sblocca']),
    sendIt: v('Invia', 'mailSend', 'i', 'inviare da solo', ['✓ invia', 'invia da solo']),
    leaveText: v('Lascia', 'typeText', 'l', 'lasciare il testo', ['lascia']),
    later: v('Rimanda', 'alarm', 'd', 'rimandare', ['rimanda', 'riprendi dopo', 'posponi']),
    gift: v('Regala', 'gift', 'g', 'regalare', ['regala']),
    ignore: v('Ignora', 'blocked', 'i', 'ignorare', ['ignora']),
    history: v('Storico', 'history', 'v', 'vedere le versioni', ['storico']),
    bin: v('Cestino', 'binOpen', 'k', 'aprire il cestino', ['cestino']),
    // #2555.2: verbi che una prima parola portava su un'azione diversa (Pausa su Ferma, Accendi su Spegni Filo, Riapri
    // su Apri). «Annulla» da solo è l'ultima azione: annullare uno scaricamento lo dice la voce con `verbo: 'cancel'`.
    pause: v('Pausa', 'pause', 'p', 'mettere in pausa', ['pausa', 'metti in pausa', 'sospendi']),
    cancel: v('Annulla', 'cancel', 'x', 'annullare', ['annulla il compito', 'annulla lo scaricamento', 'ritira']),
    reopen: v('Riapri', 'reopen', 'r', 'riaprire', ['riapri']),
    switchOn: v('Accendi', 'toggleOn', 'a', 'accendere', ['accendi']),
    switchOff: v('Spegni', 'toggleOff', 's', 'spegnere', ['spegni']),
    install: v('Installa', 'install', 'i', 'installare', ['installa', 'riavvia e aggiorna']),
    decide: v('Decidi', 'question', 'd', 'decidere', ['decidi']),
    shortcut: v('Tasto', 'keycap', 'l', 'scegliere il tasto', ['assegna una lettera', 'cambia lettera', 'cambia la lettera',
      'cambia la scorciatoia']),
    country: v('Paese', 'globe', 'p', 'aprire da un altro paese', ['apri da un altro paese', 'cambia paese']),
    // #2876: Filo fa da solo quello che arriva nella scheda.
    observe: v('Osserva', 'osserva', 'o', 'osservare la scheda', ['osserva questa scheda', 'smetti di osservare']),
    stayLogged: v('Accesso', 'key', 'r', 'tenere l\'accesso', ['tieni l\'accesso', 'non tenere l\'accesso', 'resta connesso',
      'non restare connesso']),
    openPanel: v('Apri', 'sidebarOpen', 'a', 'aprire la barra', ['apri la barra']),
    closeAll: v('Chiudi tutti', 'closeAll', 'w', 'chiudere tutto', ['chiudi tutti', 'chiudi tutte', 'chiudi tutto']),
    // #2555.3: le voci con una parte variabile («Solo ${nome}», «Sostituisci con "${tag}"») e «Sblocca e chiudi» (chiude).
    only: v('Solo', 'filter', 's', 'tenere solo', ['solo']),
    replace: v('Sostituisci', 'replace', 's', 'sostituire', ['sostituisci']),
    insertEmail: v('Inserisci', 'mailOpen', 'i', 'inserire l\'email', ['inserisci l\'email']),
    // #1762: scrivere nel campo una voce salvata (password, indirizzo, carta).
    fill: v('Inserisci', 'fillField', 'i', 'inserire'),
    // #1813: le eccezioni per sito, dal tasto destro della pagina, della scheda e dall'avviso del popup.
    hideBox: v('Nascondi', 'boxOff', '5', 'nascondere il riquadro', ['nascondi questo riquadro']),
    ads: v('Pubblicità', 'megaphone', '4', 'decidere la pubblicità', ['consenti la pubblicità', 'blocca la pubblicità']),
    blockSite: v('Blocca il sito', 'globeOff', 'b', 'bloccare il sito', ['blocca questo sito']),
    allow: v('Consenti', 'allow', 'a', 'consentire', ['consenti sempre', 'consenti']),
    // #2097: la finestra dal tasto destro sui suoi pulsanti e sul segno dell'incognito.
    minimize: v('Riduci', 'minimize', 'n', 'ridurre la finestra', ['riduci la finestra', 'minimizza']),
    maximize: v('Ingrandisci', 'maximize', 'g', 'ingrandire la finestra', ['ingrandisci', 'massimizza']),
    newWindow: v('Finestra', 'windowFrame', 'f', 'aprire una finestra', ['apri una finestra normale', 'nuova finestra']),
    // Un passo di misura di un'app nella griglia della home.
    bigger: v('Più grande', 'piuGrande', 'g', 'ingrandire', ['più grande']),
    smaller: v('Più piccola', 'piuPiccola', 'n', 'rimpicciolire', ['più piccola']),
    quit: v('Esci', 'esci', 'q', 'uscire da Filo', ['esci da filo']),
    // L'app File (#4486).
    openOutside: v('Apri fuori', 'daFuori', 'e', 'aprire fuori da Filo', ['apri col suo programma', 'apri in esplora file', 'apri nel finder',
      'apri nel gestore']),
    newFolder: v('Nuova cartella', 'cartellaNuova', 'n', 'creare una cartella', ['nuova cartella']),
    details: v('Dettagli', 'info', 'i', 'vedere i dettagli', ['dettagli']),
    rotate: v('Ruota', 'ruota', 'r', 'ruotare', ['ruota']),
    wallpaper: v('Sfondo', 'image', 'w', 'mettere come sfondo', ['sfondo']),
    eject: v('Togli chiavetta', 'disco', 't', 'togliere la chiavetta', ['togli in sicurezza']),
    searchInside: v('Cerca qui', 'searchWeb', 'f', 'cercare nel testo', ['cerca anche nel testo']),
  });

  // Le etichette che da sole nominano due azioni: chi le scrive dice quale con `verbo` (la sentinella lo pretende).
  const AMBIGUE = Object.freeze(['annulla']);

  // Come si dice l'oggetto su cui agisce un'azione, nella riga del nome («Copia · il collegamento · C»).
  const OGGETTI = Object.freeze({
    selezione: 'la selezione', campo: 'il campo', immagine: 'l\'immagine', indirizzoImmagine: 'l\'indirizzo dell\'immagine',
    link: 'il collegamento', file: 'il file del collegamento', media: 'il filmato', indirizzoMedia: 'l\'indirizzo del filmato',
    pagina: 'la pagina', sito: 'il sito', lettura: 'la lettura', riquadro: 'il riquadro', elemento: 'l\'elemento',
    // Di cosa parlano i menu a icone della finestra, nella riga del nome a riposo (#2555.7).
    scheda: 'la scheda', schedaNuova: 'la scheda nuova', icona: 'l\'icona', barra: 'la barra laterale', ora: 'l\'ora',
    avviso: 'l\'avviso', avvisi: 'gli avvisi', schermoIntero: 'lo schermo intero', email: 'l\'email proposta',
    scaricamento: 'lo scaricamento', domandaPermesso: 'la domanda del sito', tastiera: 'la tastiera su schermo',
    suoneria: 'la suoneria', fila: 'la fila delle schede', finestra: 'la finestra', incognito: 'la finestra in incognito',
    credenziale: 'la voce salvata', versione: 'la versione di Filo',
  });

  // Su ogni elemento, quando possono servire: compaiono solo se qui si possono fare (Aiuto acceso, una lettura in corso…).
  // Dietro il «+» per scelta dell'owner: la dimensione della pagina, i controlli del filmato, il red-team.
  const COMUNI = Object.freeze({
    fila: Object.freeze(['siteMenu', 'cookie', 'stopReading', 'showOriginal', 'help']),
    altro: Object.freeze(['hideBox', 'ads', 'feedback', 'zoom', 'inspect', 'filoOff', 'redteam']),
    oggetti: Object.freeze({ siteMenu: ['sito'], cookie: ['riquadro'], stopReading: ['lettura'], showOriginal: ['pagina'],
      help: ['elemento'], feedback: ['pagina'], zoom: ['pagina'], filoOff: ['sito'], redteam: ['pagina'], hideBox: ['riquadro'],
      ads: ['sito'], inspect: ['elemento'] }),
  });

  // Un contesto per ogni tipo di elemento sotto il mouse (#1434): `fila` la griglia di partenza, `altro` il suo «+».
  // `oggetti`: per verbo, su cosa agisce in ordine di probabilità; il primo è il clic, gli altri le varianti nel menu
  // dell'icona (quando l'elemento le ha). Un'azione di un contesto resta nel suo contesto; un'icona della barra va ovunque,
  // in un posto solo. `su`: come lo dice una frase. È l'ordine di partenza: poi vale l'uso (ordineIcone.js).
  const contesto = (su, fila, altro, oggetti) => Object.freeze({
    su, fila: Object.freeze([...fila, ...COMUNI.fila]), altro: Object.freeze([...altro, ...COMUNI.altro]),
    oggetti: Object.freeze({ ...COMUNI.oggetti, ...oggetti }),
  });
  const SEL = ['selezione'];
  const SCRITTURA = { cut: SEL, copy: SEL, paste: ['campo'], search: SEL, readAloud: SEL, dictate: ['campo'], edit: SEL,
    valuta: ['campo'], correggiTutti: ['campo'], controlla: ['campo'], annullaCorrezione: ['campo'], fill: ['credenziale'], add: ['credenziale'] };
  const DEL_LINK = { saveForLater: ['link'], share: ['link'], redeemInvite: ['link'] };
  const DEL_MEDIA = { ...DEL_LINK, playPause: ['media'], mute: ['media'], speed: ['media'], loop: ['media'], pip: ['media'],
    lettore: ['media'], controls: ['media'], save: ['media', 'file'], openTab: ['link', 'media'], share: ['media'], transcribe: ['media'] };
  const CONTESTI = Object.freeze({
    scrivibile: contesto('sul testo selezionato mentre scrivi',
      ['bold', 'italic', 'underline', 'link', 'highlight', 'cut', 'copy', 'paste', 'annullaCorrezione', 'correggiTutti'],
      ['strike', 'clear', 'search', 'readAloud', 'dictate', 'edit', 'valuta', 'controlla'],
      { ...SCRITTURA, bold: SEL, italic: SEL, underline: SEL, link: SEL, highlight: SEL, strike: SEL, clear: SEL }),
    campo: contesto('sul testo selezionato in una casella',
      ['fill', 'add', 'cut', 'copy', 'paste', 'dictate', 'edit', 'annullaCorrezione', 'correggiTutti'],
      ['search', 'readAloud', 'valuta', 'controlla'], SCRITTURA),
    testo: contesto('sul testo selezionato', ['copy', 'translate', 'search', 'readAloud'], [],
      { copy: SEL, translate: SEL, search: SEL, readAloud: SEL }),
    // Copia solo quando la cosa stessa va negli appunti; prenderne l'indirizzo è Condividi (#3069.5). «Chiedi a Filo»
    // su un'immagine è l'Aiuto con l'immagine allegata: un'icona sola, l'Aiuto senza immagine fra le sue varianti.
    // Modifica apre gli strumenti della foto (#2347).
    immagine: contesto('su un\'immagine', ['redeemInvite', 'save', 'copy', 'edit', 'openTab', 'search'], ['transcribe', 'saveForLater', 'share'],
      { ...DEL_LINK, save: ['immagine', 'file'], copy: ['immagine'], share: ['link', 'indirizzoImmagine'], openTab: ['link'],
        help: ['immagine', 'elemento'], search: ['immagine'], transcribe: ['immagine'], edit: ['immagine'] }),
    link: contesto('su un collegamento', ['redeemInvite', 'openTab', 'save', 'saveForLater', 'share'], [],
      { ...DEL_LINK, openTab: ['link'], save: ['file'] }),
    media: contesto('su un filmato o un audio', ['playPause', 'mute', 'speed', 'transcribe', 'save', 'openTab', 'share'],
      ['loop', 'pip', 'controls', 'lettore', 'redeemInvite', 'saveForLater'], DEL_MEDIA),
    // L'anteprima muta di un collegamento (#501): chi apre il menu lì vuole la cosa che si apre, non regolare il video.
    // Quando è lei lo decide Actions.eUnFilmatino.
    filmatino: contesto('sul filmatino muto di un collegamento',
      ['redeemInvite', 'openTab', 'saveForLater', 'share', 'save', 'playPause', 'mute', 'speed', 'transcribe'],
      ['loop', 'pip', 'controls', 'lettore'], DEL_MEDIA),
    cursore: contesto('in un campo dove scrivi, senza selezione', ['fill', 'add', 'paste', 'dictate', 'annullaCorrezione', 'correggiTutti'], ['valuta', 'controlla'],
      SCRITTURA),
    pagina: contesto('sulla pagina', [], [], {}),
  });

  // Le azioni di contesto per id `<contesto>:<azione>`: fuori da ICONE, che è il catalogo della barra (e dei contatori).
  const AZIONI = Object.freeze(Object.fromEntries(Object.entries(CONTESTI).flatMap(([ctx, c]) => [...c.fila, ...c.altro]
    .map((azione) => [`${ctx}:${azione}`, Object.freeze({ icona: VERBI[azione].icona, nome: VERBI[azione].nome, etichetta: VERBI[azione].nome,
      tipo: 'contesto', contesto: ctx, azione, oggetti: Object.freeze([...(c.oggetti[azione] || ['elemento'])]) })]))));

  // Una voce scritta (le pagine di Filo danno etichette, non verbi): il verbo dalla sua prima parola, o dalle prime
  // parole se il verbo ne ha più d'una; il resto è l'oggetto. `null` se nessun verbo la riconosce.
  const PAROLE = Object.freeze(Object.entries(VERBI).flatMap(([id, d]) => d.parole.map((p) => [p, id]))
    .sort((a, b) => b[0].length - a[0].length));
  const pulita = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  function verboDellEtichetta(etichetta) {
    // Un segno davanti («⏳ Aspetta», «🤝 Segna fidato») non è il verbo; «✓ Invia» sì, ed è nell'elenco.
    const t = pulita(etichetta).replace(/^[^\p{L}\p{N}✓]+/u, '');
    // L'apostrofo tipografico («Copia l’indirizzo» delle pagine) vale quello dritto delle parole; un carattere per uno.
    const basso = t.toLowerCase().replace(/[’‘ʼ]/g, '\'');
    for (const [p, id] of PAROLE) {
      if (!basso.startsWith(p)) continue;
      const dopo = basso.charAt(p.length);
      // «Copia» sì, «Copiature» no; un verbo di più parole («tieni aperto») vale intero.
      if (dopo && /[a-zà-ù]/i.test(dopo)) continue;
      const resto = t.slice(p.length).replace(/^[\s·:,–—-]+/, '').trim();
      return { verbo: id, oggetto: resto };
    }
    return null;
  }

  // La voce scritta pronta per il menu: verbo, icona, tasto, e per la riga del nome le parole che la voce stessa usa
  // («Pausa», non il nome di un altro verbo), poi l'oggetto. `verbo` dichiarato da chi scrive vince sull'etichetta.
  // `null` se nessun verbo la riconosce.
  function voceScritta({ label, verbo = '', oggetto = '' } = {}) {
    const t = pulita(label).replace(/^[^\p{L}\p{N}✓]+/u, '');
    const r = verboDellEtichetta(t);
    const id = verbo && VERBI[verbo] ? verbo : r ? r.verbo : '';
    if (!id) return null;
    let nome = t;
    let resto = '';
    if (r && r.verbo === id) {
      resto = /[\p{L}\p{N}]/u.test(r.oggetto) ? r.oggetto : '';
      nome = (resto ? t.slice(0, t.length - r.oggetto.length) : t).replace(/[\s·:,–—…-]+$/u, '');
    }
    return { verbo: id, nome, oggetto: pulita(oggetto) || resto, icona: VERBI[id].icona, tasto: VERBI[id].tasto };
  }

  // Un'icona della barra nel tasto destro (#2555.3): il suo nome intero, mai spezzato in verbo e oggetto («Salva per dopo»
  // non è Salva), e il tasto del verbo che fa; senza verbo, il tasto lo sceglie tastiUnici dal nome.
  function voceDellIcona(id, etichetta) {
    const d = noto(id) ? ICONE[id] : null;
    const verbo = d && d.verbo && tiene(VERBI, d.verbo) ? d.verbo : '';
    return { verbo, nome: pulita(etichetta), oggetto: '', tasto: verbo ? VERBI[verbo].tasto : '' };
  }

  // Un disegno, un'icona (#2555.3), la stessa regola per le pagine e per la finestra (#2555.5): le voci che si
  // disegnerebbero uguali, spente comprese, sono un'icona sola; le altre stanno nel menu dell'icona. Il clic va a una
  // accesa, poi all'oggetto più stretto (`area`; senza misura dopo), poi alla prima. Il disegno generico non raccoglie:
  // lì vale l'etichetta. `disegno(x)`: il nome dell'icona che chi chiama le darebbe. Torna i gruppi: [{ prima, altre }].
  function unDisegnoUnIcona(voci, { disegno, area = null } = {}) {
    const gruppi = new Map();
    for (const x of Array.isArray(voci) ? voci : []) {
      if (!x || typeof x !== 'object') continue;
      const d = String((typeof disegno === 'function' && disegno(x)) || '');
      const k = d && d !== 'list' ? `disegno:${d}` : `scritta:${pulita(x.label)}`;
      if (!gruppi.has(k)) gruppi.set(k, []);
      gruppi.get(k).push(x);
    }
    const largo = (x) => (area && Number(area(x))) || Infinity;
    return [...gruppi.values()].map((g) => {
      const [prima, ...altre] = [...g].sort((p, q) => (!!p.disabled - !!q.disabled) || (largo(p) - largo(q)) || 0);
      return { prima, altre };
    });
  }

  // La forma del menu a icone, una per le pagine e per la finestra (linguetta, barra laterale, avvisi): cella almeno 32
  // px, l'icona più 14; righe pareggiate (sette icone in sei colonne: quattro e tre); riga «nome · oggetto · tasto».
  // Quanto resta il menu dopo il clic con `menuIcone.chiusura: 'conferma'` (#3136).
  const RESTA_MS = 200;
  const cellaDelMenu = (icona) => Math.max(32, (Math.round(Number(icona)) || 0) + 14);
  function colonneDelMenu(n, massimo) {
    const quante = Math.max(1, Math.round(Number(n)) || 1);
    const max = Math.max(1, Math.round(Number(massimo)) || quante);
    return Math.min(max, Math.ceil(quante / Math.ceil(quante / max)));
  }
  const rigaDelNome = ({ nome = '', oggetto = '', tasto = '' } = {}) =>
    [nome, oggetto, tasto ? String(tasto).toUpperCase() : ''].filter(Boolean).join(' · ');
  // Il menu è largo quanto le icone, al più quanto il nome nudo più lungo (#3069.1): una riga che non ci sta perde prima
  // l'oggetto, poi il tasto; l'ultima forma si accorcia coi puntini e si legge intera al passaggio.
  const formeDelNome = ({ nome = '', oggetto = '', tasto = '' } = {}) =>
    [...new Set([rigaDelNome({ nome, oggetto, tasto }), rigaDelNome({ nome, tasto }), rigaDelNome({ nome })])];
  // La riga a riposo «titolo · durata»: si accorcia il titolo, la coda (durata, dimensioni, quante parole) resta (#3069.2).
  function partiDelRiposo(testo) {
    const t = String(testo || '');
    const i = t.lastIndexOf(' · ');
    return i > 0 ? { testa: t.slice(0, i), coda: t.slice(i) } : { testa: t, coda: '' };
  }

  // La riga del nome a riposo dice la cosa cliccata (#3069.2): chi chiama legge la pagina, qui solo la forma. Il testo
  // arriva dalla pagina: chi lo mostra lo scrive come testo. '' se non c'è niente da dire (vale la frase dell'oggetto).
  const unaRiga = (s) => pulita(s).replace(/[\u0000-\u001f\u007f]/g, '');
  function durata(sec) {
    if (sec === Infinity) return 'in diretta';
    const n = Math.floor(Number(sec));
    if (!Number.isFinite(n) || n <= 0) return '';
    const due = (x) => String(x).padStart(2, '0');
    const h = Math.floor(n / 3600);
    const m = Math.floor((n % 3600) / 60);
    return h ? `${h}:${due(m)}:${due(n % 60)}` : `${m}:${due(n % 60)}`;
  }
  // «Titolo - YouTube» → «Titolo»: il nome del sito sta già nella scheda. Il contatore davanti («(3) ») no.
  function senzaSito(titolo, host = '') {
    const t = unaRiga(titolo).replace(/^\(\d+\+?\)\s+/, '');
    const parti = String(host || '').toLowerCase().replace(/^www\./, '').split('.');
    const sito = parti.length > 1 ? parti[parti.length - 2] : parti[0];
    const m = /^(.+?)\s+[-|–—·]\s+([^-|–—·]+)$/.exec(t);
    const coda = m ? m[2].toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    return m && sito && coda && (coda === sito || coda.includes(sito) || sito.includes(coda)) ? m[1].trim() : t;
  }
  function doveVa(url) {
    let u;
    try { u = new URL(String(url || '')); } catch (_) { return ''; }
    if (u.protocol === 'mailto:' || u.protocol === 'tel:') return unaRiga(decodeURIComponent(u.pathname));
    if (!/^(https?|filo|file):$/.test(u.protocol)) return '';
    let percorso = u.pathname;
    try { percorso = decodeURIComponent(percorso); } catch (_) {}
    percorso = percorso.replace(/\/+$/, '');
    const dove = u.protocol === 'file:' ? percorso : `${u.protocol === 'filo:' ? 'filo://' : ''}${u.host.replace(/^www\./, '')}${percorso}`;
    return unaRiga(dove);
  }
  function primeParole(testo, quante = 6) {
    const parole = unaRiga(testo).split(' ').filter((p) => /[\p{L}\p{N}]/u.test(p));
    if (!parole.length) return '';
    const inizio = parole.slice(0, quante).join(' ');
    return `«${inizio}${parole.length > quante ? '…' : ''}» · ${parole.length === 1 ? '1 parola' : `${parole.length.toLocaleString('it-IT', { useGrouping: true })} parole`}`;
  }
  function dettoARiposo(cosa = {}) {
    const c = cosa && typeof cosa === 'object' ? cosa : {};
    const e = (...p) => p.filter(Boolean).join(' · ');
    switch (c.tipo) {
      case 'media': return e(senzaSito(c.titolo, c.host) || unaRiga(c.frase), durata(c.durata));
      case 'link': return doveVa(c.url);
      case 'immagine': {
        const w = Math.round(Number(c.larghezza)) || 0;
        const h = Math.round(Number(c.altezza)) || 0;
        return e(unaRiga(c.alt), w > 0 && h > 0 ? `${w} × ${h}` : '');
      }
      case 'selezione': return primeParole(c.testo);
      case 'campo': return unaRiga(c.nome);
      // Senza titolo la pagina si dice col suo indirizzo: una riga vuota sembra un menu rotto.
      case 'pagina': return senzaSito(c.titolo, c.host) || doveVa(c.url) || unaRiga(c.host);
      default: return '';
    }
  }

  // Un tasto per icona: quello del verbo, o se è già preso una lettera del suo nome ancora libera. Scrive `tasto`.
  function tastiUnici(voci) {
    const presi = new Set();
    for (const v of voci) {
      if (!v || v.kind === 'overflow') continue;
      if (v.disabled) { v.tasto = ''; continue; }
      const vuole = String(v.tasto || '').toLowerCase();
      let t = vuole && !presi.has(vuole) ? vuole : '';
      if (!t) {
        const lettere = String(v.nome || v.label || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
        t = [...lettere].find((c) => !presi.has(c)) || '';
      }
      v.tasto = t;
      if (t) presi.add(t);
    }
    return voci;
  }

  const zonaFila = (ctx) => `fila:${ctx}`;
  const zonaAltro = (ctx) => `altro:${ctx}`;
  const ZONE_FILA = Object.freeze(Object.keys(CONTESTI).flatMap((ctx) => [zonaFila(ctx), zonaAltro(ctx)]));
  const TUTTE = Object.freeze([...ZONE, ...ZONE_FILA]);
  // Il contesto di una zona della fila, o '' per quelle della barra.
  function contestoDiZona(z) {
    const m = /^(fila|altro):([a-z]+)$/.exec(String(z || ''));
    return m && Object.prototype.hasOwnProperty.call(CONTESTI, m[2]) ? m[2] : '';
  }

  // Della finestra e del sistema, non dell'elemento: stanno nella barra, non in «Altro…».
  const GLOBALI = Object.freeze(['back', 'forward', 'reload', 'home', 'incognito', 'fullscreen', 'closeTab']);

  // `tipo`: chi esegue. 'finestra' la fa il main, 'pagina' il content script della scheda, 'aiuto' il pannello
  // Aiuto della scheda, con l'aspetto che dice cosa farà il clic (aspettoAiuto).
  // Le etichette sono quelle del registro della pagina (menuIcons.js): la sentinella le tiene uguali. `verbo`: l'azione
  // dell'elenco unico che l'icona fa, che le dà il tasto nel tasto destro (voceDellIcona).
  // `gruppo`: dove sta nell'elenco del «+» (GRUPPI, «La pagina» se manca). `url`: l'app che apre. `stato`: legge il computer
  // e si disegna da sé, quindi sta solo nella barra. `nome`, al posto di `etichetta`: le app che stanno anche nella home,
  // col nome, il disegno e l'indirizzo di là (appDiFilo.js, che nelle pagine si carica prima).
  if (!global.SN_APP_DI_FILO && typeof require === 'function') require('./appDiFilo.js');
  const anche = (id, inPiu) => {
    const { titolo: nome, ...resto } = global.SN_APP_DI_FILO[id];
    return { ...resto, nome, tipo: 'finestra', ...inPiu };
  };
  const ICONE = Object.freeze({
    help: { icona: 'filoLogo', etichetta: 'menu_help', tipo: 'aiuto', verbo: 'help' },
    translate: { icona: 'translate', etichetta: 'menu_global_translate', tipo: 'pagina', verbo: 'translate' },
    screenshot: { icona: 'screenshot', etichetta: 'menu_screenshot', tipo: 'pagina' },
    // `inCorso`: disegno e nome mentre registra, quando lo stesso clic la ferma (#2373).
    registra: { icona: 'record', etichetta: 'menu_record_screen', tipo: 'finestra', gruppo: 'computer', inCorso: Object.freeze({ icona: 'stop', etichetta: 'menu_record_stop' }) },
    screenshotCrop: { icona: 'screenshotCrop', etichetta: 'menu_screenshot_crop', tipo: 'pagina' },
    transcribe: { icona: 'transcribe', etichetta: 'menu_transcribe', tipo: 'pagina', verbo: 'transcribe' },
    share: { icona: 'share', etichetta: 'menu_share', tipo: 'pagina', verbo: 'share' },
    saveForLater: { icona: 'saveForLater', etichetta: 'menu_save_for_later', tipo: 'pagina', verbo: 'saveForLater' },
    qrCode: { icona: 'qrCode', etichetta: 'menu_qr_code', tipo: 'pagina' },
    colorPicker: { icona: 'colorPicker', etichetta: 'menu_color_picker', tipo: 'pagina' },
    // `uscita`: quello che diventa a schermo intero, nella barra e nel tasto destro della pillola (#2555.6).
    fullscreen: { icona: 'zoom', etichetta: 'menu_fullscreen', tipo: 'finestra', gruppo: 'finestra', uscita: Object.freeze({ verbo: 'narrow', etichetta: 'menu_exit_fullscreen' }) },
    back: { icona: 'back', etichetta: 'menu_back', tipo: 'finestra', gruppo: 'finestra', verbo: 'back' },
    forward: { icona: 'forward', etichetta: 'menu_forward', tipo: 'finestra', gruppo: 'finestra' },
    reload: { icona: 'reload', etichetta: 'menu_reload', tipo: 'finestra', gruppo: 'finestra', verbo: 'reload' },
    closeTab: { icona: 'close', etichetta: 'menu_close_tab', tipo: 'finestra', gruppo: 'finestra', verbo: 'close' },
    newTab: { icona: 'nuovaScheda', etichetta: 'menu_new_tab', tipo: 'finestra', gruppo: 'finestra' },
    incognito: { icona: 'incognito', etichetta: 'menu_incognito', tipo: 'finestra', gruppo: 'finestra' },
    openOptions: { icona: 'sliders', etichetta: 'menu_open_options', tipo: 'finestra', gruppo: 'app' },
    home: { icona: 'home', etichetta: 'menu_open_home', tipo: 'finestra', gruppo: 'finestra' },
    editorApp: { icona: 'editor', etichetta: 'menu_open_editor', tipo: 'finestra', gruppo: 'app' },
    feedbackApp: { icona: 'feedback', etichetta: 'menu_open_feedback', tipo: 'finestra', gruppo: 'app', soloOwner: true },
    tastiera: { icona: 'dispTastiera', etichetta: 'menu_on_screen_keyboard', tipo: 'finestra', gruppo: 'computer' },
    // Il verbo lo cerca chi esegue: dettare è della finestra, che sa se c'è un campo o serve l'Aiuto.
    // `inCorso` come l'Aiuto che ascolta: il secondo clic ferma.
    detta: { icona: 'mic', etichetta: 'menu_dictate', tipo: 'finestra', gruppo: 'computer', inCorso: Object.freeze({ icona: 'mic', etichetta: 'voce_ferma' }) },
    riapri: { icona: 'reopen', etichetta: 'menu_reopen_tab', tipo: 'finestra', gruppo: 'finestra' },
    memorie: anche('memorie'),
    chatPura: anche('chatPura'),
    mazzi: anche('mazzi', { inPausa: 'mazzi' }),
    scacchissimi: anche('scacchissimi'),
    perDopo: anche('perDopo'),
    scaricamenti: anche('scaricamenti'),
    ricorrenti: anche('ricorrenti'),
    bacheca: anche('bacheca'),
    file: anche('file'),
    novita: { icona: 'novita', etichetta: 'app_novita', tipo: 'finestra', gruppo: 'app', url: 'filo://novita/novita.html' },
    redteam: { icona: 'redteam', etichetta: 'app_redteam', tipo: 'finestra', gruppo: 'app', soloOwner: true },
    impostazioni: anche('impostazioni'),
    profilo: anche('profilo'),
    ora: anche('ora', { stato: true }),
    batteria: anche('batteria', { stato: true }),
    volume: anche('volume', { stato: true }),
    bluetooth: anche('bluetooth', { stato: true }),
    rete: anche('rete', { stato: true }),
  });
  const GRUPPI = Object.freeze([['pagina', 'La pagina'], ['finestra', 'La finestra'], ...Object.entries(global.SN_GRUPPI_DI_FILO)]);

  // I siti e i programmi che l'utente ha aggiunto alla home (src/shared/barraSiti.js) valgono come ogni altra voce: nome e
  // disegno li sa chi li legge, e li dice qui con `chiamaSiti`.
  const SITO = /^sito:\S{1,200}$/;
  const unSito = (id) => typeof id === 'string' && SITO.test(id);
  let nomiSiti = {};
  const chiamaSiti = (nomi) => { nomiSiti = nomi && typeof nomi === 'object' ? { ...nomi } : {}; };

  const DEFAULT = Object.freeze({
    bar: Object.freeze(['help', 'back', 'forward', 'reload', 'home', 'translate', 'screenshot', 'share', 'saveForLater']),
    basso: Object.freeze(['ora', 'batteria', 'impostazioni']),
    secondary: Object.freeze(['screenshotCrop', 'transcribe', 'qrCode', 'colorPicker', 'newTab', 'closeTab', 'riapri', 'incognito', 'fullscreen',
      'editorApp', 'file', 'memorie', 'perDopo', 'scaricamenti', 'chatPura', 'mazzi', 'scacchissimi', 'ricorrenti', 'bacheca', 'novita', 'openOptions', 'profilo',
      'feedbackApp', 'redteam', 'volume', 'bluetooth', 'rete', 'registra', 'tastiera', 'detta']),
    ...Object.fromEntries(Object.entries(CONTESTI).flatMap(([ctx, c]) => [
      [zonaFila(ctx), Object.freeze(c.fila.map((a) => `${ctx}:${a}`))],
      [zonaAltro(ctx), Object.freeze(c.altro.map((a) => `${ctx}:${a}`))],
    ])),
  });

  // Ritirate dal registro: restando nel salvato farebbero bottoni fantasma.
  const RITIRATE = Object.freeze(['openForLater']);
  // Ritirate con un'erede (#3069): nella disposizione salvata l'erede prende il posto della ritirata, ovunque fosse.
  const SOSTITUITE = Object.freeze({ 'media:copy': 'media:share', 'immagine:ask': 'immagine:help' });
  function conLeEredi(salvato) {
    const out = { ...salvato };
    const zone = Object.keys(out).filter((z) => Array.isArray(out[z]));
    for (const [vecchia, nuova] of Object.entries(SOSTITUITE)) {
      const dove = zone.find((z) => out[z].includes(vecchia));
      if (!dove) continue;
      for (const z of zone) out[z] = out[z].filter((id) => id !== nuova);
      out[dove] = out[dove].map((id) => (id === vecchia ? nuova : id));
    }
    return out;
  }

  // Il default di prima dei sei posti: trovato identico, non era mai stato toccato.
  const DEFAULT_ANTICO = Object.freeze({
    primary: ['translate', 'screenshot', 'share', 'saveForLater'],
    secondary: ['openForLater', 'fullscreen', 'back', 'forward', 'reload'],
  });
  // Quello di prima del «+» (#4318): chi ce l'ha identico non aveva mai toccato la barra.
  const DEFAULT_PRIMA_DEL_PIU = Object.freeze({
    bar: ['help', 'back', 'forward', 'reload', 'home', 'incognito', 'fullscreen', 'closeTab', 'translate', 'screenshot', 'registra', 'share', 'saveForLater', 'qrCode', 'newTab'],
    secondary: ['openOptions', 'editorApp', 'feedbackApp', 'screenshotCrop', 'transcribe', 'colorPicker', 'tastiera'],
  });

  // Nate dopo che qualcuno si era già salvato la disposizione: senza, non le vedrebbe mai.
  const AGGIUNTE = Object.freeze(['incognito', 'qrCode', 'colorPicker', 'closeTab', 'screenshotCrop', 'transcribe', 'newTab', 'openOptions', 'home', 'editorApp', 'feedbackApp', 'help', 'registra', 'tastiera']);
  // Fra le aggiunte, quelle che arrivano in cima alla barra invece che in fondo.
  const IN_CIMA = Object.freeze(['help']);
  // Fra le aggiunte, quelle che arrivano accanto a una sorella, dovunque l'utente l'abbia messa.
  const ACCANTO = Object.freeze({ registra: 'screenshot' });
  // Fra le aggiunte, quelle che arrivano in fondo a «Altro…»: le icone che l'utente già vede lì non scendono di un posto.
  const IN_FONDO = Object.freeze(['tastiera']);

  const copia = (l) => ({
    ...Object.fromEntries(TUTTE.map((z) => [z, [...(Array.isArray(l[z]) ? l[z] : [])]])),
    bloccate: [...(Array.isArray(l.bloccate) ? l.bloccate : [])],
  });
  const uguali = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);
  const tiene = (o, id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(o, id);
  // `noto`: un'icona della barra. `esiste`: anche un'azione di contesto della fila.
  const noto = (id) => tiene(ICONE, id) || unSito(id);
  const esiste = (id) => noto(id) || tiene(AZIONI, id);
  const descrizione = (id) => (unSito(id) ? { icona: 'link', nome: nomiSiti[id] || 'Collegamento', tipo: 'finestra', gruppo: 'app', stato: true }
    : tiene(ICONE, id) ? ICONE[id] : tiene(AZIONI, id) ? AZIONI[id] : null);

  // Dove può stare un'icona: quella della barra ovunque, quella di un contesto solo nella fila e nell'«Altro…» suoi.
  function ammessa(id, zona) {
    if (!TUTTE.includes(zona)) return false;
    if (noto(id)) return ZONE.includes(zona) || !descrizione(id).stato;
    return tiene(AZIONI, id) && contestoDiZona(zona) === AZIONI[id].contesto;
  }

  // Le zone come le dice chi parla con Filo (SPOSTA_ICONA): la barra, la sua parte in basso e «altro» (fuori dalla barra,
  // resta nel «+»), la fila del tasto destro e il suo «Altro…», queste due con il contesto (zonaDaDove). I sinonimi
  // valgono, ma non si propongono al modello.
  const DOVE = Object.freeze({ barra: 'bar', barra_basso: 'basso', altro: 'secondary', fila: 'fila', altro_fila: 'altro' });
  const SINONIMI_DOVE = Object.freeze({ menu: 'fila', basso: 'barra_basso', alto: 'barra', fuori: 'altro', via: 'altro', '+': 'altro', elenco: 'altro' });
  function parolaDove(dove) {
    const d = String(dove || '').trim().toLowerCase();
    return tiene(SINONIMI_DOVE, d) ? SINONIMI_DOVE[d] : d;
  }
  function zonaDaDove(dove, contesto = '') {
    const d = parolaDove(dove);
    if (!tiene(DOVE, d)) return '';
    if (ZONE.includes(DOVE[d])) return DOVE[d];
    const ctx = String(contesto || '').trim().toLowerCase();
    return tiene(CONTESTI, ctx) ? `${DOVE[d]}:${ctx}` : '';
  }

  // La zona di un'azione SPOSTA_ICONA: senza contesto vale quello dell'azione stessa. Una porta sola per chi la esegue,
  // per la frase di conferma e per la riga nelle attività (#1434.2).
  function zonaDellAzione(a) {
    const id = String((a && (a.icona ?? a.id)) || '').trim();
    const ctx = String((a && a.contesto) || '').trim().toLowerCase() || (tiene(AZIONI, id) ? AZIONI[id].contesto : '');
    return zonaDaDove(a && a.dove, ctx);
  }

  // «Blocca» e «sblocca» stanno al posto della zona (#2556): true, false, o null se l'azione sposta davvero.
  function bloccoDellAzione(a) {
    const d = parolaDove(a && a.dove);
    return d === 'blocca' ? true : d === 'sblocca' ? false : null;
  }

  // Il verso opposto: la zona come la scrive il filo, `{ dove, contesto? }`.
  function doveDaZona(z) {
    if (z === 'bar') return { dove: 'barra' };
    if (z === 'basso') return { dove: 'barra_basso' };
    if (z === 'secondary') return { dove: 'altro' };
    const ctx = contestoDiZona(z);
    if (!ctx) return { dove: '' };
    return { dove: String(z).startsWith('fila:') ? 'fila' : 'altro_fila', contesto: ctx };
  }

  // Il nome che l'utente legge nel menu, per la chat.
  function nome(id) {
    const d = descrizione(id);
    if (!d) return String(id || '');
    if (d.nome) return d.nome;
    const I = global.SN_I18N;
    const t = I && typeof I.t === 'function' ? I.t(d.etichetta) : '';
    return t && t !== d.etichetta ? t : id;
  }

  // L'icona detta col nome del menu («Screenshot», «Chiudi pagina») o col suo id: il modello gli id non li vede (tetto
  // degli strumenti, SPEC-CONTESTO). Un nome di più azioni del tasto destro vale con il contesto; ambiguo, nessuna.
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[«»"'’.…]/g, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
  function risolvi(detta, contesto = '') {
    const t = String(detta ?? '').trim();
    if (esiste(t)) return t;
    const q = norm(t);
    if (!q) return '';
    const ctx = String(contesto || '').trim().toLowerCase();
    const uguali = [...Object.keys(ICONE), ...Object.keys(nomiSiti), ...Object.keys(AZIONI)].filter((id) => norm(nome(id)) === q || norm(id) === q);
    const delContesto = ctx ? uguali.filter((id) => tiene(AZIONI, id) && AZIONI[id].contesto === ctx) : [];
    if (delContesto.length === 1) return delContesto[0];
    const dellaBarra = uguali.filter((id) => !tiene(AZIONI, id));
    if (!ctx && dellaBarra.length === 1) return dellaBarra[0];
    // Il filmatino ripete le azioni del filmato: detta senza dire dove («Velocità»), vale quella del filmato.
    const senzaDoppie = uguali.filter((id) => !(tiene(AZIONI, id) && AZIONI[id].contesto === 'filmatino'));
    return senzaDoppie.length === 1 ? senzaDoppie[0] : '';
  }
  // Le icone del tasto destro che un nome può dire, anche quando da solo è quello di un'icona della barra («Condividi»):
  // per bloccarle conta solo il tasto destro (#2556).
  function nelTastoDestro(detta, contesto = '') {
    const t = String(detta ?? '').trim();
    if (tiene(AZIONI, t)) return [t];
    const q = norm(t);
    if (!q) return [];
    const ctx = String(contesto || '').trim().toLowerCase();
    const trovate = Object.keys(AZIONI).filter((id) => norm(nome(id)) === q || norm(id.slice(id.indexOf(':') + 1)) === q);
    if (ctx) return trovate.filter((id) => AZIONI[id].contesto === ctx);
    return trovate.filter((id) => AZIONI[id].contesto !== 'filmatino');
  }

  // Come una frase dice una zona: «nella barra laterale», «nella fila del tasto destro sul testo selezionato».
  function nomeZona(z) {
    if (z === 'bar') return { nome: 'barra laterale', in: 'nella' };
    if (z === 'basso') return { nome: 'parte bassa della barra laterale', in: 'nella' };
    if (z === 'secondary') return { nome: '«+» della barra laterale', in: 'nel' };
    const ctx = contestoDiZona(z);
    if (!ctx) return { nome: String(z || '?'), in: 'in' };
    const fila = `fila del tasto destro ${CONTESTI[ctx].su}`;
    return z.startsWith('fila:') ? { nome: fila, in: 'nella' } : { nome: `«Altro…» della ${fila}`, in: 'in' };
  }

  function valida(v) {
    return !!(v && typeof v === 'object' && Array.isArray(v.secondary) && (Array.isArray(v.bar) || Array.isArray(v.primary)));
  }

  // Disposizione salvata → disposizione da usare, e se va riscritta. La riga del tasto destro di prima finisce in
  // fondo alla barra, nel suo ordine (#1246): chi l'aveva disposta ritrova le stesse icone, una sotto l'altra.
  function migra(originale) {
    if (!valida(originale)) return { layout: copia(DEFAULT), scrivi: false };
    if (uguali(originale.primary, DEFAULT_ANTICO.primary) && uguali(originale.secondary, DEFAULT_ANTICO.secondary) && !Array.isArray(originale.bar)) {
      return { layout: copia(DEFAULT), scrivi: true };
    }
    const salvato = conLeEredi(originale);
    const visti = new Set();
    const pulisci = (arr, zona) => (Array.isArray(arr) ? arr : []).filter((id) => {
      if (!esiste(id) || RITIRATE.includes(id) || visti.has(id) || !ammessa(id, zona)) return false;
      visti.add(id);
      return true;
    });
    // Prima la barra: chi l'ha già se l'è disposta, e una doppia vince sul posto scelto per ultimo.
    const bar = Array.isArray(salvato.bar) ? pulisci(salvato.bar, 'bar') : null;
    const file = Object.fromEntries(ZONE_FILA.map((z) => [z, pulisci(salvato[z], z)]));
    const primary = pulisci(salvato.primary, 'bar');
    let secondary = pulisci(salvato.secondary, 'secondary');
    let barra = bar;
    if (!barra) {
      // Prima volta con la barra: le globali rimaste in «Altro…» ci vanno.
      barra = [...IN_CIMA, ...GLOBALI].filter((id) => secondary.includes(id));
      secondary = secondary.filter((id) => !barra.includes(id));
    }
    barra.push(...primary);
    for (const id of AGGIUNTE) {
      if (visti.has(id)) continue;
      visti.add(id);
      const sorella = ACCANTO[id];
      const zonaSorella = sorella && [barra, secondary].find((z) => z.includes(sorella));
      if (zonaSorella) zonaSorella.splice(zonaSorella.indexOf(sorella) + 1, 0, id);
      else if (IN_CIMA.includes(id)) barra.unshift(id);
      else if (GLOBALI.includes(id)) barra.push(id);
      else if (IN_FONDO.includes(id)) secondary.push(id);
      else secondary.unshift(id);
    }
    // Un salvato senza la parte in basso è di prima del «+» (#4318): chi non aveva toccato niente prende la disposizione
    // nuova, chi l'aveva disposta la tiene, e in basso gli arriva ciò che lì era fisso. Poi `basso` c'è, e non si rifà.
    let basso = Array.isArray(salvato.basso) ? pulisci(salvato.basso, 'basso') : null;
    if (!basso) {
      if (uguali(barra, DEFAULT_PRIMA_DEL_PIU.bar) && uguali(secondary, DEFAULT_PRIMA_DEL_PIU.secondary)) {
        barra = [...DEFAULT.bar];
        secondary = [...DEFAULT.secondary];
        basso = [];
      }
      basso = [...(basso || []), ...DEFAULT.basso.filter((id) => !visti.has(id))];
      for (const id of [...barra, ...basso, ...secondary]) visti.add(id);
    }
    for (const id of Object.keys(ICONE)) if (!visti.has(id)) { visti.add(id); secondary.push(id); }
    // Le azioni di contesto che il salvato non ha (nate dopo, o prima volta con la fila) vanno al loro posto di partenza.
    for (const z of ZONE_FILA) {
      for (const id of DEFAULT[z]) {
        if (visti.has(id)) continue;
        visti.add(id);
        file[z].push(id);
      }
    }
    const layout = { bar: barra, basso, secondary, ...file };
    layout.bloccate = bloccateDi(layout, originale.bloccate, salvato);
    const cambiata = Array.isArray(originale.primary) || [...TUTTE, 'bloccate'].some((z) => !uguali(layout[z], originale[z]));
    return { layout, scrivi: cambiata };
  }

  // ── Le icone messe a mano (#2556) ───────────────────────────────────────────────────────────────────────────────────
  // `bloccate`: quelle che l'uso non sposta. Solo nel tasto destro: la barra non si riordina da sé. Un salvato nato
  // prima dei blocchi li ricava: ciò che non sta al posto di partenza ce l'ha messo una persona.
  function bloccateDi(layout, salvate, originale = null) {
    if (Array.isArray(salvate)) return [...new Set(salvate)].filter((id) => ZONE_FILA.some((z) => layout[z].includes(id)));
    // Solo le icone che il salvato aveva: una nata dopo l'ha aggiunta Filo.
    const messe = (z) => (Array.isArray(originale && originale[z]) ? layout[z].filter((id) => originale[z].includes(id)) : []);
    return ZONE_FILA.flatMap((z) => {
      const qui = messe(z);
      const ferme = sottosequenza(DEFAULT[z].filter((id) => qui.includes(id)), qui);
      return qui.filter((id) => !ferme.has(id));
    });
  }
  const bloccata = (layout, id) => !!layout && Array.isArray(layout.bloccate) && layout.bloccate.includes(id);
  // La disposizione con `id` bloccata o sbloccata; null se non sta nel tasto destro.
  function conBlocco(layout, id, si) {
    const out = migra(layout).layout;
    if (!ZONE_FILA.some((z) => out[z].includes(id))) return null;
    out.bloccate = out.bloccate.filter((x) => x !== id);
    if (si) out.bloccate.push(id);
    return out;
  }

  // Sposta `id` davanti a `beforeId` (null: in fondo) nella zona `target`, o la scambia con `scambiaCon`. Chi si muove
  // nel tasto destro resta bloccata dov'è; `blocca` lo dice chi rimette una posizione di prima.
  function applicaPosa(layout, { id, target, beforeId = null, scambiaCon = null, blocca = true } = {}) {
    if (!esiste(id) || !ammessa(id, target)) return null;
    const out = migra(layout).layout;
    // Su sé stessa, nella zona dove già sta: resta dov'è, e non si blocca.
    if ((beforeId === id || scambiaCon === id) && out[target].includes(id)) return out;
    const prima = posizione(out, id);
    const da = prima && prima.zona;
    const j = scambiaCon ? out[target].indexOf(scambiaCon) : -1;
    if (j >= 0 && da && ammessa(scambiaCon, da)) {
      out[da][prima.posto - 1] = scambiaCon;
      out[target][j] = id;
    } else {
      for (const z of TUTTE) out[z] = out[z].filter((x) => x !== id);
      const zona = out[target];
      const i = scambiaCon || beforeId ? zona.indexOf(scambiaCon || beforeId) : -1;
      if (i >= 0) zona.splice(i, 0, id);
      else zona.push(id);
    }
    const dopo = posizione(out, id);
    const ferma = da === dopo.zona && prima.posto === dopo.posto;
    if (!ferma || !blocca) out.bloccate = [...out.bloccate.filter((x) => x !== id), ...(blocca ? [id] : [])];
    out.bloccate = bloccateDi(out, out.bloccate);
    return out;
  }

  // ── per il registro dei cambi (#867.1): chi si è spostato, e come rimetterlo ──
  // Dove sta un'icona: la zona, l'icona che le sta dietro nella stessa zona (null: è l'ultima) e il posto, da 1.
  function posizione(layout, id) {
    for (const z of TUTTE) {
      const arr = layout && Array.isArray(layout[z]) ? layout[z] : [];
      const i = arr.indexOf(id);
      if (i >= 0) return { zona: z, davanti: arr[i + 1] || null, posto: i + 1, ...(bloccata(layout, id) ? { bloccata: true } : {}) };
    }
    // Un sito mai messo in barra non ha un posto salvato: sta in fondo all'elenco del «+».
    return unSito(id) && layout ? { zona: 'secondary', davanti: null, posto: ((layout.secondary || []).length || 0) + 1 } : null;
  }

  // Le zone della barra di partenza, o quelle di `mia`; la fila del tasto destro resta com'è. Un'icona portata dalla
  // barra alla fila ci resta: in due posti non può stare.
  function conBarra(layout, mia = DEFAULT) {
    const out = migra(layout).layout;
    const inFila = new Set(ZONE_FILA.flatMap((z) => out[z]));
    const buona = Object.fromEntries(ZONE.map((z) => [z, (Array.isArray(mia[z]) ? mia[z] : []).filter((id) => !inFila.has(id))]));
    return migra({ ...out, ...buona }).layout;
  }

  function sottosequenza(a, b) {
    const m = a.map(() => b.map(() => 0));
    const v = (i, j) => (i >= 0 && j >= 0 ? m[i][j] : 0);
    a.forEach((x, i) => b.forEach((y, j) => { m[i][j] = x === y ? v(i - 1, j - 1) + 1 : Math.max(v(i - 1, j), v(i, j - 1)); }));
    const ferme = new Set();
    for (let i = a.length - 1, j = b.length - 1; i >= 0 && j >= 0;) {
      if (a[i] === b[j]) { ferme.add(a[i]); i--; j--; } else if (v(i - 1, j) >= v(i, j - 1)) i--; else j--;
    }
    return ferme;
  }

  // Le icone che una scrittura ha spostato. `mossa` è quella che chi scrive dice di aver mosso: se basta lei a spiegare
  // il cambio è lei, perché fra due vicine scambiate il confronto da solo non sa quale sia partita.
  function spostate(prima, dopo, { mossa = null } = {}) {
    const a = migra(prima).layout;
    const b = migra(dopo).layout;
    const senza = (l, id) => TUTTE.map((z) => l[z].filter((x) => x !== id).join('|')).join('/');
    const cambiata = (id) => {
      const pa = posizione(a, id);
      const pb = posizione(b, id);
      return !!(pa && pb) && (pa.zona !== pb.zona || pa.posto !== pb.posto || pa.davanti !== pb.davanti);
    };
    if (esiste(mossa) && senza(a, mossa) === senza(b, mossa)) return cambiata(mossa) ? [mossa] : [];
    // Uno scambio come lo fa applicaPosa sposta due icone, e l'annullo le rimette tutte e due. Anche senza `mossa`: chi
    // annulla l'annullo non la dice. Due vicine restano una mossa sola.
    const diverse = TUTTE.flatMap((z) => (a[z].length === b[z].length ? a[z].map((x, i) => [x, b[z][i]]) : [[null, null]]))
      .filter(([x, y]) => !x || x !== y);
    if (diverse.length === 2 && diverse[0][0] && diverse[0][0] === diverse[1][1] && diverse[0][1] === diverse[1][0]) {
      const [x, y] = diverse[0];
      if (senza(a, x) !== senza(b, x)) return y === mossa ? [y, x] : [x, y];
    }
    const out = [];
    for (const z of TUTTE) {
      const comuni = (l) => l[z].filter((id) => posizione(a, id)?.zona === z && posizione(b, id)?.zona === z);
      const ferme = sottosequenza(comuni(a), comuni(b));
      for (const id of b[z]) {
        const pa = posizione(a, id);
        if (pa && (pa.zona !== z || !ferme.has(id))) out.push(id);
      }
    }
    return out;
  }

  // La posa che rimette `id` nella posizione `p` sulla disposizione di adesso: davanti alla stessa icona se sta
  // ancora in quella zona, se no allo stesso posto.
  function posaPer(layout, id, p) {
    if (!esiste(id) || !p || !ammessa(id, p.zona)) return null;
    const zona = migra(layout).layout[p.zona].filter((x) => x !== id);
    let beforeId = p.davanti && zona.includes(p.davanti) ? p.davanti : null;
    if (!beforeId && p.davanti && Number.isFinite(p.posto)) beforeId = zona[Math.max(0, p.posto - 1)] || null;
    return { id, target: p.zona, beforeId, blocca: p.bloccata === true };
  }

  // L'icona Aiuto dice cosa farà il clic (#1432): chiuso o ridotto apre, aperto detta, mentre detta ferma (anche
  // ridotto). Il clic lo decide la stessa funzione (Sidebar.passo). Le etichette sono chiavi i18n.
  const VOCE_IN_CORSO = Object.freeze({ avvio: 'voce_ferma', ascolta: 'voce_ferma', trascrive: 'voce_trascrivo', attesa: 'voce_annulla_invio' });
  function aspettoAiuto({ pannello = 'chiuso', voce = 'pronto', risposta = false } = {}) {
    const inCorso = Object.prototype.hasOwnProperty.call(VOCE_IN_CORSO, voce) ? VOCE_IN_CORSO[voce] : '';
    if (pannello !== 'chiuso' && inCorso) return { icona: 'mic', etichetta: inCorso, ascolta: voce !== 'attesa' };
    if (pannello === 'aperto') return { icona: 'mic', etichetta: 'voce_parla', ascolta: false };
    return { icona: 'filoLogo', etichetta: risposta ? 'aiuto_leggi_risposta' : 'menu_help', ascolta: false };
  }

  // La fila e l'«Altro…» di un contesto, con le sole icone che la persona vede (`vede(id)`: l'owner, l'Aiuto acceso…).
  function filaDi(layout, ctx, vede = () => true) {
    if (!tiene(CONTESTI, ctx)) return { fila: [], altro: [] };
    const l = migra(layout).layout;
    const ok = (id) => esiste(id) && vede(id);
    return { fila: l[zonaFila(ctx)].filter(ok), altro: l[zonaAltro(ctx)].filter(ok) };
  }

  // La riga del nome dei menu a icone, nelle pagine e nella finestra (#3069.1): `detto` è l'icona sotto il puntatore o
  // col fuoco, vuoto quando il puntatore lascia le icone. «Solo al passaggio» richiude dopo un'attesa che copre lo spazio
  // fra due icone; «sempre» torna subito a riposo. Senza riferimenti esterni: popup-menu.js ne porta il sorgente nella
  // finestra. Prove: tests/unit/seguiIlNome.test.mjs.
  function seguiIlNome(alPassaggio, { apri, chiudi, scrivi, riposo }) {
    let attesa = null;
    return function (detto) {
      if (alPassaggio) {
        clearTimeout(attesa);
        if (!detto) { attesa = setTimeout(chiudi, 120); return; }
        apri();
      }
      if (detto) scrivi(detto);
      else riposo();
    };
  }

  global.SN_DISPOSIZIONE_ICONE = {
    ZONE, IN_VISTA, GRUPPI, unSito, chiamaSiti, conBarra, ZONE_FILA, TUTTE, GLOBALI, ICONE, AZIONI, CONTESTI, DEFAULT, RITIRATE, AGGIUNTE, IN_CIMA, DOVE, VERBI, OGGETTI, COMUNI,
    AMBIGUE, verboDellEtichetta, voceScritta, unDisegnoUnIcona, tastiUnici, voceDellIcona, cellaDelMenu, colonneDelMenu, rigaDelNome, formeDelNome, partiDelRiposo,
    seguiIlNome, RESTA_MS,
    dettoARiposo, SOSTITUITE,
    noto, esiste, descrizione, ammessa, nome, risolvi, nelTastoDestro, nomeZona, parolaDove, zonaDaDove, zonaDellAzione, bloccoDellAzione, doveDaZona, contestoDiZona, zonaFila, zonaAltro, filaDi,
    valida, migra, applicaPosa, bloccata, conBlocco, aspettoAiuto, posizione, spostate, posaPer,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
