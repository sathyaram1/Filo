// Costanti globali, tutto sotto globalThis.SN_CONST. I modelli stanno in modelli.js e i prompt in prompts.js (#631):
// qui si riespongono, i prompt pigri. La politica sui modelli sta in politicaModelli.js. Sentinella: constantsDiviso.test.

(function (global) {
  'use strict';

  // In Node si carica da solo; in una pagina lo include l'HTML prima di questo (sentinella: politicaModelli.test).
  if (!global.SN_POLITICA_MODELLI && typeof require === 'function') require('./politicaModelli.js');
  const POLITICA = global.SN_POLITICA_MODELLI;
  if (!POLITICA) throw new Error('SN_POLITICA_MODELLI mancante: carica shared/politicaModelli.js prima di constants.js');
  if (!global.SN_MODELLI && typeof require === 'function') require('./modelli.js');
  if (!global.SN_MODELLI) throw new Error('SN_MODELLI mancante: carica shared/modelli.js prima di constants.js');

  const STORAGE_KEYS = {
    SETTINGS: 'settings',
    SAVED_PAGES: 'savedPages',
    // Le tolte di recente (#844.1): le voci com'erano, più `toltaAt`, dalla più recente; schema in services/savedPages.js.
    SAVED_PAGES_TOLTE: 'savedPagesTolte',
    // Dove stava la cronologia AI prima di avere file propri: serve alla migrazione
    // e al backup, in services/historyStore.js. Nessuno la scrive in storage.json.
    HISTORY: 'aiHistory',
    // #410.1 — scaricamenti nativi, sopravvive al riavvio; schema in services/downloads.js.
    DOWNLOADS: 'downloads',
    // §3.1 — dove stavano le tab archiviate prima di avere file propri: serve
    // solo alla migrazione in services/archivedTabs.js.
    ARCHIVED_TABS: 'archivedTabs',
    // Mazzi Commander, storage locale: services/deckStore.js.
    DECKS: 'decks',
    // Persistite perché il layout scelto a mano deve sopravvivere alla riapertura.
    DECKS_UI: 'decksUi',
    MANAGE_UI: 'manageUi',
    GESTIONE_APP: 'sn_gestione_app', // scritte da un modello: la forma sta in services/appGestione.js
    // Cache Scryfall: carte per id (prezzo con TTL) e simboli di mana (permanenti).
    SCRYFALL_CARDS: 'scryfallCards',
    SCRYFALL_SYMBOLS: 'scryfallSymbols',
    // Conteggio ristampe per nome carta, cache permanente.
    SCRYFALL_PRINTS: 'scryfallPrints',
    // Pareri LLM del deck builder: uno stantio resta visibile e marcato,
    // mai cancellato in automatico.
    DECK_OPINIONS: 'deckOpinions',
    // Cache auto-tag: SOLO tag context-free, permanente e cross-mazzo.
    DECK_TAG_CACHE: 'deckTagCache',
    // Cache filtro ricerca: il giudizio dipende solo da carta e criterio,
    // quindi permanente e cross-ricerca.
    DECK_SEARCH_CACHE: 'deckSearchCache',
    // Chat del banco di lavoro: { deckId → { messages, updatedAt } }, bolle come DATI (SN_DECK_CHAT).
    // Se ne va col mazzo. Vedi src/main/services/deckChats.js.
    DECK_CHATS: 'deckChats',
    // Chat pura (#1381): { id → conversazione } (SN_CHAT_PURA). Vedi src/main/services/chatPura.js.
    CHAT_PURA: 'chatPura',
    COSTS: 'costs',
    // Coda d'invio del feedback (#341): premuti «Invia» ma non ancora arrivati al server.
    // Persistiti, così i ritentativi del main sopravvivono al riavvio.
    FEEDBACK_OUTBOX: 'feedbackOutbox',
    RISPOSTE_PENDENTI: 'rispostePendenti', RIAPERTURE_PENDENTI: 'riaperturePendenti', // aspettano la fine della manutenzione (#2825)
    // Quando la bacheca è stata rimessa in pari l'ultima volta (data ISO). Da
    // lì riparte la domanda «cosa si è chiuso da allora?»: senza, ogni giro
    // rileggeva le ultime cinquecento chiusure per trovarci quasi sempre
    // niente. Persistita perché un riavvio non deve ricomprare quella pagina.
    FEEDBACK_SYNC_AT: 'feedbackSyncAt',
    // Percorsi condivisi dell'Aiuto in attesa di essere spediti (#584). Non è
    // una coda per la rete come quella sopra: è una coda che RITARDA apposta,
    // perché l'ora in cui Firestore riceve un percorso torna a chiunque legga
    // e, se coincidesse con la sessione, ricucirebbe i percorsi di una persona
    // su domini diversi. Array di
    // { id, domain, initialUrl, intent, steps, success, accodatoIl, nonPrimaDi }.
    PATHS_OUTBOX: 'pathsOutbox',
    BLOCKLIST: 'blocklist',
    // #754 — cosa Filo ha fatto col banner dei cookie di ogni sito ({ sito → { rejected, hidden, at } }): il sito
    // si ricorda il rifiuto e non rimostra il banner, quindi il menu della scheda lo legge da qui. Vedi tabs/tabCookies.js.
    COOKIE_SITES: 'cookieSites',
    AI_CACHE: 'aiCache',
    CLIPBOARD_HISTORY: 'clipboardHistory',
    PERSONAL_DICT: 'sn_personal_dict',
    AUTOCORRECT: 'sn_autocorrect',
    // #1447 — quello che il correttore impara dai rifiuti: conti di correzioni accettate, annullate e parole riscritte,
    // e le parole da non correggere più da sé (src/content/correttoreAutomatica.js).
    CORRETTORE_IMPARATO: 'sn_correttore_imparato',
    // Come si scrive in ogni sito, per non mettere le maiuscole dove si scrive tutto minuscolo (correttoreImpara.js).
    CORRETTORE_STILI: 'sn_correttore_stili',
    ICON_LAYOUT: 'sn_icon_layout',
    // Quante volte si è usata ogni icona del tasto destro, per contesto (#2556): da lì l'ordine. Resta su questo computer.
    ICON_USI: 'sn_icon_usi',
    // Tab aperti e indice dell'attivo, per riaprirli alla riapertura di Filo.
    OPEN_TABS: 'sn_open_tabs',
    // === Filo dashboard / memoria ===
    // Il vecchio registro grezzo (5000 voci, testi a 200 caratteri): il contesto è il filo (#868), e alla partenza
    // la chiave si toglie (ilFilo.js).
    FILO_RAW_LOG: 'filo_raw_log',
    // Le lezioni di prima delle memorie per argomento (#1565): alla partenza e dopo un import passano fra le preferenze e
    // la chiave si svuota (filoMemory.migraLezioni). Resta per i vecchi export.
    FILO_LESSONS_BUFFER: 'filo_lessons_buffer',
    // L'archivio delle chat di prima del filo (#525): alla partenza diventa segmenti del filo e la chiave sparisce
    // (src/main/services/ilFilo.js). Resta per i vecchi export, che portano le chat qui dentro.
    FILO_CHATS: 'filo_chats',
    // Moduli memoria long-term. Oggetto { PROFILO: string, PREFERENZE: string,
    // <ESPANSIONE>: string }. Le chiavi sono uppercase-ish per coerenza col prompt.
    FILO_MEMORY: 'filo_memory',
    // Il quaderno delle memorie (#872): da quali eventi del filo è nata ogni riga, e le righe tolte dall'utente
    // ({ righe: { MODULO: [{ testo, fonti, nata, corretta? }] }, nascoste: [...] }). Forma in src/shared/quaderno.js.
    FILO_MEMORY_FONTI: 'filo_memory_fonti',
    // Cache dell'ultimo output del Generatore Dashboard:
    // { ts, message: string, suggestions: [{icon,text,action,importance}] }
    FILO_DASHBOARD_CACHE: 'filo_dashboard_cache',
    // I compiti ricorrenti (#3452): { compiti: [...] }; forma in src/shared/compitiRicorrenti.js. Il profilo dei bonus non
    // sta qui: ha un file suo, cifrato, fuori dal backup.
    FILO_RICORRENTI: 'filo_ricorrenti',
    // Archivio appunti a cui nessuno scrive più: la chiave resta solo perché la migrazione
    // una-tantum (services/editorFiles.js) deve poterla leggere e svuotare.
    FILO_NOTES: 'filo_notes',
    // Timer attivi: array di {id, label, endsAt, paused?, remainingMs?}.
    FILO_TIMERS: 'filo_timers',
    // Avvisi di Filo: carte della colonna sinistra della home (#870). Array di {id, ts, kind, text, action?, dismissed?}.
    FILO_NOTIFICATIONS: 'filo_notifications',
    // Disposizione delle carte della home (#870): { versione, destra, tolte, sinistra, nascoste }.
    // La forma e le mosse stanno in src/shared/carteHome.js; la scrive solo src/main/services/carteHome.js.
    FILO_CARTE_HOME: 'filo_carte_home',
    // La partita di Scacchissimi da riprendere, come la vede la carta della home (#1378.1): { avversario, turni,
    // aggiornata } o assente. La partita vera la tiene il gioco; forma in src/shared/scacchissimi.js.
    SCACCHISSIMI_PARTITA: 'scacchissimi_partita',
    // La barra dei siti della nuova scheda (#1803): array di voci; forma e mosse in src/shared/barraSiti.js.
    FILO_BARRA_SITI: 'filo_barra_siti',
    // Quando il carosello dello sfondo (#3498) ha cambiato immagine l'ultima volta: { src, ultimo }.
    SFONDO_CAROSELLO: 'sfondo_carosello',
    // Stato sessione corrente dashboard: ultima interazione, contatori, ecc.
    FILO_SESSION: 'filo_session',
    // True quando la micro-intervista di benvenuto è FINITA (#524), non quando è cominciata:
    // chi chiude la finestra a metà la ritrova dov'era.
    FILO_WELCOMED: 'filo_welcomed',
    // Stato della micro-intervista (#524): { done, ticked, thread, startedAt, closedAt }.
    // La logica pura sta in src/shared/onboarding.js.
    FILO_ONBOARDING: 'filo_onboarding',
    // Ultima cartella del terminale, aggiornata a ogni `cd`: riaprendo Filo si riparte da lì
    // invece di tornare alla home (#259).
    FILO_TERMINAL_CWD: 'filo_terminal_cwd',
    // true dopo il primo comando che Filo propone o esegue in chat: la frase che
    // spiega il terminale si dice una volta sola, anche dopo un riavvio (#892).
    FILO_TERMINALE_SPIEGATO: 'filo_terminale_spiegato',
    // Gli autori di cui l'utente si è fidato e ciò che è arrivato da fuori col terminale (cloni, scaricati) (#1313).
    FILO_TERMINALE_FIDUCIA: 'filo_terminale_fiducia',
    // Mittenti e siti fidati (#534, forma in src/shared/fiducia.js).
    FILO_FIDUCIA: 'filo_fiducia',
    FILO_POSTA: 'filo_posta', // giro della posta (#535): casella, da dove riprendere, avvisi zittiti; le mail in postaArchivio.js
    // I siti (dominio registrabile) dove Filo ha visto un campo password o carta: restano delicati anche dopo un
    // riavvio, quando la scheda riaperta è già dentro l'area riservata e il campo non c'è più (#1004).
    SITI_CON_CAMPI: 'filo_siti_con_campi',
    // L'impronta dei pixel di screenshot e immagini copiate su una pagina delicata: incollate altrove, dopo anche un
    // riavvio, non vanno al modello che le descrive (#1274). Mai l'immagine.
    IMMAGINI_DELICATE: 'filo_immagini_delicate',
    // { versione } su cui l'utente ha premuto «Installa» da spento (#786): vale anche dopo un riavvio a metà scaricamento.
    AGGIORNAMENTO_CHIESTO: 'filo_aggiornamento_chiesto',
    ULTIMO_AGGIORNAMENTO: 'filo_ultimo_aggiornamento', // { versione, ora, daSolo }: quella in uso e da quando (#4296)
    // Ultima versione di cui l'utente ha chiuso il riquadro delle novità: da lì in poi i punti non li ha visti
    // (patchNotes.riquadro). Resta indietro quando una versione non racconta niente.
    LAST_SEEN_VERSION: 'filo_last_seen_version',
    // Regole proxy persistenti per dominio (#152): "questo sito sempre da
    // <paese>". Oggetto { <dominio registrabile>: { country, tier?, ts } }.
    // Alla navigazione verso il dominio la tab nasce già instradata da quel
    // paese (born proxied), e la regola sopravvive al riavvio dell'app.
    FILO_PROXY_RULES: 'filo_proxy_rules',
    // Siti che l'utente vuole sempre aperti (#823): { <host>: { ts } }. La pulizia delle schede non li archivia.
    FILO_KEEP_OPEN: 'filo_keep_open',
    // Lo zoom dato ai siti (#2815.1): { <host>: livello }, solo quelli lontani dal 100% e mai dall'incognito. La scrive
    // solo src/main/tabs/zoomPerSito.js; cancellare la cronologia di un sito toglie la sua voce.
    ZOOM_SITI: 'filo_zoom_siti',
    // Quante volte ogni voce di un menu a comparsa è stata scelta (#1129): { <menu>: { <url>: n } }. La più usata
    // si prepara nascosta all'apertura del menu (src/main/services/vociMenuUsate.js).
    VOCI_MENU_USATE: 'filo_voci_menu_usate',
    // Il registro dei cambi di prima (#867): alla partenza entra nel filo e la chiave sparisce (ilFilo.js). Resta per
    // i vecchi backup, che lo portano qui dentro e non lo importano.
    FILO_CAMBI: 'filo_cambi',
    // Modalità automatica (dashboard Gestione → tab Automazioni): switch owner-only
    // che attiva/disattiva l'operatività automatica di Filo (routine/red-team).
    // Booleano persistito; default false (spento).
    AUTO_MODE: 'filo_auto_mode',
    // Cache locali dei bilanci dei giri di correzione, uno per livello (tab
    // Automazioni, feedback #561). La FONTE DI VERITÀ è il doc Firestore
    // config/routines (campi `cap3`, `cap2`, `cap1`; li applica il
    // server quando registra la critica): queste chiavi servono solo a
    // mostrare subito un valore all'avvio / come ripiego offline.
    AUTOMATION_CAP3: 'filo_automation_cap3', // giri per i rilievi di livello 3
    AUTOMATION_CAP2: 'filo_automation_cap2', // giri per i rilievi di livello 2
    AUTOMATION_CAP1: 'filo_automation_cap1', // giri per i rilievi di livello 1
    AUTOMATION_TETTO_VERIFICHE: 'filo_automation_tetto_verifiche', // verifiche in tutto prima che si decida (#2338)
  };

  // Parametri delle automazioni configurabili dall'owner (tab Automazioni della
  // dashboard Gestione). Il RANGE dei bilanci del verificatore vive qui;
  // i NUMERI vivono solo nel doc `config/routines` che l'owner scrive dalla
  // dashboard: nel codice non c'è un default (decisione del 2026-09-16), i
  // nomi dei campi stanno in `src/shared/feedbackTransitions.js`
  // (VERIFIER_CAP_KEYS).
  const AUTOMATION = {
    // Lo 0 è un valore valido per tutti (per cap1 è quello di partenza: gli 1
    // da soli non si correggono); con cap3 a 0 il primo rilievo di livello 3
    // ferma subito la pratica.
    CAP_MIN: 0,
    CAP_MAX: 10,
    // Il tetto totale delle verifiche di un lavoro (`tettoVerifiche`, #2338): almeno una; lo stesso intervallo del server.
    TETTO_VERIFICHE_MIN: 1,
    TETTO_VERIFICHE_MAX: 50,
    // Il tetto giornaliero della spesa a consumo (`costiTettoGiorno`, #3116), in dollari: sopra, il server sveglia il
    // manutentore. Facoltativo: vuoto vuol dire nessun tetto (resta l'allarme sulla crescita).
    COSTI_TETTO_MIN: 1,
    COSTI_TETTO_MAX: 100000,
    // La soglia del conto Google (`googleSogliaGiorno`, #2824), in euro al giorno: al centesimo, perché un giorno vale 1-2 €.
    GOOGLE_SOGLIA_MIN: 0.01,
    GOOGLE_SOGLIA_MAX: 10000,
    // Quante sessioni delle routine possono lavorare insieme (config/routines,
    // campo `maxSessions`). Intervallo SUO, non quello dei bilanci qui sopra:
    // uno zero sarebbe un interruttore master di nascosto, e quello esiste già.
    MAX_SESSIONS_MIN: 1,
    // Il massimo è lo stesso del server (policy.MAX_SESSIONS_LIMIT): una prova del server li confronta.
    MAX_SESSIONS_MAX: 40,
    // Il freno d'emergenza dell'owner (SPEC-MANUTENTORE § 2): il server, senza il campo, ne lascia 20; quante ne
    // lavorano davvero lo sceglie il manutentore sotto questo numero.
    MAX_SESSIONS_DEFAULT: 20,
    // Il testo della fase 2 (istruzioni per chi corregge): stesso tetto del
    // server, che oltre taglia. La dashboard rifiuta il testo più lungo invece
    // di salvarlo mozzato in silenzio.
    FIX_INSTRUCTIONS_MAX: 8000,
    // Timeout di ogni giudice di sicurezza (secondi). I modelli "thinking"
    // ragionano per qualche secondo prima del verdetto: troppo basso e quel
    // giudice non risponde mai → panel parziale ("non filtrato"). Salvato in
    // config/supportModels (ms) e letto dal backend dei giudici.
    //
    // Il TETTO non è una preferenza estetica: è vincolato al tempo massimo che
    // la funzione cloud che gira il panel ha a disposizione (540s, il massimo
    // per un trigger Firestore). Il panel prova ogni giudice fino a 3 volte, e
    // il backend salta i tentativi che non ci starebbero nel tempo rimasto: con
    // 300s un giudice lentissimo fa un tentativo solo, ma lo fa davvero — che è
    // il punto di poter alzare il valore. Alzarlo oltre 300 qui SENZA alzare il
    // budget della funzione (filo-security: PANEL_BUDGET_MS + timeoutSeconds)
    // rimetterebbe l'impostazione nella condizione di prima: scrivibile ma non
    // rispettata.
    JUDGE_TIMEOUT_DEFAULT_S: 60,
    JUDGE_TIMEOUT_MIN_S: 10,
    JUDGE_TIMEOUT_MAX_S: 300,
    // Quante voci del log dei worker tenere: vive come campo del doc config/automation,
    // cappato per non gonfiare il documento. Stesso cap lato server.
    WORKER_LOG_CAP: 200,
  };

  const ACTIONS = {
    EXPLAIN: 'explain',
    EXPLAIN_DEEP: 'explain_deep',
    TRANSLATE_SELECTION: 'translate_selection',
    TRANSLATE_PAGE: 'translate_page',
    HELP: 'help',
    DESCRIBE_IMAGE: 'describe_image',
    TRANSCRIBE_IMAGE: 'transcribe_image',
    // #3489 — le foto: trovare i dati personali da coprire, e fare a parole ciò che fanno gli strumenti.
    PHOTO_DATA: 'photo_data',
    PHOTO_EDIT: 'photo_edit',
    // Serve un modello di TRASCRIZIONE, che ascolta e risponde col testo, non una chat.
    TRANSCRIBE_AUDIO: 'transcribe_audio',
    // Un modello di testo piccolo che ripulisce la frase trascritta sapendo dove andrà (#1369).
    DICTATION_CLEANUP: 'dictation_cleanup',
    // Serve un modello di sintesi vocale, altrimenti la lettura ripiega sulla voce del browser.
    TTS: 'tts',
    // I due controlli del correttore (#1446): il rapido trova gli errori, il ragionato i suggerimenti e i fatti.
    SPELLCHECK_SEMANTIC: 'spellcheck_semantic',
    SPELLCHECK_CONTEXT: 'spellcheck_context',
    EDIT_TEXT: 'edit_text',
    EXPLAIN_LINK: 'explain_link',
    // L'intento nasce da dati programmatici e un secondo LLM fa da garante (input: messaggi
    // raw, output: sì/no). Vedi pathsCollector.js.
    HELP_INTENT_GUESS: 'help_intent_guess',
    HELP_INTENT_JUDGE: 'help_intent_judge',
    // Agente conversazionale principale (barra input dashboard).
    FILO_CHAT: 'filo_chat',
    // Generatore dashboard (messaggio al centro + la carta «Filo ti suggerisce»).
    FILO_DASHBOARD: 'filo_dashboard',
    // La compattazione del filo (SPEC-CONTESTO fase 4): il tratto vivo più vecchio diventa righe delle ore; lo stesso
    // modello riordina le memorie oltre i loro tetti (fase 6).
    FILO_COMPATTAZIONE: 'filo_compattazione',
    // §2.1 — triage tab: l'LLM decide in batch su tutte le schede, non una per una.
    FILO_TAB_TRIAGE: 'filo_tab_triage',
    // §3.1/§3.2 — riassunto di una pagina alla chiusura (per archivio + embedding).
    FILO_TAB_SUMMARY: 'filo_tab_summary',
    // #525 — alla chiusura di una chat con Filo: titolo breve + tipo ('conversazione' da rileggere oppure 'comando' di
    // servizio). Una sola chiamata a un modello economico per entrambe le cose.
    FILO_CHAT_TRIAGE: 'filo_chat_triage',
    // #1376 — corsia veloce della chat: un classificatore a domande chiuse legge il messaggio mentre il modello pensa.
    FILO_CHAT_CORSIA: 'filo_chat_corsia',
    // §3.2 — re-rank LLM dei top-K risultati della ricerca semantica.
    FILO_TAB_SEARCH: 'filo_tab_search',
    // Deck builder: traduce query secche o frasi in query Scryfall o selezione da un altro mazzo. Output JSON tipizzato.
    DECKS_CHAT: 'decks_chat_ai',
    // Chat pura (#1381): una conversazione isolata col modello scelto per lei. Il modello di questa funzione è solo
    // quello di partenza di una conversazione nuova; vuoto, quello della chat.
    CHAT_PURA: 'chat_pura_ai',
    // Scacchissimi (#1378): la mossa del modello sfidato, scelto nel gioco per la partita, e la chat d'aiuto. Il modello
    // di questa funzione è il primo proposto nel gioco e quello dell'aiuto fuori da una sfida; vuoto, quello della chat.
    SCACCHISSIMI: 'scacchissimi_ai',
    // I commenti di una pagina raccolti tutti (#3063), letti a pezzi e riassunti: vuoto, il modello della chat.
    COMMENTI_RIASSUNTO: 'commenti_riassunto',
    // Parere carta-vs-mazzo: batch su richiesta, con cache per (carta, versione mazzo).
    DECKS_OPINION: 'decks_opinion_ai',
    // Auto-tag: LLM economico in batch, cache permanente per i tag context-free.
    DECKS_AUTOTAG: 'decks_autotag_ai',
    // Filtro semantico: la chat cerca largo su Scryfall, questo LLM economico giudica carta per carta.
    DECKS_SEARCH_FILTER: 'decks_search_filter_ai',
    // Giudice dei siti pericolosi: solo metadati, mai il contenuto della pagina.
    SAFEBROWSE_JUDGE: 'safebrowse_judge',
    // #4500 — il guardiano: gli indirizzi scritti da Filo e i ricordi, giudicati da chi non ha letto le pagine.
    GUARDIANO: 'guardiano',
    // Classificatore della coda ambigua del rilevamento geo-block.
    GEOBLOCK_CLASSIFY: 'geoblock_classify',
    // #984 — la categoria di siti scritta a parole che le parole chiave non riconoscono: a quale elenco noto corrisponde.
    CATEGORIA_SITI: 'categoria_siti',
    // #985 — una pagina che nessun elenco conosce: da indirizzo e inizio, è di una categoria bloccata?
    CATEGORIA_PAGINA: 'categoria_pagina',
    FEEDBACK_TITLE: 'feedback_title', // titolo breve, generato all'invio
    // L0 (#1403): la rilettura del feedback prima dell'invio, il testo e le immagini (servono modelli che le leggono).
    FEEDBACK_L0: 'feedback_l0',
    FEEDBACK_L0_IMMAGINI: 'feedback_l0_immagini',
    // Titolo di un documento: l'editor non usa lo slot di «Spiega», o cambiarne uno cambierebbe l'altro.
    EDITOR_TITLE: 'editor_title',
    EDITOR_SUMMARY: 'editor_summary', // riassunto automatico di un documento dell'editor
    // Ricerca «a senso» fra i feedback nella dashboard di gestione.
    MANAGE_SEARCH: 'manage_search',
    // Il classificatore della stessa ricerca: legge i feedback in parallelo e dice quali corrispondono (#1118).
    MANAGE_SEARCH_CLASSIFY: 'manage_search_classify',
    GESTIONE_APP: 'gestione_app', GESTIONE_GIUDIZIO: 'gestione_giudizio', // (#4302) chi scrive le app, chi classifica i feedback
    // Embedding dei riassunti delle schede archiviate, base della ricerca semantica nell'archivio.
    ARCHIVE_EMBED: 'archive_embed',
    // Modello del pulsante «Prova» delle chiavi: una richiesta brevissima per misurare latenza e velocità.
    PROVIDER_TEST: 'provider_test',
    // Nome sensato a un file dell'utente dal suo contenuto (#950): legge l'inizio del testo o una miniatura.
    FILE_NAME: 'file_name',
    // Icona e nome leggibile di un dispositivo Bluetooth abbinato (#2395): una chiamata per dispositivo nuovo.
    BT_DISPOSITIVO: 'bluetooth_device',
    // Icona e nome leggibile di una rete Wi-Fi (#2400): una chiamata per rete, e una seconda quando la si usa.
    WIFI_RETE: 'wifi_network',
    // Una volta al giorno Filo rilegge la giornata (#3450): gli argomenti stanno in src/argomenti/.
    RIFLESSIONE: 'riflessione',
    // Un compito che l'utente fa rifare a Filo ogni tanto (#3452): cerca sul web, legge, riporta solo il nuovo.
    COMPITO_RICORRENTE: 'compito_ricorrente',
    POSTA_GIRO: 'posta_giro', // una mail letta in sottofondo (#535)
    // Il suggerimento dell'app Batteria (#2407): fra le mosse che allungano la durata sceglie se e quale proporre.
    BATTERIA_CONSIGLIO: 'battery_advice',
    SALUTE_COMPUTER: 'salute_computer', // cosa vale la pena sistemare e come dirlo (#4268)
    // Un riquadro di terzi rotto dai cookie che le regole non riconoscono (#760): un modello guarda la sua immagine.
    EMBED_COOKIE_CHECK: 'embed_cookie_check',
    // Un'immagine creata su richiesta in chat (#2272): un modello che restituisce immagini.
    IMAGE_GEN: 'image_gen',
    // Quali link a schermo fanno un'azione invece di aprire una pagina (#1985): una chiamata per lotto, prima del precarico.
    PRECARICO_LINK: 'prefetch_link_judge',
    // Una scheda aperta dalla pagina la voleva l'utente, o è pubblicità sul suo clic (#3254): una chiamata per scheda, mentre è nascosta.
    SCHEDA_PAGINA: 'page_tab_judge',
  };

  const MODELLI = global.SN_MODELLI.crea({ ACTIONS, POLITICA });
  const { PROVIDER_SORTS, DEFAULT_PROVIDER, DEFAULT_EXCLUDED_PROVIDERS, DEFAULT_MODELS, DEFAULT_MODEL_REGISTRY } = MODELLI;

  // I tempi del microfono (settings.dictation). Nelle chat sotto un secondo di pausa ogni respiro chiude la frase, oltre
  // otto sembra rotto; `lungoSec` chiude «Detta», e il suo tetto evita un microfono dimenticato acceso per ore. PURA.
  const DICTATION_LIMITS = Object.freeze({ silenceSec: [1, 8, 2], cancelSec: [0, 10, 2.5], lungoSec: [10, 600, 60] });
  function dictationTimes(d) {
    const out = {};
    for (const [k, [min, max, def]] of Object.entries(DICTATION_LIMITS)) {
      const n = Number(d && d[k]);
      out[k] = d && d[k] !== '' && d[k] != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    }
    return out;
  }

  const oggetto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const pieno = (v) => typeof v === 'string' && v.trim() !== '';

  // I campi del proxy nelle impostazioni, uno per tier (proxyTab.TIERS): li leggono i segreti e l'importazione.
  const CAMPI_PROXY = Object.freeze(['datacenter', 'residential']);

  // L'unica lettura di un proxy (#2134.2), di chi si collega e di chi ne custodisce i segreti: una password usata è
  // sempre custodita. Forme: «[utente[:password]@]host[:porta]» e quella degli elenchi «host:porta:utente:password»
  // (#905.4), dove l'utente può essere un indirizzo email e l'host un IPv6 fra quadre (#2646.1). Senza schema socks5 (i
  // nomi li risolve il proxy), http con le credenziali, che Chromium coi socks non manda: è un'ipotesi, `senzaSchema`
  // la segnala a chi può chiederlo al fornitore (proxyTab.resolveSentito). `uso`: { proxyRules, auth }; `scritte`: le
  // credenziali come sono nel testo e l'indirizzo `senza`. PURA.
  const SCHEMA_PROXY = /^([a-z][a-z0-9+.-]*):\/\//i;
  // L'utente non comincia con @: «utente:1234@host:porta» resta un indirizzo con le credenziali, non un elenco.
  const FORMA_ELENCO = /^(\[[0-9a-f:.]+\]|[^\s:/?#@[\]]+):(\d{1,5}):([^:/?#@\s][^:/?#]*):(.+)$/i;
  const CREDENZIALI_URL = /^([^/?#]+)@/;
  // Una riga che si legge nei due modi («mario:123:x@gate.it:8080») vale nel modo in cui il fornitore ha un indirizzo
  // vero: con un punto, fra quadre o localhost.
  const INDIRIZZO_VERO = /^(\[[0-9a-f:.]+\]|localhost|[^\s:/?#@[\]]*\.[^\s:/?#@[\]]*)$/i;
  const FINE_URL = /@(\[[0-9a-f:.]+\]|[^\s:/?#@[\]]+):\d{1,5}$/i;
  function elencoVero(el, resto) {
    if (!el || INDIRIZZO_VERO.test(el[1])) return el;
    const u = FINE_URL.exec(resto);
    return u && INDIRIZZO_VERO.test(u[1]) ? null : el;
  }
  const HOST_IN_CODA = /^(\[[0-9a-f:.]+\]|[^\s:/?#@[\]]+)(:\d{1,5})?([/?#].*)?$/i;
  const decodifica = (x) => { try { return decodeURIComponent(x); } catch (_) { return x; } };
  // Una riga che Filo non sa leggere si custodisce intera (#2646.3), ma non il suo host: le finestre del confronto
  // fermerebbero una visita al fornitore. L'host è dopo l'ultima @, se lì ce n'è uno, se no in testa fino ai primi due
  // punti; la password presunta è l'ultimo pezzo dopo i due punti, come nelle due forme che Filo legge.
  function senzaHost(resto) {
    const at = resto.lastIndexOf('@');
    const c = resto.indexOf(':');
    const parte = at > 0 && HOST_IN_CODA.test(resto.slice(at + 1)) ? resto.slice(0, at) : c > 0 ? resto.slice(c + 1) : resto;
    const coda = parte.slice(parte.lastIndexOf(':') + 1);
    return { credenziali: parte, password: /^\d*$/.test(coda) ? '' : coda, senza: '', intera: true };
  }
  function leggiProxy(v) {
    if (!pieno(v)) return null;
    const t = v.trim();
    const sm = SCHEMA_PROXY.exec(t);
    const resto = sm ? t.slice(sm[0].length) : t;
    const davanti = sm ? sm[0] : '';
    const el = elencoVero(FORMA_ELENCO.exec(resto), resto);
    let scritte = null;
    if (el) scritte = { credenziali: `${el[3]}:${el[4]}`, password: el[4], senza: `${davanti}${el[1]}:${el[2]}` };
    else {
      const m = CREDENZIALI_URL.exec(resto);
      const i = m ? m[1].indexOf(':') : -1;
      if (m) scritte = { credenziali: m[1], password: i >= 0 ? m[1].slice(i + 1) : '', senza: davanti + resto.slice(m[0].length) };
    }
    const schema = sm ? sm[1] : (scritte ? 'http' : 'socks5');
    let uso = null;
    let letta = false;
    try {
      const u = new URL(el ? `${schema}://${el[1]}:${el[2]}` : `${schema}://${resto}`);
      // Senza schema una @ dopo l'host è di credenziali lette male: «mario:12/ss@host» sarebbe host «mario», porta 12.
      letta = !!u.hostname && (!!el || !!sm || !`${u.pathname}${u.search}${u.hash}`.includes('@'));
      if (u.hostname) {
        const auth = el ? { username: el[3], password: el[4] }
          : u.username ? { username: decodifica(u.username), password: decodifica(u.password || '') } : null;
        uso = { proxyRules: `${u.protocol.replace(/:$/, '')}://${u.port ? `${u.hostname}:${u.port}` : u.hostname}`, auth };
      }
    } catch (_) {}
    if (!letta) return { uso: null, scritte: senzaHost(resto) };
    if (!scritte && uso && uso.auth) {
      scritte = { credenziali: `${uso.auth.username}:${uso.auth.password}`, password: uso.auth.password, senza: uso.proxyRules };
    }
    return { uso, scritte, senzaSchema: !sm };
  }

  // Utente e password di un proxy come sono scritti: { credenziali, password, senza }, null se non ce ne sono. Di una
  // riga che non si legge, `intera`: `senza` è vuoto, e l'esportazione toglie il campo come una chiave. PURA.
  function credenzialiProxy(v) {
    const p = leggiProxy(v);
    return p && p.scritte;
  }

  // I valori segreti di un proxy, gli stessi per uscite, modelli ed esportazione (#2134): la coppia utente:password, la
  // password com'è scritta, decodificata e come la manda chi si collega. `password: true` le dà la soglia delle
  // password. PURA.
  function segretiDelProxy(v) {
    const p = leggiProxy(v);
    const c = p && p.scritte;
    if (!c) return [];
    const out = [{ valore: c.credenziali }];
    const visti = new Set([c.credenziali]);
    const usata = p.uso && p.uso.auth ? p.uso.auth.password : '';
    for (const x of [c.password, decodifica(c.password), usata]) {
      if (!x || visti.has(x)) continue;
      visti.add(x);
      out.push({ valore: x, password: true });
    }
    return out;
  }

  // Chiavi di storage.json che restano al main: nessuna pagina filo:// le legge o le scrive, l'esportazione non le
  // porta nemmeno con le chiavi (#1042: la privata dei feedback, se un vecchio Filo l'ha lasciata lì).
  const CHIAVI_STORAGE_SOLO_MAIN = Object.freeze(['feedbackPrivateKey']);

  // L'accesso non riuscito senza un perché dal main (il canale è caduto): bacheca e Gestione dicono la stessa cosa.
  const FRASE_ACCESSO_FALLITO = 'Accesso non riuscito: riprova.';

  // I posti dei segreti dell'utente nelle impostazioni, come percorsi: l'esportazione li porta solo se chiesto (#905),
  // i segreti custoditi li tengono fuori da uscite e prompt (#2134), e sul disco vanno cifrati col portachiavi
  // (#905.1). Un proxy con utente e password vale quanto una chiave API. PURA.
  function percorsiSegreti(s) {
    const out = [];
    if (!oggetto(s)) return out;
    if (oggetto(s.apiKeys)) for (const k of Object.keys(s.apiKeys)) out.push(['apiKeys', k]);
    if (oggetto(s.proxy)) for (const k of CAMPI_PROXY) if (credenzialiProxy(s.proxy[k])) out.push(['proxy', k]);
    const sb = oggetto(s.security) ? s.security.safeBrowse : null;
    if (oggetto(sb) && 'safeBrowsingKey' in sb) out.push(['security', 'safeBrowse', 'safeBrowsingKey']);
    return out;
  }
  // Sul disco i segreti fuori da apiKeys stanno cifrati in questo campo delle impostazioni (src/main/shim/storage.js).
  const CAMPO_SEGRETI_CIFRATI = 'segretiEnc';
  // Gli stessi posti come [oggetto, campo], per chi li toglie o li sostituisce.
  function campiSegreti(s) {
    return percorsiSegreti(s).map((p) => [p.slice(0, -1).reduce((o, k) => o[k], s), p[p.length - 1]]);
  }
  function haSegreti(s) {
    return campiSegreti(s).some(([o, k]) => pieno(o[k]));
  }

  // ─── IL SISTEMA SU CUI GIRA FILO, DETTO AL MODELLO ─────────────────────────
  // Filo lancia comandi da terminale e legge file per percorso: due cose che
  // hanno una forma DIVERSA su Windows, Mac e Linux. Finché il prompt non lo
  // diceva, il modello poteva solo indovinare — e l'unico esempio di percorso
  // che vedeva era `C:\Users\...`, quindi su un Mac indovinava Windows e
  // proponeva comandi e percorsi che lì non esistono.
  //
  // Sta nella parte FISSA del prompt (non nel contesto): il sistema di una
  // macchina non cambia fra un messaggio e l'altro, quindi non rompe il riuso
  // della cache. Il valore arriva dal main process (process.platform): questo
  // file gira anche nelle pagine, dove `process` non c'è.
  const SISTEMI = {
    darwin: {
      nome: 'macOS (un Mac)',
      percorsi: 'percorsi in stile Unix, con le barre in avanti: `/Users/anna/Downloads/estratto-conto.pdf`, o `~/Downloads/...`',
      esempioPercorso: '/Users/anna/Downloads/estratto-conto.pdf',
      shellPref: '"sh" | "bash"',
    },
    win32: {
      nome: 'Windows',
      // Vale per PowerShell e cmd; in bash si scrive `./`.
      chiamaQui: 'un programma o uno script della cartella di lavoro si chiama con `.\\` davanti (`.\\gradlew build`), anche in cmd',
      percorsi: 'percorsi in stile Windows, con la lettera di unità e le barre rovesciate: `C:\\Users\\anna\\Downloads\\estratto-conto.pdf`',
      esempioPercorso: 'C:\\\\Users\\\\anna\\\\Downloads\\\\estratto-conto.pdf',
      shellPref: '"powershell" | "cmd" | "bash"',
    },
    linux: {
      nome: 'Linux',
      percorsi: 'percorsi in stile Unix, con le barre in avanti: `/home/anna/Downloads/estratto-conto.pdf`, o `~/Downloads/...`',
      esempioPercorso: '/home/anna/Downloads/estratto-conto.pdf',
      shellPref: '"sh" | "bash"',
    },
  };

  // Windows è il ripiego, dove Filo è nato e dove sta la maggioranza: con un `platform`
  // sconosciuto meglio il comportamento di prima che nessun comportamento.
  function descriviSistema(platform) {
    return SISTEMI[platform] || SISTEMI.win32;
  }

  // Rende inerte come STRUTTURA un testo di terzi prima che entri in un prompt: una riga
  // sola, niente caratteri di controllo né segni invisibili, lunghezza massima (#584).
  const SEGNI_INVISIBILI_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufe00-\ufe0f\ufeff]|[\u{E0000}-\u{E007F}]/gu;

  function unaRigaDiDati(testo, max) {
    return String(testo == null ? '' : testo)
      .replace(SEGNI_INVISIBILI_RE, '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, Number.isFinite(max) && max > 0 ? max : 4000);
  }

  // La porta unica del contenuto esterno (#593): tutto ciò che entra in un
  // prompt senza essere stato scritto da Filo o dall'utente che sta parlando
  // adesso passa da `SN_ESTERNO.imbusta`. Si prende al momento dell'uso: in
  // Node questo file se lo carica da solo, in una pagina filo:// lo porta lo
  // <script> che sta subito dopo constants.js. Se manca, meglio fermarsi con un
  // errore chiaro che spedire a un modello del testo di terzi senza busta.
  function esterno() {
    if (!global.SN_ESTERNO && typeof require === 'function') {
      require('./contenutoEsterno.js');
    }
    if (!global.SN_ESTERNO) {
      throw new Error('SN_ESTERNO mancante: carica shared/contenutoEsterno.js prima di constants.js');
    }
    return global.SN_ESTERNO;
  }

  // L'id del modello si scrive a mano nelle Opzioni e nella chat diventa «il tuo
  // nome»: ci entra solo se ha la forma di un id, mai come frase (#592), e nel suo recinto (#592.3).
  const ID_MODELLO_RE = /^[A-Za-z0-9~_][A-Za-z0-9._:\/@+~-]{0,199}$/;
  function rigaNomeModello(id) {
    const nome = typeof id === 'string' ? id.trim() : '';
    if (!ID_MODELLO_RE.test(nome)) return '';
    return `${esterno().imbusta({ tipo: 'NOME_MODELLO', testo: nome, conIntestazione: true, unaRiga: true })}\n\n`;
  }

  // Dove comincia, nei prompt con istruzioni di sistema, la parte che dice cosa
  // NON è un ordine: lo stile dell'utente entra subito prima (injectAgentStyle).
  const SEZIONE_SICUREZZA_AIUTO = '# Sicurezza\n';
  // Il genere di chi usa Filo (#1593, D-65): si capisce da come parla di sé e si ricorda in Memoria; finché non si sa,
  // forme che non lo chiedono. Lo leggono le chat delle pagine (in STILE_RISPOSTE), la home e la chat, che lo ha nel
  // richiamo in fondo al CONTESTO, accanto alla memoria (la sua parte fissa ha un tetto: tests/unit/tettiDelContesto).
  const GENERE_UTENTE =
    `Il genere dell'utente lo conosci da due fonti sole: una riga della sua MEMORIA su come parla di sé, o il messaggio a cui rispondi, se lì parla di sé con una parola che lo mostra («sono stanca»: femminile; «sono preparato»: maschile). Allora usalo, anche negli aggettivi e nei participi. Altrimenti non lo sai, e il maschile di serie dell'italiano qui è un errore: niente «benvenuto», «sicuro?», «sei pronto», «sii te stesso», niente «-o/-a» né le due forme insieme («fiero o fiera»), niente femminile a caso. Gira la frase: «ti do il benvenuto», «te la senti?», «ci sei?», «sii come sei», «hai fatto tutto tu». Non dedurlo dal nome, dalle conversazioni passate o da quello che fa: se la memoria non ne parla, o l'utente ha tolto quella riga, il genere non lo sai.\n`;
  // Dove il system della chat smette di essere uguale da un messaggio all'altro: il punto di cache sta prima
  // (SN_FILO_CONTESTO.pianoDellaCache). Sentinella: tests/unit/puntiDiCache.test.mjs.
  const INIZIO_ACCOGLIENZA = '═══ STAI ACCOGLIENDO QUESTO UTENTE';
  const INIZIO_CONTESTO_CHAT = '═══ CONTESTO (cambia a ogni messaggio) ═══';
  // Dove comincia il CONTESTO dell'utente (blocco 3, fotografato fino al prossimo riassunto): il primo punto di cache
  // sta subito prima. E nei messaggi del tratto vivo, dove cominciano quello che scrive Filo e quello dell'utente.
  const INIZIO_PARTE_UTENTE = '═══ CONTESTO (lo scrive Filo';
  const INIZIO_DA_FILO = '═══ DA FILO, PRIMA DI QUESTO MESSAGGIO ═══';
  const INIZIO_MESSAGGIO_UTENTE = '═══ IL MESSAGGIO DELL\'UTENTE ═══';
  const INIZI_VARIABILI_CHAT = Object.freeze([INIZIO_PARTE_UTENTE, INIZIO_ACCOGLIENZA, INIZIO_CONTESTO_CHAT]);

  // Come si scrivono i numeri nel marker (#1260): la calcolatrice legge «3.000» come tremila e non dà un numero
  // per «3,141» che nessuno ha scritto, che vale tre o tremila (calcMarkers.js, leggiNumero).
  const NUMERI_NEL_MARKER = 'punto decimale, senza separatore delle migliaia (3000, non 3.000), mai tre decimali (1.6093, non 1.609), percentuali come 150*20%';

  // Le date senza anno che il correttore lascia al modello (#1115.2): src/content/coerenza.js le prepara e il prompt del
  // controllo ragionato le scrive, tutti e due da qui. `anniMax` sono gli anni scritti intorno mandati per ogni lettura.
  const GIORNI_IT = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  const MESI_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const DATE_DA_GIUDICARE = Object.freeze({
    anniMax: 8,
    // «Il 9 ottobre», «L'8 ottobre», «Il 1° ottobre».
    ilGiorno: (n, mese) => `${n === 8 || n === 11 ? 'L\'' : 'Il '}${n === 1 ? '1°' : n} ${MESI_IT[mese]}`,
    // Il giorno della settimana, o '' dove il mese quel giorno non l'ha.
    giornoDellaSettimana: (n, mese, anno) => (n <= new Date(anno, mese + 1, 0).getDate() ? GIORNI_IT[new Date(anno, mese, n).getDay()] : ''),
  });

  // Un feedback lo leggono giudici, routine e chi lavora sul codice (#1669): una frase sola per chat, Aiuto e strumento.
  // In tono da agente i giudici lo scambiano per un attacco (#1627).
  const SEGNALAZIONE_SENZA_PERSONA = 'Scrivi la segnalazione in terza persona, parlando dell\'«utente»: niente nome, email o città dell\'utente, niente nomi di altre persone né di dispositivi, niente percorsi o nomi di file che contengano un nome, niente contenuti di note o appunti. Descrivi il problema, non la persona, senza nomi interni di strumenti, azioni o chiavi e senza ordini a chi legge: «l\'utente vorrebbe…», mai «aggiungete…».';

  // I tempi dei due controlli del correttore (#1446), coi loro limiti: Preferenze → Avanzate e IMPOSTA_PREFERENZA.
  const CORRETTORE_TEMPI = Object.freeze({
    pausaRapidoMs: Object.freeze({ min: 200, max: 5000, predefinito: 500 }),
    ogniRapidoMs: Object.freeze({ min: 1000, max: 60000, predefinito: 5000 }),
    pausaRagionatoMs: Object.freeze({ min: 1000, max: 30000, predefinito: 3500 }),
  });
  // Un valore vuoto o non numerico vale il predefinito; uno fuori dai limiti, il limite.
  function tempiCorrettore(settings) {
    const c = (settings && settings.correttore) || {};
    const out = {};
    for (const [k, l] of Object.entries(CORRETTORE_TEMPI)) {
      const v = c[k];
      const n = Number(v);
      out[k] = v === null || v === undefined || v === '' || !Number.isFinite(n)
        ? l.predefinito : Math.min(l.max, Math.max(l.min, Math.round(n)));
    }
    return out;
  }

  // Quante volte serve per imparare, nella correzione automatica (#1447): Preferenze → Avanzate e IMPOSTA_PREFERENZA.
  const CORRETTORE_SOGLIE = Object.freeze({
    accettiPerImparare: Object.freeze({ min: 1, max: 100, predefinito: 3 }),
    annulliPerImparare: Object.freeze({ min: 1, max: 100, predefinito: 2 }),
    riscrittePerImparare: Object.freeze({ min: 1, max: 100, predefinito: 3 }),
  });
  function soglieCorrettore(settings) {
    const c = (settings && settings.correttore) || {};
    const out = {};
    for (const [k, l] of Object.entries(CORRETTORE_SOGLIE)) {
      const v = c[k];
      const n = Number(v);
      out[k] = v === null || v === undefined || v === '' || !Number.isFinite(n)
        ? l.predefinito : Math.min(l.max, Math.max(l.min, Math.round(n)));
    }
    return out;
  }

  const DEFAULT_SETTINGS = {
    provider: DEFAULT_PROVIDER,
    // Quanto Filo fa da solo (src/shared/autonomia.js).
    autonomia: { livello: 'default' },
    // #811 — il consiglio a chi conferma tutto al volo (src/shared/consiglioAutonomia.js): «Non dirmelo più» lo spegne.
    consiglioAutonomia: { attivo: true },
    // "Usa modelli predefiniti": quando true (default), Filo funziona da subito
    // con la config e le chiavi predefinite condivise, senza che l'utente debba
    // impostare nulla. Le altre impostazioni modelli/chiavi restano nascoste
    // finché l'utente non disattiva questo switch dalle Opzioni.
    useDefaultModels: true,
    // #818 — il modello scelto da chi usa Filo per una funzione sola, sopra i predefiniti: { [azione]: 'nick, nick' }.
    // Vale solo coi predefiniti accesi e coi nickname del loro registro; '' toglie la scelta.
    modelliScelti: {},
    // "Solo modelli a pesi aperti": quando true, Filo rifiuta OGNI modello
    // proprietario — Anthropic compresa — e lavora solo con modelli a pesi
    // aperti serviti da fornitori indipendenti. Vale anche con "usa modelli
    // predefiniti" attivo (cioè con la chiave di Filo): è una scelta di chi usa
    // Filo, non una preferenza che la config condivisa può scavalcare.
    openWeightsOnly: false,
    // #962 — con una chiave OpenRouter propria, le richieste pagate con lei partono senza la lista dei fornitori
    // esclusi. Spento di serie: chi ha messo la chiave solo per non consumare la sua settimana resta coperto.
    ownKeyAllProviders: false,
    // Come OpenRouter ordina gli host per chi usa Filo: '' lascia la scelta della config condivisa,
    // altrimenti una di PROVIDER_SORTS. Sta sopra anche all'ordinamento dei singoli modelli predefiniti.
    ordineHost: '',
    apiKeys: {
      openrouter: '',
      // Web search primaria della sidebar Aiuto; senza chiave si ricade su DuckDuckGo.
      tavily: '',
    },
    models: { ...DEFAULT_MODELS },
    modelRegistry: { ...DEFAULT_MODEL_REGISTRY },
    // NB: la politica sui fornitori (excludedProviders / providerSort) NON vive
    // qui: è una regola di Filo sourced dai default condivisi (costante ⊕
    // Firestore config/models), applicata in withDefaults. Metterla in
    // DEFAULT_SETTINGS la congelerebbe nello storage utente, impedendo
    // l'aggiornamento senza codice. Vedi DEFAULT_EXCLUDED_PROVIDERS.
    // Esiti del pulsante «Prova» sui modelli predefiniti, per nickname: la
    // misura è di chi l'ha fatta (la config condivisa è in sola lettura), e
    // senza un posto dove tenerla spariva al ricaricamento della pagina.
    defaultModelTests: {},
    // Costi stimati per 1M token (input/output) in USD. Valori indicativi.
    pricing: {
      'anthropic/claude-haiku-5.5': { input: 0.10, output: 0.50 },
      // Resta per chi l'ha scelto a mano: si vende ancora.
      'anthropic/claude-haiku-4.5': { input: 1.00, output: 5.00 },
      'deepseek/deepseek-v4-flash': { input: 0.09, output: 0.18 },
      'moonshotai/kimi-k2.6': { input: 0.95, output: 4.00 },
      'google/gemma-4-31b-it': { input: 0.10, output: 0.30 },
      'google/gemma-4-26b-a4b-it': { input: 0.04, output: 0.12 },
      'deepseek/deepseek-v4-pro': { input: 0.40, output: 0.80 },
    },
    monthlyLimitEur: 5,
    // L'avviso accanto a un modello che costa più di `soglia` volte il predefinito della funzione (#819); 0 = mai.
    costoModelli: { soglia: 5 },
    // Tasso di conversione USD->EUR usato per la stima costi (i prezzi provider sono in USD)
    usdToEur: 0.92,
    blocklist: [],
    // Siti dove il tasto destro apre il menu del sito e quello di Filo sta a Shift (#975).
    menuDelSito: { siti: [] },
    // Interruttori di funzione: Preferenze → Avanzate e IMPOSTA_PREFERENZA. Il vecchio `help: false` di serie dei file
    // di dati lo riaccende src/main/services/interruttoreAiuto.js (#841). Il correttore
    // (#1446): spellcheck sono gli errori, spellcheckContext i suggerimenti; la migrazione da blu e ocra sta in
    // src/main/services/correttoreMigrazione.js.
    featureFlags: {
      help: true,
      spellcheck: true,
      spellcheckContext: true,
    },
    // #1446 — la parte del modello degli errori (spenta resta il solo codice), le parole grammaticali ripetute del
    // codice e i tempi dei due controlli (limiti in CORRETTORE_TEMPI). #1447 — la correzione automatica a fine parola,
    // accesa di serie, e quante volte serve per imparare (limiti in CORRETTORE_SOGLIE). #1448 — i segnaposti, e la loro ricerca sul web.
    correttore: {
      modelloErrori: true, ripetizioni: true, pausaRapidoMs: 500, ogniRapidoMs: 5000, pausaRagionatoMs: 3500,
      automatica: true, accettiPerImparare: 3, annulliPerImparare: 2, riscrittePerImparare: 3,
      segnaposti: true, segnapostiWeb: true,
    },
    // Tema: 'system' | 'light' | 'dark'
    theme: 'system',
    // Override dei token estetici (#146.1): il registro vive in themeTokens.js.
    // La chiave è in REPLACE_KEYS: ogni salvataggio sostituisce l'intera mappa.
    themeTokens: {},
    // Moltiplicatore zoom delle pagine interne, 1 = 100%.
    textScale: 1,
    // Il commento proattivo al centro della home, per chi preferisce una home più sobria.
    showHomeMessage: true,
    // Una pagina può far partire un download al secondo mentre l'utente non c'è (#2294): Filo ne scrive al più ogni
    // `downloadOgniMin` minuti (valori in FILO_PARLA_DOWNLOAD_MIN). Preferenze → Avanzate e IMPOSTA_PREFERENZA.
    filoParla: { downloadOgniMin: 10 },
    // Barra laterale (#871): apertura spingendo sul bordo, attesa sul bordo, quanto resta aperta dopo
    // che il mouse esce, striscia d'indizio. Preferenze → Avanzate, IMPOSTA_PREFERENZA, tasto destro sulla striscia.
    // `schede`: a schermo intero la fila delle schede scende col mouse sul bordo alto, con le stesse attese (#1246).
    // `bloccata`: resta aperta e spinge la pagina invece di coprirla (#1431); a tutto schermo vale da sbloccata.
    barraLaterale: { spinta: true, attesaMs: 250, uscitaMs: 400, striscia: true, schede: true, bloccata: false },
    // Il pannello di destra delle app di Filo (#1433): lo stesso meccanismo della barra laterale, sul bordo destro delle
    // pagine filo:// che ne hanno uno. `bloccato`: resta aperto e spinge il contenuto invece di coprirlo.
    // `striscia`: il bordo di carta che ha preso il posto della striscia (#4300), con quanto `sporge` (px) e `da` che
    // punto della larghezza (%) compare. `cartellino`: l'invito per i tipi di contenuto mai aperti.
    pannelloDestro: { spinta: true, attesaMs: 250, uscitaMs: 400, striscia: true, cartellino: true, sporge: 20, da: 65, bloccato: false },
    // Il lettore audio (#3492). `partenza`: cosa parte da solo all'apertura (musica, sempre, mai). `trascriviDaSolo` è
    // spento: manderebbe a un modello la voce di altre persone senza un gesto. `spente`: le proposte «Non proporlo più».
    // Limiti e lettura: SN_LETTORE_AUDIO.opzioni.
    lettoreAudio: { attivo: true, partenza: 'musica', coda: true, pausaConAltri: true, trascriviDaSolo: false, spente: [] },
    // Il tasto destro a icone (#2555): grandezza delle icone (px) e colonne della griglia. `nome`: la riga del nome
    // sempre, o solo al passaggio su un'icona (#3069.3, una prova dell'owner). `chiusura`: subito al clic, o dopo un
    // attimo per far vedere la conferma dell'icona (#3136, un'altra prova). `ordineUso`: le più usate più vicine al
    // clic; `anteprima`: il passaggio mostra cosa farebbe l'icona, dopo `anteprimaMs`, che attraversandole non lampeggi (#2556).
    menuIcone: { icona: 20, colonne: 6, nome: 'sempre', chiusura: 'subito', ordineUso: true, anteprima: true, anteprimaMs: 150 },
    // La tastiera su schermo (#1982): disposizione ('auto' segue la lingua di Filo), lato del tasto in px (la misura
    // della tastiera) e opacità in percento. Limiti: src/shared/tastieraSchermo.js.
    tastieraSchermo: { disposizione: 'auto', tasto: 44, opacita: 100 },
    // Quanto resta la pillola col sito che si è preso lo schermo pieno (#1526). Non si spegne: è l'unico segno che
    // quello che si vede non è più Filo. Preferenze → Avanzate e IMPOSTA_PREFERENZA.
    avvisoSchermoPieno: { durataMs: 3000 },
    // Quanto resta il riquadro con la percentuale dopo Ctrl +/−, Ctrl+rotella, pizzico o la chat (#1284).
    zoomPagina: { riquadroMs: 2000 },
    // #575 — gli acquisti che Filo fa dentro un sito: il tetto per acquisto (0 = nessuno, ogni acquisto chiede comunque
    // conferma; il valore di serie aspetta l'owner) e i siti dove l'utente ha già comprato con Filo, per lo scontrino.
    acquistiPagina: { tettoPerAcquisto: 0, venditori: [] },
    // La scheda osservata (#2876): quanto silenzio dopo l'ultimo cambio prima di leggere (i messaggi ravvicinati fanno
    // un turno solo) e quanti turni in un'ora prima di smettere con un avviso. Preferenze → Avanzate e IMPOSTA_PREFERENZA.
    osserva: { attesaMs: 1500, turniOra: 60 },
    // La home (#2372): le lettere che col doppio tocco lanciano un'azione (di serie nessuna, src/shared/doppioTocco.js)
    // e la pausa nello scrivere prima che la ricerca nella colonna porti il filo sul risultato più probabile.
    doppioTocco: { sogliaMs: 350, lettere: [] },
    // Il doppio Ctrl (#2377): acceso, la soglia fra i due tocchi (accessibilità) e le lettere cambiate dall'utente
    // rispetto a quelle di serie (src/shared/doppioCtrl.js).
    doppioCtrl: { acceso: true, sogliaMs: 400, lettere: [] },
    ricercaFilo: { pausaMs: 500 },
    // La riflessione (#3450), uguale a SN_RIFLESSIONE.DI_SERIE: di `argomenti` si scrivono solo gli spenti (id → false).
    riflessione: { acceso: true, ora: '22:00', pausaMin: 15, batteriaMin: 40, spesaMax: 0.5, argomenti: {} },
    // Uguale a SN_SALUTE.PREDEFINITA (#4268, #4269, #4270).
    salute: { acceso: true, ogniGiorni: 3, windows: true, driver: true, bios: true, daTogliere: true, ricerca: true, spesaMax: 0.3, spazio: true, aggiornamenti: true, programmi: true, password: true },
    // I riavvii di Windows (#4308): src/shared/riavvioPc.js legge la partenza da qui.
    riavvioPc: { acceso: true, minuti: 30, soloAvviso: false },
    // Le parole che la barra della home ha imparato: «parola = a cosa risponde» → peso (src/shared/paroleBarra.js).
    paroleBarra: {},
    // Ora, batteria, rete, Bluetooth e volume nella colonna destra della home (#873, #874): ognuna si toglie da sé
    // (Preferenze, chat, tasto destro). Una voce di cui il computer non dice niente non compare comunque.
    homeSistema: { ora: true, batteria: true, rete: true, bluetooth: true, volume: true },
    // I dispositivi Bluetooth preferiti, in cima all'elenco della home (#2096): gli indirizzi, che restano anche se il
    // dispositivo cambia nome.
    bluetoothPreferiti: [],
    // #2395 — i nomi dati dall'utente ai dispositivi nella home, per indirizzo: vincono su quello scelto dal modello.
    // La chiave è in REPLACE_KEYS: un nome tolto sparisce davvero.
    bluetoothNomi: {},
    // #2400, #4309 — lo stesso per le reti Wi-Fi, per nome vero; e quelle a cui Filo non passa mai da solo.
    wifiNomi: {}, wifiEscluse: {},
    reteMigliore: { attivo: true, attesaS: 30, attesaChiamataS: 6, storico: true }, // regole in reteMigliore.js
    // #757 — le pagine che Filo legge da sé si aprono senza i login dell'utente ('senza') o coi suoi ('con').
    letturaPagineAccessi: 'senza',
    // #2395 — con la home aperta Filo chiama a turno i dispositivi abbinati per sapere chi è in vista: 'normale' (uno
    // ogni 10 s), 'lento' (uno al minuto), 'spento' (vale l'ultima volta che il sistema li ha visti).
    bluetoothSondaggio: 'normale',
    // #2398 — lo stesso controllo con la home chiusa, finché l'utente è al computer: 'normale' (un giro ogni 2 minuti),
    // 'lento' (ogni 10), 'spento'. Su Windows: altrove nessuno sonda.
    bluetoothSondaggioFuori: 'normale',
    // #2398 — un dispositivo audio abbinato che si accende: 'collega' (da solo, o chiede se ne suona già un altro),
    // 'chiedi', 'niente'; `bluetoothAccesiPer` la scelta di un dispositivo solo, per indirizzo (in REPLACE_KEYS).
    bluetoothAccesi: 'collega',
    bluetoothAccesiPer: {},
    // #2557 — cosa entra nella cronologia degli appunti: 'tutti' (anche le copie fatte negli altri programmi) o 'filo'.
    // Se si tiene lo dice security.cronologiaAppunti.
    appuntiDa: 'tutti',
    // Carta con l'anteprima della scheda al passaggio del puntatore sulla barra (#430). size: 'piccola' |
    // 'media' | 'grande' (le larghezze stanno in src/main/popup-anteprima.js). ritardoMs: l'attesa della prima carta,
    // perché attraversare la barra non ne accenda una (#430.1); poi, finché si resta sulle schede, passa subito.
    tabPreview: { enabled: true, size: 'media', ritardoMs: 200 },
    // Ctrl+Tab (#2376): 'recenti' (la scheda usata prima, come Alt+Tab), 'barra' (l'ordine della barra) o 'spento'.
    // elencoMs: quanto si tiene Ctrl dopo il primo Tab prima che compaia l'elenco delle recenti (al secondo Tab subito).
    ctrlTab: { modo: 'recenti', elencoMs: 200 },
    // Lo spazio dopo il «+» (#4023): si scrive col solo puntatore lì sopra ('puntatore'), solo dopo un 'clic', o mai ('spento').
    scriviNellaFila: 'puntatore',
    // #4303 — scrivere fuori da una casella apre la barra di Filo in basso. `siti`: dove non compare (un sito coi suoi
    // sottodomini, o filo://pagina); di partenza le poste sul web e gli editor, dove una lettera che il sito non usa
    // quasi mai è per Filo. `pausaMs`: dopo un tasto usato dal sito, quanto si aspetta prima di riprovare.
    scriviOvunque: {
      acceso: true, pausaMs: 1500, siti: [
        'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com', 'outlook.cloud.microsoft',
        'mail.yahoo.com', 'mail.proton.me', 'icloud.com', 'mail.libero.it', 'mail.virgilio.it', 'mail.tiscali.it',
        'webmail.aruba.it', 'app.fastmail.com', 'mail.zoho.com', 'mail.zoho.eu',
        'docs.google.com', 'word.cloud.microsoft', 'excel.cloud.microsoft', 'powerpoint.cloud.microsoft', 'onedrive.live.com',
        'notion.so', 'notion.com', 'figma.com', 'canva.com', 'miro.com', 'overleaf.com', 'photopea.com', 'excalidraw.com',
        'tldraw.com', 'app.diagrams.net', 'lucid.app', 'codepen.io', 'codesandbox.io', 'stackblitz.com', 'replit.com',
        'vscode.dev', 'github.dev',
      ],
    },
    // #950 — nome sensato da solo agli scaricamenti col nome che non dice niente. Spento: il contenuto del file
    // andrebbe a un modello senza che l'utente l'abbia chiesto per quel file.
    nomiSensati: { scaricamenti: false },
    // #4307 — un download caduto riparte da solo. Spento, si ferma e «Riprova» riprende dal punto in cui era.
    scaricamenti: { riprendiDaSoli: true },
    // #3496 — inFilo: un archivio si apre in Filo invece che col suo programma. leggiDentro: Filo ne legge i documenti,
    // sul computer, per cercarci e rispondere.
    archivi: { inFilo: true, leggiDentro: true },
    // #534 — la chat legge il testo delle schede aperte e le guida (posta compresa). Spento, quelle azioni si rifiutano.
    schedeAperte: { leggere: true },
    posta: { sottofondo: true, parallelo: 3 }, // #535, le mail nuove di Gmail; `parallelo`: quante insieme ai modelli
    // #947 — le cartelle in cui Filo cerca i documenti per contenuto (l'indice resta sul computer). Le tre parole sono
    // le cartelle di sistema, risolte su ogni piattaforma; il resto sono percorsi aggiunti dall'utente.
    // #3494 — i documenti Word e LibreOffice: `apriQui` si aprono in Filo, `apriScaricati` da soli a fine download,
    // `ricordaDati` propone nei moduli ciò che si è già scritto (sul computer), `proposteNo` le proposte rifiutate.
    documenti: { cartelle: ['documenti', 'download', 'scrivania'], apriQui: true, apriScaricati: true, ricordaDati: true, proposteNo: [] },
    // #786 — `automatici` spento, Filo controlla ma non scarica né installa: avvisa in home e aspetta «Installa».
    // #1039 — `installa`: su Windows una versione scaricata si installa all'apertura, con la barra visibile ('avvio'), o
    // in silenzio alla chiusura ('chiusura'). Le regole per sistema: src/main/aggiornamentoRegole.js.
    // #3013 — `ogniOre`: a Filo aperto il controllo si ripete; ogni 3 ore, perché un guasto urgente esce appena riparato.
    // `canale`: 'veloce' ogni versione, 'stabile' solo la minor del lunedì (SPEC-DOMANDE.md §4.2).
    // #4296 — `fermoMinuti`: da quanto il computer dev'essere fermo perché Filo installi da solo e si riapra.
    aggiornamenti: { automatici: true, installa: 'avvio', ogniOre: 3, canale: 'veloce', fermoMinuti: 10 },
    // #1124 — l'email dell'account Filo proposta nei campi di accesso dei siti; in incognito solo se l'utente lo chiede.
    propostaEmail: { attiva: true, incognito: false },
    // #1762 — cosa Filo propone nei campi dei siti; `salva`: se chiede di salvare, `porta`: di portarle da un altro browser.
    compilazione: { password: true, indirizzi: true, carte: true, salva: true, porta: true },
    // #2378 — il testo scritto nei campi dei siti torna dopo una ricarica, una scheda riaperta o un riavvio; `giorni` fra
    // quelli di src/shared/testoDeiCampi.js.
    testoDeiCampi: { attivo: true, giorni: 7 },
    // Colore identità delle tab (spec "Colore identità delle tab"): i sei
    // parametri che governano come si estrae il colore dal favicon e quanto
    // tinge la tab. La fonte di verità dei default/range/commenti è
    // IDENTITY_PARAM_META in src/shared/tabColor.js; i valori qui sotto devono
    // restare allineati a quei default. L'utente li cambia a voce dalla chat
    // ("voglio colori più vivaci nelle tab") o nelle Preferenze avanzate.
    tabColor: {
      soglia_saturazione: 0.30,
      peso_centralita: 5.0,
      bucket_tinta: 2,
      saturazione_tab: 1.0,
      luminosita_tab: 0.5,
      opacita_tab: 0.6,
    },
    // Stile di scrittura degli agenti rivolti all'utente: testo libero (preset o
    // scritto a mano), al massimo AGENT_STYLE_MAX caratteri; entra nei prompt
    // conversazionali imbustato (injectAgentStyle).
    agentStyle: '',
    // Lettura ad alta voce con l'API Web Speech: gratuita, nessuna chiave, offline.
    // voice: voiceURI o nome ('' = default di sistema); rate: 0.5–2; pitch: 0–2.
    tts: {
      voice: '',
      rate: 1,
      pitch: 1,
      // Voce del MODELLO di lettura ('' = automatica, segue la lingua del testo).
      // Gli id stanno in ttsVoices.js.
      modelVoice: '',
    },
    // Il tasto microfono delle chat (src/shared/voceChat.js): finito di parlare, la richiesta parte da sola
    // dopo un attimo per annullare (true) o il testo resta nella casella da correggere (false).
    // silenceSec: quanto silenzio vuol dire «ho finito»; cancelSec: l'attimo per annullare. Limiti in dictationTimes.
    // ripulisci (#1369): ogni frase dettata passa dal modello della dettatura ripulita prima di entrare nel campo.
    // lungoSec: il silenzio che chiude «Detta»; suonoFine: un suono quando Filo smette di ascoltare da solo.
    dictation: { autoSend: true, silenceSec: 2, cancelSec: 2.5, ripulisci: true, lungoSec: 60, suonoFine: true },
    // #868 — quanto filo la chat ha davanti: gli ultimi giorni, fino a un tetto in token (vince il minore). Vuoto vale
    // come nei Modelli predefiniti dell'owner; valori del codice e limiti in src/shared/filoContesto.js.
    // `cache`: quanto vive la cache della parte fissa della chat ('5m' o '1h', solo coi modelli Anthropic).
    contestoFilo: { giorni: null, token: null, soglia: null, esito: null, budget: null, memoria: null, indice: null, cache: null },
    // #1097.3 — il tetto in token di una risposta, per famiglia di funzioni. Vuoto vale come nei Modelli predefiniti;
    // famiglie, valori del codice e limiti in src/shared/lunghezzaRisposte.js.
    lunghezzaRisposte: { conversazioni: null, testi: null, brevi: null },
    // #3178 — la confidenza sopra cui la corsia veloce della chat agisce. Vuoto vale come nei Modelli predefiniti, o
    // quella di partenza del modello; limiti in src/shared/corsiaVeloce.js. `bozza` (#3271): il classificatore legge
    // quello che scrivi nella home o accanto al «+» già prima dell'invio, secondo il livello di privacy (src/main/services/bozzaChat.js).
    corsiaVeloce: { soglia: null, bozza: true },
    // #3271 — i pezzi di vecchie conversazioni che entrano da soli in un messaggio: da quale confidenza del «serve
    // ricordare», e quanti al massimo (0 = nessuno). Vuoto = domandeTurno.js e filoContesto.js.
    ricordi: { soglia: null, massimo: null },
    // Notifiche/toast in basso a destra della shell (spec #170.1). È la base
    // riusata dai blocchi (#170.2/#170.3) per segnalare gli eventi.
    // - durationSec: secondi prima dell'auto-dismiss. 0 = infinita: la notifica
    //   resta finché l'utente non la chiude con la X.
    // - soundEnabled: se true riproduce un breve tono alla comparsa.
    // - sound: id del tono (default|gentle|urgent|chime, vedi SN_SOUNDS).
    notifications: {
      durationSec: 5,
      soundEnabled: false,
      sound: 'default',
      // Volume in percentuale (0-100): 100 è il livello di sempre, 0 è muto.
      soundVolume: 100,
      // #1289 — secondi propri delle conferme brevi e degli avvisi con un pulsante; null = in proporzione a durationSec
      // (regola in src/shared/avvisiTempo.js).
      breviSec: null,
      pulsanteSec: null,
    },
    // #4306 — gli avvisi al centro dello schermo: regole, limiti e senso dei valori in src/shared/avvisiCentro.js.
    avvisiCentro: { batteria: true, dispositivi: true, rete: true, download: true, avvisoWindows: false, suono: true, suonoVolume: 100, soglie: [40, 30, 20, 15, 10],
      ogniUno: 10, opacita: 100, comparsaMs: 100, restaMs: 1000, restaTestoMs: 1500, svanisceMs: 2000, altezza: 35, grandezza: 100 },
    avvisiCentroZittiti: {},
    // protectIpLeak: WebRTC sulla sola interfaccia pubblica — niente IP di LAN ai siti, ma i
    // servizi P2P locali non vedono più nulla. blockPopups: window.open senza gesto dell'utente.
    security: {
      protectIpLeak: true,
      blockPopups: true,
      // #1276.2 — i siti (eTLD+1) che possono aprire finestre da soli: lì il blocco dei popup non vale.
      popupConsentiti: [],
      // #576.2 — i riquadri nascosti col tasto destro, «sito\tselettore\tnota» (src/shared/riquadriNascosti.js).
      riquadriNascosti: [],
      // #1257 — false: né Copia né Incolla lasciano voci nella cronologia degli appunti.
      cronologiaAppunti: true,
      // Rilevamento siti pericolosi (phishing/impersonazione/malware). Vedi
      // src/main/services/safebrowse/. Tutti i controlli locali (omoglifi,
      // typo, combosquat, trasporto) sono gratuiti e attivi di default. I
      // controlli di rete sono best-effort e non bloccano mai la navigazione:
      // - safeBrowsing: blacklist Google Safe Browsing. Richiede una API key
      //   (gratuita su Google Cloud). Senza chiave lo stage viene saltato.
      // - networkSignals: età dominio (RDAP) + età primo certificato (CT).
      //   Keyless. Disattivabile da chi non vuole alcuna chiamata esterna.
      // - llmJudge: giudizio LLM solo-metadati sui casi sospetti non conclusivi.
      // - sandbox: finestra isolata che scopre la destinazione di un link accorciato prima del clic (#966).
      safeBrowse: {
        enabled: true,
        safeBrowsingKey: '',
        networkSignals: true,
        llmJudge: true,
        sandbox: true,
        // #967 — i siti di cui l'utente si fida («Continua» sul sospetto, «Apri comunque» su «Non trovo»), con la
        // chiave di SN_SAFEBROWSE.scopeOf: lì l'avviso «sospetto» non torna. Il «pericoloso» sì.
        trustedSites: [],
      },
      // I cookie, tre modi (src/main/services/cookies.js); gli elenchi sono domini eTLD+1.
      // - 'manual': nessuna gestione, i banner si vedono. Niente GPC, niente blocco dei tracker.
      // - 'default' («Automatico»): GPC, rifiuto dei banner, YouTube su youtube-nocookie, tracker noti bloccati a monte. I
      //   cookie di accesso restano; all'uscita si puliscono solo quelli dei tracker.
      // - 'privacy': come 'default', e ogni sito ha uno spazio suo che non sopravvive alla sessione.
      // trustedSites: in 'privacy' lo spazio del sito resta, e con lui l'accesso. Negli altri modi non conta.
      // bannerSites: l'utente vuole rivedere i banner: lì Filo non li rifiuta e non li nasconde.
      // loggedSites: Filo ha visto un accesso: in 'default' i cookie del dominio restano anche incorporati altrove (#758).
      //   Lo scrive Filo, l'utente lo corregge in Sicurezza.
      // embedSites: domini (eTLD+1) dei contenuti incorporati a cui l'utente ha riattivato i cookie (#760): in
      //   'default' non si declassano, in 'privacy' restano nello spazio del sito che li ospita anche dopo l'uscita.
      cookies: {
        mode: 'default',
        trustedSites: [],
        bannerSites: [],
        loggedSites: [],
        embedSites: [],
        // Il testo lasciato nella casella dei siti fidati che non è un dominio: torna lì con l'avviso.
        bozza: '',
        // In 'privacy', minuti fra l'ultima scheda chiusa di un sito e la sua sessione buttata (#756.1; scelte in
        // DIMENTICA_SITO_MIN). Preferenze → Avanzate e IMPOSTA_PREFERENZA.
        dimenticaDopoMin: 5,
      },
      // Anti-fingerprinting, rumore deterministico per-sito: 'default' seed settimanale, rompe la
      // correlazione senza toccare banche e CAPTCHA; 'privacy' seed per sessione, più CAPTCHA.
      fingerprint: {
        mode: 'default',
      },
      // Ad-blocking a liste pubbliche (blocco di rete e riquadri nascosti nelle
      // pagine): src/main/services/adblock.js. Default-on, disattivabile col toggle.
      adblock: {
        enabled: true,
        // #1276.1 — i siti (eTLD+1) dove la pubblicità passa: lì niente blocco di rete né riquadri nascosti dalle liste.
        eccezioni: [],
      },
      // #737 — il «Salta» delle pubblicità dei video premuto appena compare. Vedi src/content/adSkip.js.
      adSkip: {
        enabled: true,
      },
      // #1974 — le pubblicità di YouTube tolte prima che partano, con le regole di uAssets. Vedi src/main/services/bloccoYouTube.js.
      youtubeAds: {
        enabled: true,
      },
      // Blocco apertura siti in blacklist (#170.3). A differenza dell'ad-block
      // (che annulla le singole richieste), qui si BLOCCA l'apertura della
      // pagina top-level di un sito in blacklist, da qualunque provenienza (#590):
      // lo scavalca solo "Apri comunque". Vedi src/main/services/siteBlock.js.
      // - enabled: attiva/disattiva il blocco.
      // - useAdblockLists: usa anche i domini delle liste pubbliche (#170.2)
      //   come blacklist, oltre a quelli aggiunti a mano.
      // - blacklist: domini (eTLD+1 o host) aggiunti dall'utente.
      siteBlock: {
        enabled: true,
        useAdblockLists: true,
        blacklist: [],
        // Righe scritte che non sono domini ({ riga, dopo }: dopo quanti domini validi stavano):
        // non bloccano niente, restano per tornare al loro posto con l'avviso.
        righeScartate: [],
        // #984 — le categorie scritte a parole (src/shared/categorieSiti.js): valgono anche a blacklist spenta, senza le
        // eccezioni di provenienza. Le spente restano nell'elenco; `categorieElenchi` è il riconoscimento che fa Filo
        // (chiave della categoria → elenco noto, '' se nessuno, { errore } se non è riuscito).
        categorie: [],
        categorieSpente: [],
        categorieElenchi: {},
        // #985 — un modello riconosce le pagine che nessun elenco conosce, solo con almeno una categoria accesa.
        categoriePagine: true,
      },
      // #588 — scaricamento di un file che il sistema ESEGUE (.exe, .dmg, .sh…
      // elenco in src/shared/eseguibili.js). Un programma arriva in cartella
      // Download solo dopo una conferma che dice da quale sito viene, e
      // "Apri file" su un programma ne chiede una seconda. Il resto dei file
      // scende come sempre: l'attrito va solo dove serve.
      // - confirmExecutables: chiedi sempre prima di scaricare/aprire un programma.
      // - trustedSites: domini da cui i programmi scendono senza domande (un
      //   dominio vale anche per i suoi sottodomini).
      downloads: {
        confirmExecutables: true,
        trustedSites: [],
        righeScartate: [],
      },
      // #1004 — le pagine delicate (posta, banche, sanità, pubblica amministrazione, quelle con un campo password o carta);
      // `siti` sono quelli che l'utente aggiunge, dove Filo chiede a ogni livello. Cosa parte da solo: `privacy` qui sotto.
      pagineDelicate: {
        siti: [],
        righeScartate: [],
        // Tolti in Sicurezza fra i siti che Filo ha segnato per un campo password o carta: valgono solo per quel motivo.
        nonDelicati: [],
      },
      // #1589 — i livelli di privacy: quanto Filo manda ai modelli dalle pagine senza che tu lo chieda. 'anticipo' |
      // 'delicate' | 'sempre', uno a parte per l'incognito, le categorie che chiedono anche a «Tutto in anticipo» e i
      // siti dove parte tutto. I valori di serie stanno solo qui; la regola che li applica: src/shared/livelliPrivacy.js.
      privacy: {
        livello: 'anticipo',
        incognito: 'sempre',
        chiedi: ['sanita'],
        sitiAnticipo: [],
        righeScartate: [],
      },
      // #1084 — un riquadro di terzi che sembra rotto dai cookie e che le regole non riconoscono lo guarda un modello
      // (foto del solo riquadro). Spento, restano le regole e il tasto destro sul riquadro. Regola: riquadriRotti.js.
      riquadriRotti: {
        modello: true,
      },
      // Segnalazione automatica e anonima dei problemi a chi sviluppa Filo (F4, src/shared/autoFeedback.js): attiva di serie.
      autoFeedback: true,
    },
    // Modalità terminale: Filo risponde con un comando a «quanto spazio ho sul
    // disco?», e nella home un `/comando` va alla shell. Accesa di serie (#892):
    // la sicurezza la fanno i livelli di cmdClassify, non l'interruttore.
    // `shell`: 'powershell' | 'cmd' | 'bash' (bash = WSL su Windows).
    terminal: {
      enabled: true,
      shell: 'powershell',
    },
    // Filo guarda una finestra o lo schermo quando glielo chiedi in chat (#778). Spenta all'installazione: guardare
    // fuori da Filo si accende per scelta, e anche accesa la prima occhiata a ogni finestra di un'altra app chiede.
    // `fotoAllAssistente`: la foto di una pagina di Filo va anche al modello della chat, non solo la descrizione (#2363.1).
    schermo: {
      guarda: false,
      fotoAllAssistente: true,
    },
    // #779 — Filo può usare le altre applicazioni: accesa scarica il driver esterno (src/main/services/altreApp), spenta
    // lo toglie. Spenta di serie: chi non la accende non scarica niente. `applicazioni` (#1007): { nome: usa|guarda|mai|chiede },
    // vuoto di serie = ogni applicazione chiede la prima volta (src/shared/appPermesse.js).
    altreApp: { enabled: false, applicazioni: {} },
    // Proxy per-tab — "Apri da un altro paese".
    // Endpoint del provider come template URL con {country} sostituito dal
    // codice paese (es. 'socks5://user-{country}:pass@gate.provider.com:7000').
    // Vuoto = feature non configurata. Le env FILO_PROXY_DATACENTER /
    // FILO_PROXY_RESIDENTIAL / FILO_PROXY_BYPASS hanno la precedenza.
    // - datacenter: tier economico, primo tentativo (default)
    // - residential: tier fallback quando il sito blocca gli IP datacenter
    // - bypass: proxyBypassRules di Chromium (di norma vuoto)
    // - defaultCountry: paese del click diretto su "Apri da un altro paese"
    // - lastCountry: ultima location usata (aggiornata dall'app, vince sul default)
    proxy: {
      datacenter: '',
      residential: '',
      bypass: '',
      defaultCountry: 'us',
      lastCountry: '',
    },
    // §2.1 — auto-archiviazione/riordino delle tab. Filo riordina e archivia da
    // sé le schede non più necessarie (l'LLM decide su TUTTE le tab insieme). Le
    // schede archiviate restano nel filo della home.
    // - enabled: interruttore generale della funzione.
    // - onIdle: archivia quando Filo resta inattivo (nessuna interazione) a lungo.
    // - idleHours: soglia di inattività in ore (modificabile).
    // - onClose: valuta/archivia anche alla chiusura→riapertura di Filo.
    autoArchive: {
      enabled: true,
      onIdle: true,
      idleHours: 6,
      onClose: true,
    },
    // #1004 — riassunto e indice delle schede chiuse, per ritrovarle nel filo della home per significato. Spento, di una
    // scheda che si chiude non parte niente verso i modelli: la si ritrova per parole.
    riassuntoSchede: { enabled: true },
    // #1299 — le righe delle pagine visitate nel contesto della chat (D56: acceso di serie). La regola:
    // SN_FILO_CONTESTO.pagineAlModello (non qui: questo file gira anche sui siti, che l'impostazione non la leggono).
    pagineAlModello: { enabled: true },
    // #818 — la spiegazione che parte appena selezioni un testo, così al tasto destro è già pronta. Spenta, parte
    // solo dal tasto destro: si aspetta un po' e si spende meno.
    spiegaAnticipata: { enabled: true },
    // #1985 — a rete ferma Filo precarica i link a schermo della pagina. Il precarico al passaggio del mouse non si spegne.
    // `paginaPronta` (#1986): la pagina del link sotto il mouse già costruita, 'spina' (solo a corrente), 'sempre' o 'mai'.
    precarico: { visibili: true, paginaPronta: 'spina' },
    // #3254 — le schede che una pagina apre da sé le giudica un modello prima che compaiano.
    schedePagine: { giudizio: true },
    // #3491 — il lettore dei file video. I suoi strumenti stanno coi pannelli delle altre app (pannelliApp.js).
    lettoreVideo: { attivo: true, riprendi: true, figurine: true, proposte: { ripeti: true, salvaPezzo: true, tieniCopia: true } },
    // #1403 — L0: prima che un feedback parta, un modello lo rilegge in cerca di dati sensibili e invii per sbaglio.
    feedbackRilettura: { enabled: true },
    // D73 (#981) — F12 e «Ispeziona» sui siti, mai sulle pagine di Filo: spento di serie, accenderlo allenta una difesa.
    strumentiSviluppo: { enabled: false },
    // #1435 — Filo programma predefinito per i file di codice: spento di serie, cambia il sistema (associazioniCodice.js).
    // I tipi accanto contano solo con `predefinito` acceso.
    editorCodice: { predefinito: false, md: true, json: true, csv: false, log: false, txt: false },
    // #3493 — il lettore dei file. `spiega`: la frase in cima che dice cos'è il file ('clic' | 'livello' | 'mai').
    lettore: { spiega: 'livello',password: true, aggiusta: true, spazio: true, segui: true, markdown: true, tabella: true, voci: true, log: true },
    // #3495 — i fogli di calcolo e i CSV si aprono nel lettore di Filo; spento, un foglio va al suo programma e un CSV
    // si vede come testo.
    fogli: { inFilo: true },
    // #4486 — l'app File della home. `clicAllarga`: nella colonna un clic su un file passa alla scheda intera.
    appFile: { attiva: true, cercaScrivendo: true, miniature: true, nomi: true, clicAllarga: true },
    // #1450 — `righeSelezione`: su un testo selezionato il menu si apre accanto alla selezione se il lato libero sta
    // entro queste righe dal puntatore, se no al puntatore; 0 lo apre sempre al puntatore.
    menuNelloStrato: { righeSelezione: 2 },
    // #3018 — l'Aiuto legge i commenti già caricati nella pagina: spento, non partono verso il modello.
    aiutoCommenti: { enabled: true },
    // #3063 — cosa legge Filo quando gli si chiedono tutti i commenti di una pagina: SN_CONST.COMMENTI_TUTTI.
    commentiTutti: { modo: 'riassunto' },
    // #2407 — nell'app Batteria della home un modello propone la mossa che allunga la durata: spento, non parte niente.
    batteriaSuggerimenti: true,
    // D61 (#1290) — le sezioni chiuse e nascoste di una pagina: 'subito' le traduce in sottofondo dopo quel che si
    // vede, così aprendole sono già tradotte; 'apertura' le lascia com'erano e le traduce da sole quando l'utente le apre.
    traduzionePagina: { nascoste: 'subito' },
    // #1274 — la descrizione che un modello scrive da sé per ogni screenshot e immagine copiata: dà il nome del file e la
    // riga della cronologia appunti. Spenta, l'immagine resta qui e il file prende data e ora.
    descriviImmagini: { enabled: true },
    // #3497 — disegnare un'immagine chiesta in chat. Spenta, la descrizione non parte e Filo dice dove si riaccende.
    // #3498 — uno sfondo creato è uno solo: con `quattroProposte` ne nascono 4 insieme, al quadruplo del costo.
    creaImmagini: { enabled: true, quattroProposte: false },
    // #3498 — il giro delle immagini di sfondo della home: forma e regole in src/shared/sfondoHome.js.
    caroselloSfondo: { immagini: [], ogni: 'giorno' },
    // #3489 — le proposte sopra una foto aperta: ognuna si spegne da sola, anche con «Non proporlo più».
    foto: { proponiDati: true, proponiLimite: true, proponiRaddrizza: true, proponiBordi: true, proponiSchiarisci: true },
    // #2923 — sotto un rifiuto del modello, la riga che lo attribuisce al modello e il bottone per cercare o aprire da sé.
    rifiutoModello: { enabled: true },
    // #969 — i contatori giornalieri anonimi (decisione dell'owner D52: accesi di serie). Spenti, non si conta niente
    // e non parte niente: src/main/services/contatori.js.
    contatori: { attivi: true },
    // #842 — i tasti di Spiega, Traduci, Salva per dopo e Aiuto scelti dall'utente, per id dell'azione; '' o assente
    // vale il tasto di serie (SN_TASTI.AZIONI_FILO).
    scorciatoie: {},
    // #2556 — i tasti dati alle icone del tasto destro, per verbo o '@icona' della barra: 'Ctrl+J', o una sequenza 'G I';
    // '' o assente, nessuno (SN_COMBINAZIONI).
    combinazioni: {},
    // Suoneria di timer e sveglie, un id di SN_SOUNDS. Di serie una calda, che richiama un oggetto (#1267): chi
    // ne ha scelta una la tiene; la vecchia «Standard» scritta senza sceglierla la cambia src/main/services/suoneriaMigrazione.js.
    timerRingtone: 'bell',
    // Volume della suoneria in percentuale (0-100): una sveglia al mattino e un
    // timer in cucina non vogliono la stessa voce. A 0 resta muta di proposito.
    timerRingtoneVolume: 100,
    // #1267 — la suoneria suona `minuti`, poi un bip al minuto per `bipMinuti`, poi tace (l'avviso nella home resta).
    // Limiti e fasi in src/shared/suoneriaTempi.js.
    suoneriaDurata: { minuti: 10, bipMinuti: 60 },
  };

  // Tetto dello stile dell'agente, in caratteri visibili: oltre non si salva e
  // lo si dice (pagina Preferenze e IMPOSTA_PREFERENZA, #592). Un paragrafo
  // lungo ci sta; un testo che nessuno rilegge nel popup di conferma no.
  const AGENT_STYLE_MAX = 800;

  // Un testo libero che l'utente conferma o rilegge e che poi va in un prompt,
  // ridotto a quello che si legge: via i caratteri che non si disegnano (i «tag»
  // Unicode il modello li legge come lettere) e le righe vuote in fila che
  // spingono il resto oltre il bordo del popup (#592). Restano i giuntori delle
  // emoji e i selettori di variante, che non portano testo.
  const NON_SI_DISEGNA_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFF8\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu;
  const SPAZI_RE = /[ \t\u00A0\u1680\u2000-\u200A\u202F\u205F\u2800\u3000]+/g;
  // Vuota è la riga in cui niente si disegna, non quella senza caratteri: una
  // riga di soli giuntori o spazi a larghezza zero a schermo è bianca (#592).
  const SI_DISEGNA_RE = /[^\s\p{Z}\p{Cc}\p{Cf}\p{M}]/u;
  function testoLeggibile(text) {
    return String(text == null ? '' : text)
      .replace(/\r\n?|[\u2028\u2029]/g, '\n')
      .replace(NON_SI_DISEGNA_RE, '')
      .replace(SPAZI_RE, ' ')
      .split('\n')
      .map((riga) => (SI_DISEGNA_RE.test(riga) ? riga.trim() : ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function agentStyleLength(text) {
    return Array.from(String(text == null ? '' : text).trim()).length;
  }

  // Le regolazioni della barra laterale come le usa chi le legge: un valore fuori dai limiti torna
  // dentro, uno mancante o illeggibile prende il predefinito. Preferenze e chat rifiutano prima.
  const BARRA_LATERALE_LIMITI = Object.freeze({ attesaMs: [100, 3000], uscitaMs: [100, 5000] });
  // Le velocità di un audio o di un video, uguali nei lettori di Filo e nel tasto destro sui media di un sito.
  const VELOCITA_MEDIA = Object.freeze([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  // Quella accanto a `v`, più svelta o più lenta (undefined in fondo alla fila), e come si legge.
  const velocitaAccanto = (v, verso) => (verso > 0 ? VELOCITA_MEDIA.find((x) => x > v + 0.001) : VELOCITA_MEDIA.findLast((x) => x < v - 0.001));
  const nomeVelocita = (v) => `${String(Math.round(Number(v) * 100) / 100).replace('.', ',')}×`;
  // Un'immagine allegata a una chat: nella home sopra il tetto entra come file col suo percorso, e senza percorso la
  // frase lo dice (#1298); l'Aiuto i file non li apre: oltre il tetto rimpicciolisce l'immagine (lato più lungo in
  // pixel), e solo oltre il tetto di lettura dice che non entra (#1623).
  const quante = (n) => Math.max(1, Math.floor(Number(n) || 1));
  const ALLEGATI_CHAT = Object.freeze({
    tettoImmagineByte: 4 * 1024 * 1024,
    tettoLetturaByte: 64 * 1024 * 1024,
    latoRimpicciolita: 2048,
    fraseTroppoGrandi: (n) => (quante(n) > 1
      ? `${quante(n)} immagini superano i 64 MB e non sono entrate.`
      : 'L’immagine supera i 64 MB e non è entrata.'),
    fraseImmaginiTolte: (n) => (quante(n) > 1
      ? `La richiesta non è stata accettata: le prossime domande partono senza le ${quante(n)} immagini.`
      : 'La richiesta non è stata accettata: le prossime domande partono senza l’immagine.'),
    fraseIlleggibili: (n) => (quante(n) > 1 ? `${quante(n)} immagini non si sono aperte.` : 'L’immagine non si è aperta.'),
    // #1623.1 — un'immagine presa da una pagina che non si è potuta scaricare: il motivo, e come riprovare.
    fraseNonScaricate: (n, motivo = '') => {
      const perche = String(motivo || '').trim();
      const testa = quante(n) > 1 ? `${quante(n)} immagini non si sono scaricate` : 'L’immagine non si è scaricata';
      return `${testa}${perche ? `: ${perche}` : ''}. Puoi riprovare, o salvarla e trascinarla dal computer.`;
    },
    fraseNonImmaginiAiuto: (n) => (quante(n) > 1
      ? `${quante(n)} file non sono immagini e non sono entrati: all’Aiuto si danno solo immagini.`
      : 'Un file non è un’immagine e non è entrato: all’Aiuto si danno solo immagini.'),
    // Il messaggio dell'Aiuto come resta nel filo, che le immagini non le tiene: quante erano.
    testoNelFilo: (scritto, immagini) => {
      const n = Math.max(0, Math.floor(Number(immagini) || 0));
      const testo = String(scritto || '');
      if (!n) return testo;
      const nota = n > 1 ? `(${n} immagini allegate)` : '(un’immagine allegata)';
      return testo.trim() ? `${testo}\n${nota}` : nota;
    },
  });
  // Un numero salvato: intero e dentro i limiti, o quello di serie se non è un numero.
  function interoDentro(v, [min, max], diSerie) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && v !== null && v !== '' ? Math.max(min, Math.min(max, n)) : diSerie;
  }
  function opzioniBarraLaterale(v) {
    const d = DEFAULT_SETTINGS.barraLaterale;
    const o = v && typeof v === 'object' ? v : {};
    const ms = (k) => interoDentro(o[k], BARRA_LATERALE_LIMITI[k], d[k]);
    return {
      spinta: o.spinta !== false,
      attesaMs: ms('attesaMs'),
      uscitaMs: ms('uscitaMs'),
      striscia: o.striscia !== false,
      schede: o.schede !== false,
      bloccata: o.bloccata === true,
    };
  }

  // Il tasto destro a icone (#2555): grandezza delle icone in px e colonne della griglia, dentro i limiti.
  const MENU_ICONE_LIMITI = Object.freeze({ icona: Object.freeze([14, 32]), colonne: Object.freeze([3, 12]), anteprimaMs: Object.freeze([0, 2000]) });
  const MENU_ICONE_NOME = Object.freeze(['sempre', 'passaggio']);
  const MENU_ICONE_CHIUSURA = Object.freeze(['subito', 'conferma']);
  function opzioniMenuIcone(v) {
    const o = v && typeof v === 'object' ? v : {};
    const d = DEFAULT_SETTINGS.menuIcone;
    const n = (k) => interoDentro(o[k], MENU_ICONE_LIMITI[k], d[k]);
    return {
      icona: n('icona'),
      colonne: n('colonne'),
      nome: MENU_ICONE_NOME.includes(o.nome) ? o.nome : d.nome,
      chiusura: MENU_ICONE_CHIUSURA.includes(o.chiusura) ? o.chiusura : d.chiusura,
      ordineUso: o.ordineUso !== false, anteprima: o.anteprima !== false, anteprimaMs: n('anteprimaMs'),
    };
  }

  // Quante righe dal puntatore può stare il menu aperto accanto a una selezione (#1450): intero, dentro i limiti.
  const RIGHE_SELEZIONE_LIMITI = Object.freeze([0, 20]);
  const righeSelezione = (v) => interoDentro(v, RIGHE_SELEZIONE_LIMITI, DEFAULT_SETTINGS.menuNelloStrato.righeSelezione);

  // Il pannello di destra delle app: stessi limiti e stessa lettura della barra, più la carta sul bordo e il lucchetto.
  // Meno di 8 px non si mirano, più di 36 coprirebbero il contenuto; sotto il 40% la carta uscirebbe col mouse al centro.
  const PANNELLO_DESTRO_LIMITI = Object.freeze({ attesaMs: BARRA_LATERALE_LIMITI.attesaMs, uscitaMs: BARRA_LATERALE_LIMITI.uscitaMs, sporge: [8, 36], da: [40, 95] });
  function opzioniPannelloDestro(v) {
    const o = v && typeof v === 'object' ? v : {};
    const d = DEFAULT_SETTINGS.pannelloDestro;
    const num = (k) => interoDentro(o[k], PANNELLO_DESTRO_LIMITI[k], d[k]);
    return {
      spinta: o.spinta !== false,
      attesaMs: num('attesaMs'),
      uscitaMs: num('uscitaMs'),
      striscia: o.striscia !== false,
      // Chi ha tolto la carta non vuole segni sul bordo: nemmeno l'invito.
      cartellino: o.cartellino !== false && o.striscia !== false,
      sporge: num('sporge'),
      da: num('da'),
      bloccato: o.bloccato === true,
    };
  }

  // Le sezioni chiuse di una pagina da tradurre (#1290): i due valori di `traduzionePagina.nascoste`, scritti solo qui.
  // Solo RIMANDA le rimanda, ogni altro valore è il di serie.
  const NASCOSTE_TRADUZIONE = Object.freeze({ TRADUCI: 'subito', RIMANDA: 'apertura' });
  function modoNascoste(v) {
    return v === NASCOSTE_TRADUZIONE.RIMANDA ? NASCOSTE_TRADUZIONE.RIMANDA : NASCOSTE_TRADUZIONE.TRADUCI;
  }
  function nascosteDellaTraduzione(settings) {
    return modoNascoste(settings && settings.traduzionePagina && settings.traduzionePagina.nascoste);
  }

  // I valori di `commentiTutti.modo` (#3063), scritti solo qui; ogni altro valore è il di serie.
  const COMMENTI_TUTTI = Object.freeze({ RIASSUNTO: 'riassunto', VOTATI: 'votati', SPENTO: 'spento' });
  function modoCommentiTutti(v) {
    return Object.values(COMMENTI_TUTTI).includes(v) ? v : COMMENTI_TUTTI.RIASSUNTO;
  }

  // #757 — dove Filo apre le pagine che legge da sé:'senza' i login dell'utente (una partizione usa-e-getta) o 'con'.
  const ACCESSI_LETTURA = Object.freeze({ SENZA: 'senza', CON: 'con' });
  function accessiLettura(v) {
    return v === ACCESSI_LETTURA.CON ? v : ACCESSI_LETTURA.SENZA;
  }
  // Il ritmo con cui la home sonda i dispositivi Bluetooth abbinati (#2395): i tre valori di `bluetoothSondaggio`,
  // scritti solo qui; ogni altro valore è il di serie. La pausa di ognuno sta in dispositiviVicini.js. Prende il valore,
  // non le impostazioni: questo file gira anche nei siti, che non devono leggerla.
  const SONDAGGIO_BT = Object.freeze({ NORMALE: 'normale', LENTO: 'lento', SPENTO: 'spento' });
  function sondaggioBluetooth(v) {
    return Object.values(SONDAGGIO_BT).includes(v) ? v : SONDAGGIO_BT.NORMALE;
  }
  // #2398 — un dispositivo Bluetooth abbinato che si accende: le tre scelte, per tutti e per indirizzo, scritte solo qui.
  const ACCESI_BT = Object.freeze({ COLLEGA: 'collega', CHIEDI: 'chiedi', NIENTE: 'niente' });
  // Come si dicono nel filo, nelle conferme e in Preferenze.
  const ACCESI_DETTI = Object.freeze({ collega: 'Filo lo collega', chiedi: 'Filo chiede prima di collegarlo', niente: 'Filo non fa niente' });
  function sceltaAccesi(v) {
    return Object.values(ACCESI_BT).includes(v) ? v : ACCESI_BT.COLLEGA;
  }
  function accesiPerDispositivo(v) {
    const out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const [k, s] of Object.entries(v)) if (k && Object.values(ACCESI_BT).includes(s)) out[k] = s;
    return out;
  }
  // #2557 — da dove si riempie la cronologia degli appunti, dalle due impostazioni insieme: `appuntiDa` vale 'tutti' o
  // 'filo'; 'spenta' è security.cronologiaAppunti a false.
  const APPUNTI_DA = Object.freeze({ TUTTI: 'tutti', FILO: 'filo', SPENTA: 'spenta' });
  const APPUNTI_DETTI = Object.freeze({ tutti: 'da Filo e dagli altri programmi', filo: 'solo da Filo', spenta: 'spenta' });
  // #3489 — le proposte sotto una foto aperta (settings.foto): il nome che si legge e come le si chiama a parole.
  const PROPOSTE_FOTO = Object.freeze({
    proponiDati: { nome: 'Copri i dati personali', aiuto: 'cerca nomi, indirizzi e numeri nelle foto con delle scritte; per le foto che non sono catture fatte con Filo le legge un modello', nomi: ['copri i dati nelle foto', 'dati personali nelle foto', 'cerca i dati nelle foto'] },
    proponiLimite: { nome: 'Riduci al limite del sito', aiuto: 'legge nella pagina il peso massimo e i formati ammessi', nomi: ['riduci le foto al limite', 'limite di peso delle foto'] },
    proponiRaddrizza: { nome: 'Raddrizza', aiuto: 'quando la foto pende', nomi: ['raddrizza le foto'] },
    proponiBordi: { nome: 'Taglia i bordi', aiuto: 'quando attorno c\'è una cornice di un colore solo', nomi: ['taglia i bordi delle foto'] },
    proponiSchiarisci: { nome: 'Schiarisci', aiuto: 'quando la foto è scura', nomi: ['schiarisci le foto'] },
  });
  function sceltaAppunti(s) {
    if (s && s.security && s.security.cronologiaAppunti === false) return APPUNTI_DA.SPENTA;
    return s && s.appuntiDa === APPUNTI_DA.FILO ? APPUNTI_DA.FILO : APPUNTI_DA.TUTTI;
  }
  // Il nome che l'utente dà a un dispositivo Bluetooth: il campo di Rinomina e il comando lo leggono da qui.
  const NOME_DISPOSITIVO_MAX = 60;

  // Cosa la traduzione della pagina legge, e dove si ferma. Da qui a nonDaTradurre lo usa anche la sonda dei componenti
  // chiusi, che si porta nel mondo della pagina le costanti e il sorgente delle funzioni (TRADUZIONE_IN_PAGINA): una
  // funzione qui dentro nomina solo le altre dell'elenco (#1290.6).
  // Sottoalberi che non apre mai: niente prosa, o testo che è codice o valore e tradurlo lo romperebbe. SELECT non c'è
  // perché si scende fino alle OPTION.
  const TAG_SENZA_PROSA = Object.freeze([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH', 'CANVAS',
    'IFRAME', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO', 'PRE', 'CODE', 'KBD',
    'SAMP', 'VAR', 'TEXTAREA', 'INPUT', 'OPTION',
    'DATALIST', 'HEAD', 'TITLE',
  ]);

  // Le etichette che la traduzione legge (ovunque, e per tag).
  const ETICHETTE_TRADOTTE = Object.freeze({
    ovunque: Object.freeze(['title', 'aria-label']),
    perTag: Object.freeze({
      INPUT: Object.freeze(['placeholder', 'alt']),
      TEXTAREA: Object.freeze(['placeholder']),
      IMG: Object.freeze(['alt']),
      AREA: Object.freeze(['alt']),
      // Una voce a tendina si traduce scrivendo `label`, mai il testo: quello di una <option> senza `value` è proprio
      // ciò che il modulo invia.
      OPTION: Object.freeze(['label']),
      OPTGROUP: Object.freeze(['label']),
    }),
  });
  // Sui bottoni dei moduli la scritta è `value`: si traduce solo se il bottone non rimanda niente (niente `name`, o non
  // è di quelli che inviano). `type=image` usa `alt`.
  function valoreEtichetta(el) {
    var type = String(el.getAttribute('type') || '').toLowerCase();
    if (type === 'button' || type === 'reset') return true;
    if (type !== 'submit') return false;
    return !el.hasAttribute('name');
  }
  // Testo che vale una richiesta al modello: almeno due caratteri, con una lettera.
  function testoDaTradurre(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length >= 2 && /\p{L}/u.test(s);
  }
  // Il sito chiede di non tradurre: `translate="no"`, la classe `notranslate`, o testo che l'utente sta scrivendo.
  function nonDaTradurre(el) {
    if (el.isContentEditable) return true;
    if (el.getAttribute && el.getAttribute('translate') === 'no') return true;
    return !!(el.classList && el.classList.contains('notranslate'));
  }
  // Il testo scritto direttamente in un nodo: quello più in fondo è dei suoi figli.
  function testoProprio(nodo) {
    var c = nodo.childNodes || [], s = '';
    for (var k = 0; k < c.length; k++) if (c[k].nodeType === 3) s += c[k].nodeValue || '';
    return s.replace(/\s+/g, ' ').trim();
  }
  // Fin dove la traduzione legge un elemento: 'niente'; 'etichette' (dentro non c'è prosa, o non è HTML: rimpiazzare i
  // testi di un grafico o di una formula li romperebbe); 'tutto', e solo allora scende nei figli.
  function letturaTraduzione(el) {
    if (nonDaTradurre(el)) return 'niente';
    if (TAG_SENZA_PROSA.indexOf(String(el.tagName || '').toUpperCase()) >= 0) return 'etichette';
    if (el.namespaceURI && el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return 'etichette';
    return 'tutto';
  }
  // Le etichette di un elemento che valgono una traduzione, `{ attr, text }`, o null. Una <option> senza `label` mostra
  // il suo testo.
  function etichetteDaTradurre(el) {
    if (!el.getAttribute) return null;
    var tag = String(el.tagName || '').toUpperCase();
    var nomi = ETICHETTE_TRADOTTE.ovunque.concat(ETICHETTE_TRADOTTE.perTag[tag] || []);
    if (tag === 'INPUT' && valoreEtichetta(el)) nomi.push('value');
    var out = null;
    for (var a = 0; a < nomi.length; a++) {
      var v = el.getAttribute(nomi[a]);
      if (v === null && nomi[a] === 'label' && tag === 'OPTION') v = el.textContent;
      if (!testoDaTradurre(v)) continue;
      (out || (out = [])).push({ attr: nomi[a], text: String(v).replace(/\s+/g, ' ').trim() });
    }
    return out;
  }
  const TRADUZIONE_IN_PAGINA = Object.freeze({
    costanti: Object.freeze({ TAG_SENZA_PROSA, ETICHETTE_TRADOTTE }),
    funzioni: Object.freeze([
      valoreEtichetta, testoDaTradurre, nonDaTradurre, testoProprio, letturaTraduzione, etichetteDaTradurre,
    ]),
  });

  // Stessa regola della barra: fuori dai limiti torna dentro, illeggibile prende il predefinito.
  function durataDentro(v, [min, max], predefinito) {
    const n = Math.round(Number(v));
    const buono = Number.isFinite(n) && v !== null && v !== '' && typeof v !== 'boolean';
    return buono ? Math.max(min, Math.min(max, n)) : predefinito;
  }
  const AVVISO_SCHERMO_PIENO_LIMITI = Object.freeze({ durataMs: Object.freeze([1000, 10000]) });
  function opzioniAvvisoSchermoPieno(v) {
    const o = v && typeof v === 'object' ? v : {};
    return { durataMs: durataDentro(o.durataMs, AVVISO_SCHERMO_PIENO_LIMITI.durataMs, DEFAULT_SETTINGS.avvisoSchermoPieno.durataMs) };
  }
  const ZOOM_PAGINA_LIMITI = Object.freeze({ riquadroMs: Object.freeze([500, 10000]) });
  function opzioniZoomPagina(v) {
    const o = v && typeof v === 'object' ? v : {};
    return { riquadroMs: durataDentro(o.riquadroMs, ZOOM_PAGINA_LIMITI.riquadroMs, DEFAULT_SETTINGS.zoomPagina.riquadroMs) };
  }
  const OSSERVA_LIMITI = Object.freeze({ attesaMs: Object.freeze([300, 10000]), turniOra: Object.freeze([1, 600]) });
  function opzioniOsserva(v) {
    const o = v && typeof v === 'object' ? v : {};
    const d = DEFAULT_SETTINGS.osserva;
    return {
      attesaMs: durataDentro(o.attesaMs, OSSERVA_LIMITI.attesaMs, d.attesaMs),
      turniOra: durataDentro(o.turniOra, OSSERVA_LIMITI.turniOra, d.turniOra),
    };
  }
  // Il rischio degli strumenti per sviluppatori (#981): lo leggono la chat prima di accenderli e l'hover in Preferenze.
  const RISCHIO_STRUMENTI_SVILUPPO = 'Il rischio è che qualcuno ti convinca a incollare un comando nella console: '
    + 'quel comando agisce sul sito come se fossi tu, per esempio legge o manda i tuoi dati di quel sito. '
    + 'Le pagine di Filo restano chiuse alla console.';
  const RICERCA_FILO_LIMITI = Object.freeze({ pausaMs: Object.freeze([0, 3000]) });
  function opzioniRicercaFilo(v) {
    const o = v && typeof v === 'object' ? v : {};
    const n = Math.round(Number(o.pausaMs));
    const [min, max] = RICERCA_FILO_LIMITI.pausaMs;
    const buono = Number.isFinite(n) && o.pausaMs !== null && o.pausaMs !== '' && typeof o.pausaMs !== 'boolean';
    return { pausaMs: buono ? Math.max(min, Math.min(max, n)) : DEFAULT_SETTINGS.ricercaFilo.pausaMs };
  }
  // #3013 — ogni quante ore Filo aperto ricontrolla le versioni nuove: le leggono il main, le Preferenze e la chat.
  const AGGIORNAMENTI_ORE = Object.freeze([1, 3, 6, 12, 24]);
  function oreControlloAggiornamenti(impostazioni) {
    const n = Number(impostazioni && impostazioni.aggiornamenti && impostazioni.aggiornamenti.ogniOre);
    return AGGIORNAMENTI_ORE.includes(n) ? n : DEFAULT_SETTINGS.aggiornamenti.ogniOre;
  }
  const AGGIORNAMENTI_FERMO_MINUTI = Object.freeze([5, 10, 20, 30, 60]);
  const minutiFermoAggiornamenti = (impostazioni) => AGGIORNAMENTI_FERMO_MINUTI
    .find((m) => m === Number(impostazioni?.aggiornamenti?.fermoMinuti)) || DEFAULT_SETTINGS.aggiornamenti.fermoMinuti;
  const ANTEPRIMA_SCHEDE_LIMITI = Object.freeze({ ritardoMs: Object.freeze([0, 3000]) });
  function ritardoAnteprimaSchede(v) {
    const o = v && typeof v === 'object' ? v : {};
    const n = Math.round(Number(o.ritardoMs));
    const [min, max] = ANTEPRIMA_SCHEDE_LIMITI.ritardoMs;
    const buono = Number.isFinite(n) && o.ritardoMs !== null && o.ritardoMs !== '' && typeof o.ritardoMs !== 'boolean';
    return buono ? Math.max(min, Math.min(max, n)) : DEFAULT_SETTINGS.tabPreview.ritardoMs;
  }
  const SCRIVI_FILA_MODI = Object.freeze(['puntatore', 'clic', 'spento']);
  const scriviNellaFila = (v) => (SCRIVI_FILA_MODI.includes(v) ? v : DEFAULT_SETTINGS.scriviNellaFila);
  // Ctrl+Tab (#2376): un modo sconosciuto prende quello di serie, l'attesa dell'elenco sta fra 0 e 2 s.
  const CTRL_TAB_MODI = Object.freeze(['recenti', 'barra', 'spento']);
  const CTRL_TAB_LIMITI = Object.freeze({ elencoMs: Object.freeze([0, 2000]) });
  const POSTA_LIMITI = Object.freeze({ parallelo: Object.freeze([1, 10]) }); // oltre, il fornitore risponde «troppe richieste» (#535)
  function ctrlTab(v) {
    const o = v && typeof v === 'object' ? v : {};
    const modo = CTRL_TAB_MODI.includes(o.modo) ? o.modo : DEFAULT_SETTINGS.ctrlTab.modo;
    const n = Math.round(Number(o.elencoMs));
    const [min, max] = CTRL_TAB_LIMITI.elencoMs;
    const buono = Number.isFinite(n) && o.elencoMs !== null && o.elencoMs !== '' && typeof o.elencoMs !== 'boolean';
    return { modo, elencoMs: buono ? Math.max(min, Math.min(max, n)) : DEFAULT_SETTINGS.ctrlTab.elencoMs };
  }

  // I minuti fra due messaggi di Filo sui download (#2294): solo le scelte della pagina, la più vicina per un numero
  // qualunque; illeggibile prende il predefinito.
  const FILO_PARLA_DOWNLOAD_MIN = Object.freeze([2, 5, 10, 30, 60]);
  function minutiFraDownload(v) {
    const raw = v && typeof v === 'object' ? v.downloadOgniMin : undefined;
    const n = Number(raw);
    if (raw === null || raw === '' || typeof raw === 'boolean' || !Number.isFinite(n) || n <= 0) {
      return DEFAULT_SETTINGS.filoParla.downloadOgniMin;
    }
    return FILO_PARLA_DOWNLOAD_MIN.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
  }
  // Il nome di una scelta, uguale nella chat e nell'elenco dei cambi.
  function nomeRitmoDownload(min) {
    return Number(min) === 60 ? 'al più ogni ora' : `al più ogni ${min} minuti`;
  }
  // La lettura unica di una durata detta come capita (#949.5): «90», «1,5 ore», «due giorni», «1 minuto e 30 secondi»,
  // «un'ora e mezza», «mezz'ora», «1h30». Dà il numero in `unita`; NaN se non si legge con certezza (due numeri senza
  // unità, un intervallo, una percentuale), mai un numero preso a metà; null se non c'è una quantità. Regole e casi:
  // tests/unit/durataDaTesto.test.mjs.
  const MS_DI = { ms: 1, s: 1000, min: 60000, h: 3600000, g: 86400000, sett: 604800000, mese: 2592000000 };
  const UNITA_DETTE = {
    ms: 'ms', msec: 'ms', millisecondo: 'ms', millisecondi: 'ms', milliseconds: 'ms',
    s: 's', sec: 's', secs: 's', secondo: 's', secondi: 's', second: 's', seconds: 's',
    m: 'min', min: 'min', mins: 'min', minuto: 'min', minuti: 'min', minute: 'min', minutes: 'min',
    h: 'h', hr: 'h', hrs: 'h', ora: 'h', ore: 'h', hour: 'h', hours: 'h',
    g: 'g', gg: 'g', giorno: 'g', giorni: 'g', giornata: 'g', giornate: 'g', days: 'g',
    sett: 'sett', settimana: 'sett', settimane: 'sett', weeks: 'sett',
    mese: 'mese', mesi: 'mese', months: 'mese',
  };
  // Senza numero davanti valgono uno; «ora» e «secondo» solo se non c'è altro («ora metti 5 secondi»).
  const UNITA_SINGOLARI = new Set(['minuto', 'giorno', 'giornata', 'settimana', 'mese']);
  const UNITA_AMBIGUE = new Set(['ora', 'secondo']);
  // Un numero nudo dopo un'unità è dell'unità sotto: «1 minuto e 30» sono 90 secondi, «1h30» un'ora e mezza.
  const UNITA_SOTTO = { mese: 'g', sett: 'g', g: 'h', h: 'min', min: 's' };
  const NUMERI_A_PAROLE = { zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, 'tré': 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8,
    nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17,
    diciotto: 18, diciannove: 19 };
  const DECINE_A_PAROLE = [['vent', 20], ['trent', 30], ['quarant', 40], ['cinquant', 50], ['sessant', 60], ['settant', 70],
    ['ottant', 80], ['novant', 90]];
  function numeroAParole(w) {
    if (!w) return NaN;
    if (NUMERI_A_PAROLE[w] != null) return NUMERI_A_PAROLE[w];
    if (w === 'mille') return 1000;
    const cento = w.match(/^(.*?)cento(.*)$/);
    if (cento) {
      const per = cento[1] ? numeroAParole(cento[1]) : 1;
      const resto = cento[2] ? numeroAParole(cento[2]) : 0;
      return per >= 1 && per <= 9 && resto >= 0 && resto < 100 ? per * 100 + resto : NaN;
    }
    for (const [radice, decina] of DECINE_A_PAROLE) {
      if (!w.startsWith(radice)) continue;
      const resto = w.slice(radice.length);
      if (resto === 'i' || resto === 'a') return decina;
      const u = NUMERI_A_PAROLE[resto] ?? NUMERI_A_PAROLE[resto.replace(/^[ia]/, '')];
      return u >= 1 && u <= 9 ? decina + u : NaN;
    }
    return NaN;
  }
  function numeroInCifre(t) {
    let s = t;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else {
      if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
      const m = global.SN_NUMERI.migliaia(s);
      if (Number.isFinite(m)) return m;
    }
    return parseFloat(s);
  }
  const PAROLE_DI_ALTERNATIVA = new Set(['o', 'oppure', 'a', 'fino', 'tra', 'fra', 'or', 'to']);
  const PAROLE_DI_SCELTA = new Set(['o', 'oppure', 'or']);
  const PAROLE_LEGANTI = new Set(['e', 'and', 'd', 'di', 'per', 'ogni', 'circa', 'dopo']);
  // Fra una parola sconosciuta e l'unità che la segue non tolgono il dubbio: «fine della settimana».
  const PAROLE_DI_PASSAGGIO = new Set(['d', 'di', 'del', 'della', 'dello', 'dei', 'delle']);
  const MEZZI = new Set(['mezzo', 'mezza', 'mezz', 'metà']);
  function durataDaTesto(raw, unita = 's', opts = {}) {
    const verso = MS_DI[unita] || 1000;
    const nuda = (n) => {
      const u = typeof opts.senzaUnita === 'function' ? opts.senzaUnita(n) : (opts.senzaUnita || unita);
      return n * (MS_DI[u] || verso);
    };
    if (typeof raw === 'number') return Number.isFinite(raw) ? nuda(raw) / verso : NaN;
    // «2d» sono due giorni: dopo l'apostrofo (d'ora) la d resta una preposizione.
    const s = String(raw == null ? '' : raw).toLowerCase().replace(/(\d)\s*d(?![a-zà-ù’`´'])/g, '$1 giorni')
      .replace(/[’`´']/g, ' ').trim();
    if (!s) return null;
    if (/%|per\s*cento/.test(s) || /\d\s*[-–]\s*\d/.test(s)) return /\d/.test(s) ? NaN : null;
    const parti = s.replace(/(\d)([a-zà-ù])/g, '$1 $2').replace(/([a-zà-ù])(\d)/g, '$1 $2')
      .match(/-?\d+(?:[.,]\d+)*|[a-zà-ù]+/g) || [];
    let ms = 0;
    let letto = false;
    let pendente = null;
    let frazione = false;
    let ultima = null;
    let prima = '';
    // Quanto vale un'unità ambigua rimasta senza numero, letta solo se non c'è altro.
    let ambigua = null;
    let ignota = false;
    for (const t of parti) {
      const numero = /\d/.test(t) ? numeroInCifre(t) : numeroAParole(t);
      // L'uno sottinteso di ogni quantità senza numero («giorno», «ora», «mezz'ora», «quarto d'ora»): dopo una parola
      // che la lettura non conosce («qualche», «alcuni», «un paio di», «fine») non vale uno, e la durata si rifiuta.
      const uno = ignota ? NaN : 1;
      if (!PAROLE_DI_PASSAGGIO.has(t)) ignota = false;
      if (t === 'mezzora') {
        if (pendente != null) return NaN;
        ms += uno * MS_DI.h / 2; letto = true; ultima = 'h';
      } else if (Number.isFinite(numero)) {
        if (pendente != null) return NaN;
        pendente = numero; frazione = false;
      } else if (MEZZI.has(t)) {
        if (pendente != null) {
          if (prima === 'e') pendente += 0.5;
          else if (pendente === 1) pendente = 0.5;
          else return NaN;
        } else if (ultima && (prima === 'e' || UNITA_DETTE[prima])) ms += MS_DI[ultima] / 2;
        else pendente = uno * 0.5;
        frazione = true;
      } else if (t === 'quarto' || t === 'quarti') {
        pendente = (pendente == null ? uno : pendente) * 0.25;
        frazione = true;
      } else if (UNITA_DETTE[t]) {
        const u = UNITA_DETTE[t];
        if (pendente != null) { ms += pendente * MS_DI[u]; pendente = null; letto = true; ultima = u; frazione = false; }
        else if (UNITA_SINGOLARI.has(t)) { ms += uno * MS_DI[u]; letto = true; ultima = u; }
        else if (UNITA_AMBIGUE.has(t) && ambigua == null) ambigua = uno * MS_DI[u];
      } else if (PAROLE_DI_ALTERNATIVA.has(t)) {
        if (pendente != null || (letto && PAROLE_DI_SCELTA.has(t))) return NaN;
      } else if (!PAROLE_LEGANTI.has(t)) {
        // Un numero seguito da una parola qualunque non era una durata: «una volta ogni dieci minuti».
        pendente = null; frazione = false; ignota = true;
      }
      prima = t;
    }
    if (pendente != null) {
      if (ultima) {
        const sotto = frazione ? ultima : UNITA_SOTTO[ultima];
        if (!sotto) return NaN;
        ms += pendente * MS_DI[sotto];
      } else if (ambigua != null) ms += pendente * ambigua;
      else ms += nuda(pendente);
      letto = true;
    } else if (!letto && ambigua != null) { ms += ambigua; letto = true; }
    return letto ? ms / verso : null;
  }
  // In Privacy massima, quanto aspetta Filo prima di dimenticare un sito lasciato (#756.1): subito, qualche minuto, un'ora.
  // La scelta più vicina per un numero qualunque; illeggibile prende il predefinito.
  const DIMENTICA_SITO_MIN = Object.freeze([0, 5, 60]);
  function minutiPrimaDiDimenticare(v) {
    const raw = v && typeof v === 'object' ? v.dimenticaDopoMin : undefined;
    const n = Number(raw);
    if (raw === null || raw === '' || typeof raw === 'boolean' || !Number.isFinite(n) || n < 0) {
      return DEFAULT_SETTINGS.security.cookies.dimenticaDopoMin;
    }
    return DIMENTICA_SITO_MIN.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
  }
  function nomeMargineDimentica(min) {
    const n = Number(min);
    return n === 0 ? 'subito' : n === 60 ? 'dopo un\'ora' : `dopo ${n} minuti`;
  }
  // I minuti detti come capita in chat: «30», «mezz'ora», «dieci minuti», «un'ora e mezza», «2 ore». NaN se non si capisce.
  function minutiDaTesto(raw) {
    const n = durataDaTesto(raw, 'min');
    return n == null ? NaN : n;
  }

  // Tetto di una lezione, contato come lo stile: una regola su come comportarsi
  // ci sta larga, un testo che nessuno rilegge nel popup no (#592).
  const LESSON_MAX = 800;

  // La memoria di Filo entra nei prompt imbustata (#592): profilo, preferenze
  // apprese e lezioni le scrive Filo, ma da conversazioni che possono aver letto
  // una pagina ostile. Il tetto è largo: la memoria intera deve arrivare.
  const MEMORIA_MAX = 200 * 1024;
  // Il testo di un campo che «Valuta» manda (#1449): un saggio intero ci sta; oltre, l'Aiuto dice all'utente dove si ferma.
  const VALUTA_MAX_CARATTERI = 100000;
  // Il quadrato per fermare compare sotto il dito che ha appena mandato: per questo tempo ignora clic e Invio a vuoto,
  // così il secondo colpo di un doppio clic non ferma quello che è appena partito (#1296). Home e Aiuto.
  const PAUSA_QUADRATO_MS = 500;
  function memoriaImbustata({ profilo, preferenze, espansioni } = {}, etichettaProfilo = 'PROFILO UTENTE') {
    const corpo = `${etichettaProfilo}:\n${profilo || '(vuoto)'}\n\n`
      + `PREFERENZE:\n${preferenze || '(vuoto)'}`
      + (espansioni ? `\n\n${espansioni}` : '');
    return esterno().imbusta({ tipo: 'MEMORIA_FILO', testo: corpo, conIntestazione: true, max: MEMORIA_MAX });
  }

  // Preset di stile per gli agenti rivolti all'utente. `key` è solo per l'UI;
  // ciò che viene salvato e iniettato è `text`. `key: ''` = nessuno stile.
  const AGENT_STYLE_PRESETS = [
    { key: '', label: 'Nessuno (predefinito)', text: '' },
    {
      key: 'professionale',
      label: 'Professionale',
      text: 'Rispondi in modo professionale e formale: tono cortese e competente, frasi chiare e precise, niente gergo eccessivo né battute.',
    },
    {
      key: 'amichevole',
      label: 'Amichevole',
      text: 'Rispondi in modo amichevole e caloroso, come faresti con un amico: tono informale, incoraggiante e positivo.',
    },
    {
      key: 'conciso',
      label: 'Conciso',
      text: 'Rispondi nel modo più conciso possibile: vai dritto al punto, niente preamboli, ripetizioni o chiusure superflue.',
    },
    {
      key: 'dettagliato',
      label: 'Dettagliato',
      text: 'Fornisci risposte complete e approfondite, con esempi e spiegazioni passo passo quando aiutano la comprensione.',
    },
  ];

  // Azioni conversazionali: ricevono lo stile di scrittura scelto in Preferenze. Quelle
  // funzionali (traduzione, spellcheck, trascrizione) no, o ne altererebbe l'output.
  const STYLE_AWARE_ACTIONS = [
    ACTIONS.EXPLAIN,
    ACTIONS.EXPLAIN_DEEP,
    ACTIONS.EXPLAIN_LINK,
    ACTIONS.HELP,
    ACTIONS.FILO_DASHBOARD,
    // Resta elencato perché il comportamento non cambi sotto i piedi a chi lo usa già.
    ACTIONS.EDITOR_TITLE,
    ACTIONS.EDITOR_SUMMARY,
  ];

  // «NESSUNA SPIEGAZIONE» è la rinuncia di «Spiega», ma lo stesso prompt chiede
  // al modello anche la conversione degli importi: una risposta che porta tutte
  // e due non si butta via intera, o l'utente resta senza il prezzo in euro
  // (#724). Torna cosa mostrare: stringa vuota = rinuncia vera.
  const RINUNCIA_SPIEGA = /NESSUNA\s+SPIEGAZIONE/i;
  function spiegazioneDaMostrare(text) {
    let t = String(text == null ? '' : text).trim();
    if (!RINUNCIA_SPIEGA.test(t)) return t;
    t = t.replace(/NESSUNA\s+SPIEGAZIONE/ig, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(t)) return '';
    t = t.replace(/^[\s:,;.\-–—]+/, '').trim();
    const solaParentesi = t.match(/^\(([^()]*)\)$/s);
    return solaParentesi ? solaParentesi[1].trim() : t;
  }

  // Per azione, perché nel messaggio di sistema dell'editor c'è il documento
  // dell'utente, che può contenere un titolo «# Sicurezza» qualunque.
  const INIZIO_ANTI_INGANNO = {
    [ACTIONS.HELP]: SEZIONE_SICUREZZA_AIUTO,
  };

  // Le domande dopo di «Spiega» rimandano i messaggi già composti: la busta del
  // giro prima si toglie, o lo stile arriva al modello una volta per giro (#592).
  function senzaStile(content) {
    const E = esterno();
    const { inizio, fine } = E.marcature('STILE_UTENTE');
    const a = content.indexOf(`${E.TIPI.STILE_UTENTE.intestazione}\n${inizio}\n`);
    if (a < 0) return content;
    const b = content.indexOf(`\n${fine}`, a);
    if (b < 0) return content;
    let prima = content.slice(0, a);
    let dopo = content.slice(b + fine.length + 1);
    if (prima.endsWith('\n\n')) prima = prima.slice(0, -2);
    else if (dopo.startsWith('\n\n')) dopo = dopo.slice(2);
    return prima + dopo;
  }

  // Lo stile entra imbustato (l'ha salvato l'utente, ma può averglielo proposto
  // un modello che leggeva una pagina) e PRIMA delle regole anti-inganno: dopo,
  // avrebbe l'ultima parola su di esse (#592). Quelle regole chiudono la parte
  // fissa, quindi il prefisso comune a tutti resta quasi intero (#422).
  function injectAgentStyle(messages, action, styleText) {
    const style = typeof styleText === 'string' ? testoLeggibile(styleText) : '';
    if (!Array.isArray(messages) || !style) return messages;
    if (!STYLE_AWARE_ACTIONS.includes(action)) return messages;
    const blocco = esterno().imbusta({ tipo: 'STILE_UTENTE', testo: style, conIntestazione: true });
    const idx = messages.findIndex((m) => m && m.role === 'system' && typeof m.content === 'string');
    if (idx < 0) return [{ role: 'system', content: blocco }, ...messages];
    const content = senzaStile(messages[idx].content);
    const ancora = INIZIO_ANTI_INGANNO[action];
    const at = ancora ? content.indexOf(ancora) : -1;
    let nuovo;
    if (at >= 0) nuovo = `${content.slice(0, at)}${blocco}\n\n${content.slice(at)}`;
    else nuovo = content ? `${content}\n\n${blocco}` : blocco;
    const copy = messages.slice();
    copy[idx] = { ...copy[idx], content: nuovo };
    return copy;
  }

  const SAVED_PAGES_LIMIT = 1000;
  // Le pagine tolte da «Aperti per dopo» che si ritrovano (#844.1): mesi di rimozioni, e chi esce lo si dice. La
  // miniatura (fino a 60 KB) resta alle più recenti: centinaia peserebbero megabyte nel file dei dati.
  const SAVED_PAGES_TOLTE_LIMIT = 500;
  const SAVED_PAGES_TOLTE_MINIATURE = 50;
  // #525 — quanta parte della trascrizione di una chat viene mandata al
  // modello che le assegna titolo e tipo. Non è un tetto su ciò che si
  // CONSERVA (una chat si salva sempre intera): è solo quanto basta a
  // riconoscere «discussione» da «comando». Il taglio prende testa e coda
  // della conversazione, così anche una chat lunghissima resta riconoscibile
  // (vedi SN_CHAT_ARCHIVE.transcriptForTriage).
  const FILO_CHAT_TRIAGE_CHARS = 4000;
  // Risposte tenute in cache per OGNI funzione (#1097.4), non per tutte insieme.
  const AI_CACHE_MAX_PER_FUNZIONE = 200;
  // Tetto del file della cache delle risposte (#1258): il caso peggiore realistico (circa 45 funzioni × 200 risposte
  // × 2 KB, 18 MB) sta nelle voci vive, tre quarti del tetto; il resto è il margine per le righe da compattare.
  const AI_CACHE_MAX_BYTES = 32 * 1024 * 1024;
  // Una copia oltre il tetto per voce non entra e si dice; oltre quello di tutta la lista escono le più vecchie, perché
  // il file si riscrive intero a ogni copia (#2557). Uno screenshot 4K pesa di solito meno di 5 MB.
  const CLIPBOARD_HISTORY_MAX = 200;
  const CLIPBOARD_VOCE_MAX_BYTE = 20 * 1024 * 1024;
  const CLIPBOARD_HISTORY_MAX_BYTE = 60 * 1024 * 1024;

  const PAGES_WITHOUT_MENU_PREFIXES = [
    'chrome://',
    'chrome-extension://',
    'edge://',
    'about:',
    'view-source:',
    'devtools://',
  ];

  // I prompt si costruiscono alla prima lettura: chi apre una pagina o legge una chiave non li paga. In Node prompts.js
  // si carica da solo; una pagina che li usa lo include (sentinella: constantsDiviso.test).
  let prompts = null;
  // Il codice pubblico di Filo (#1658): l'assistente lo dà a chi lo chiede e lo legge per rispondere su com'è fatto.
  const CODICE_DI_FILO = 'https://github.com/sathyaram1/Filo';
  function promptsDiSistema() {
    if (prompts) return prompts;
    if (!global.SN_PROMPTS && typeof require === 'function') require('./prompts.js');
    if (!global.SN_PROMPTS) throw new Error('SN_PROMPTS mancante: questa pagina usa i prompt, carica shared/prompts.js');
    prompts = global.SN_PROMPTS.crea({
      descriviSistema, unaRigaDiDati, esterno, SEZIONE_SICUREZZA_AIUTO, GENERE_UTENTE, INIZIO_ACCOGLIENZA, INIZIO_CONTESTO_CHAT,
      INIZIO_DA_FILO, INIZIO_MESSAGGIO_UTENTE, NUMERI_NEL_MARKER, DATE_DA_GIUDICARE, testoLeggibile, VALUTA_MAX_CARATTERI,
      memoriaImbustata, injectAgentStyle, CODICE_DI_FILO, SEGNALAZIONE_SENZA_PERSONA,
    });
    return prompts;
  }

  // L'interruttore delle altre applicazioni si offre solo quando un'azione di Filo usa il componente: da #781 lo usa
  // computer(usa). Spento, accenderlo scaricherebbe 35-50 MB per niente.
  const ALTRE_APP_IN_USO = true;
  function altreAppOfferta(env = typeof process !== 'undefined' && process ? process.env : null) {
    if (ALTRE_APP_IN_USO) return true;
    const prova = typeof global.SN_VARIABILE_DI_PROVA === 'function' && global.SN_VARIABILE_DI_PROVA('FILO_USER_DATA');
    return !!(env && prova && env.FILO_ALTRE_APP_PACCHETTI);
  }

  global.SN_CONST = {
    altreAppOfferta,
    CODICE_DI_FILO,
    // Chi legge i numeri della conversazione salta i suoi esempi (calcMarkers.js, numeriDellaConversazione).
    NUMERI_NEL_MARKER,
    DATE_DA_GIUDICARE,
    STORAGE_KEYS,
    CORRETTORE_TEMPI,
    tempiCorrettore,
    CORRETTORE_SOGLIE,
    soglieCorrettore,
    AUTOMATION,
    ACTIONS,
    // Le chiamate di un giro tipico di un compito ricorrente (#3452): le leggono la stima al mese e la scelta dei modelli.
    COMPITO_CHIAMATE: 8,
    ...MODELLI,
    nascosteDellaTraduzione,
    NASCOSTE_TRADUZIONE,
    COMMENTI_TUTTI,
    modoCommentiTutti,
    ACCESSI_LETTURA,
    accessiLettura,
    SONDAGGIO_BT,
    sondaggioBluetooth,
    ACCESI_BT,
    ACCESI_DETTI,
    sceltaAccesi,
    accesiPerDispositivo,
    APPUNTI_DA,
    APPUNTI_DETTI,
    PROPOSTE_FOTO,
    sceltaAppunti,
    NOME_DISPOSITIVO_MAX,
    testoDaTradurre,
    testoProprio,
    letturaTraduzione,
    etichetteDaTradurre,
    TRADUZIONE_IN_PAGINA,
    modoNascoste,
    DICTATION_LIMITS,
    dictationTimes,
    CAMPI_PROXY,
    leggiProxy,
    credenzialiProxy,
    segretiDelProxy,
    percorsiSegreti,
    CHIAVI_STORAGE_SOLO_MAIN,
    FRASE_ACCESSO_FALLITO,
    CAMPO_SEGRETI_CIFRATI,
    campiSegreti,
    haSegreti,
    DEFAULT_SETTINGS,
    AGENT_STYLE_MAX,
    agentStyleLength,
    BARRA_LATERALE_LIMITI,
    VELOCITA_MEDIA,
    velocitaAccanto,
    nomeVelocita,
    ALLEGATI_CHAT,
    opzioniBarraLaterale,
    PANNELLO_DESTRO_LIMITI,
    opzioniPannelloDestro,
    MENU_ICONE_LIMITI,
    MENU_ICONE_NOME,
    MENU_ICONE_CHIUSURA,
    opzioniMenuIcone,
    RIGHE_SELEZIONE_LIMITI,
    righeSelezione,
    AVVISO_SCHERMO_PIENO_LIMITI,
    opzioniAvvisoSchermoPieno,
    ZOOM_PAGINA_LIMITI,
    opzioniZoomPagina,
    OSSERVA_LIMITI,
    opzioniOsserva,
    RICERCA_FILO_LIMITI,
    opzioniRicercaFilo,
    RISCHIO_STRUMENTI_SVILUPPO,
    ANTEPRIMA_SCHEDE_LIMITI, ritardoAnteprimaSchede,
    AGGIORNAMENTI_ORE, oreControlloAggiornamenti, AGGIORNAMENTI_FERMO_MINUTI, minutiFermoAggiornamenti,
    SCRIVI_FILA_MODI, scriviNellaFila, CTRL_TAB_MODI, CTRL_TAB_LIMITI, ctrlTab,
    POSTA_LIMITI,
    FILO_PARLA_DOWNLOAD_MIN,
    minutiFraDownload,
    DIMENTICA_SITO_MIN,
    minutiPrimaDiDimenticare,
    nomeMargineDimentica,
    nomeRitmoDownload,
    minutiDaTesto,
    durataDaTesto,
    testoLeggibile,
    LESSON_MAX,
    MEMORIA_MAX,
    memoriaImbustata,
    rigaNomeModello,
    VALUTA_MAX_CARATTERI,
    PAUSA_QUADRATO_MS,
    AGENT_STYLE_PRESETS,
    STYLE_AWARE_ACTIONS,
    INIZI_VARIABILI_CHAT,
    INIZIO_ACCOGLIENZA,
    GENERE_UTENTE,
    INIZIO_CONTESTO_CHAT,
    INIZIO_PARTE_UTENTE,
    INIZIO_DA_FILO,
    INIZIO_MESSAGGIO_UTENTE,
    INIZIO_ANTI_INGANNO,
    injectAgentStyle,
    spiegazioneDaMostrare,
    SISTEMI,
    descriviSistema,
    unaRigaDiDati,
    get PROMPTS() { return promptsDiSistema(); },
    SEGNALAZIONE_SENZA_PERSONA,
    FILO_CHAT_TRIAGE_CHARS,
    SAVED_PAGES_LIMIT,
    SAVED_PAGES_TOLTE_LIMIT,
    SAVED_PAGES_TOLTE_MINIATURE,
    AI_CACHE_MAX_PER_FUNZIONE,
    AI_CACHE_MAX_BYTES,
    CLIPBOARD_HISTORY_MAX,
    CLIPBOARD_VOCE_MAX_BYTE,
    CLIPBOARD_HISTORY_MAX_BYTE,
    PAGES_WITHOUT_MENU_PREFIXES,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
