// I messaggi della home e di ciò che Filo sa: stato del computer, memoria e diario, intervista, timer, avvisi, carte,
// compiti, cambi. Le conversazioni stanno in chat.js. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.filo = {
    // === Filo dashboard ===
    // Filo State: assembla stato programmatico (tab aperte, tempo, processi).
    // Risposta: { ok, state: {...}, stateText: "..." }
    FILO_GET_STATE: 'filo_get_state',
    // Batteria, rete (col nome del Wi-Fi) e Bluetooth (coi nomi dei dispositivi): dati del computer, solo alle
    // pagine di Filo. La richiesta tiene sveglio il lettore per 90 s: la home la ripete mentre è in vista.
    // → { ok, stato: { batteria, rete, bluetooth, letto } | null }
    SISTEMA_STATO: 'sistema_stato',
    // main → pagine filo:// quando una lettura cambia. { stato }
    SISTEMA_AGGIORNATO: 'sistema_aggiornato',
    // main → pagine filo:// (#2395): l'elenco Bluetooth ridecorato senza rileggerlo (un sondaggio, un nome nuovo).
    // { cosa: 'bluetooth', r } con `r` come la risposta di SISTEMA_COMANDA con elenca.
    SISTEMA_ELENCO: 'sistema_elenco',
    // Volume, Bluetooth, Wi-Fi e batteria a comando (#874, #2407), solo dalle pagine di Filo: aziona il sistema
    // operativo, e a un sito non si dà. La stessa porta dell'azione della chat.
    // { richiesta: { cosa: 'volume'|'bluetooth'|'wifi'|'batteria', … } } → { ok, cosa, … } oppure { ok: false, errore, frase, dove?, apri? }
    SISTEMA_COMANDA: 'sistema_comanda',
    // main → pagine filo:// (#2396): un abbinamento Bluetooth in corso. { giro, fase: 'inizio'|'chiede'|'fine', nome,
    // indirizzo, tipo?, pin?, ok? }; con 'chiede' il dispositivo vuole un codice (ConfirmPinMatch, ProvidePin, DisplayPin).
    SISTEMA_ABBINA: 'sistema_abbina',
    // pagina filo:// → main: la risposta al codice. { giro, si, pin? } → { ok }. Vale solo per la domanda aperta.
    SISTEMA_ABBINA_RISPOSTA: 'sistema_abbina_risposta',
    // main → pagine filo:// (#2400): una rete Wi-Fi nuova chiesta a parole vuole la password; la home apre l'app Wi-Fi
    // sul suo campo. { rete } (il nome vero). La password non passa mai di qui.
    SISTEMA_WIFI_CHIEDE: 'sistema_wifi_chiede',
    // cornice → main (#2398): il pulsante del toast di un dispositivo Bluetooth acceso. { id, fai: 'collega'|'annulla' }
    // → { ok }. `id` è una proposta fatta dal main in questa sessione: indirizzi e nomi non arrivano da chi chiede.
    BLUETOOTH_ACCESO: 'bluetooth_acceso',
    // Gli avvisi al centro dello schermo (#4306), dalle pagine di Filo. Le voci che questo computer può dare:
    // → { ok, voci: { batteria, dispositivi, rete, download, avvisoWindows } }.
    AVVISI_CENTRO_VOCI: 'avvisi_centro_voci',
    // L'avviso com'è, dal vero: { campo (di avvisiCentro), valore? (non ancora salvato) } → { ok }.
    AVVISI_CENTRO_ESEMPIO: 'avvisi_centro_esempio',
    // La riga della home: { windows: true } rimette l'avviso di Windows al posto di quello di Filo, false il contrario → { ok }.
    AVVISI_CENTRO_WINDOWS: 'avvisi_centro_windows',
    // Il cambio da solo della rete Wi-Fi (#4309): → { ok, possibile, sta }. `possibile`: il computer dice quali reti ci
    // sono intorno; `sta`: Filo sta per passare a un'altra, perché questa non dà Internet.
    RETE_DA_SOLA: 'rete_da_sola',
    // Apre la pagina delle impostazioni del sistema dove si concede un permesso mancante. { chiave } (una di
    // IMPOSTAZIONI in src/main/services/comandiSistema.js: l'indirizzo non arriva mai da chi chiede) → { ok }
    SISTEMA_APRI_IMPOSTAZIONI: 'sistema_apri_impostazioni',
    // Genera dashboard (messaggio centro + suggerimenti). Usa cache con cooldown.
    // { force?: boolean }
    // Risposta: { ok, message, suggestions, cached, ts }
    FILO_GENERATE_DASHBOARD: 'filo_generate_dashboard',
    // La home vista per la prima volta dalla persona, per i contatori (#1467): la pagina lo dice quando arriva davanti.
    // Risposta: { ok }
    FILO_HOME_VISTA: 'filo_home_vista',
    // #825.1 — «Svuota la cache» della pagina Sicurezza: solo la cache di navigazione, mai cookie o accessi. → { ok }
    CACHE_SVUOTA: 'cache_svuota',

    // CRUD memoria/contenuti dashboard
    FILO_GET_MEMORY: 'filo_get_memory',
    // La memoria come la legge l'utente nelle Preferenze (#592): moduli divisi
    // in righe e lezioni ancora da riordinare. Solo pagine filo://.
    // Risposta: { ok, moduli: [{ nome, righe }], lezioni: [{ ts, text }] }
    FILO_MEMORY_VIEW: 'filo_memory_view',
    // Toglie UNA riga: { modulo, riga } oppure { lezione: { ts, text }, fonti? } (`fonti` ritrova la riga in cui la
    // lezione è già stata riordinata). La riga resta nascosta nel quaderno (#872).
    // Solo pagine filo://. Risposta: { ok, tolta, id, ids? (la lezione: tutte le sue nascoste), giaTolta? }.
    FILO_MEMORY_FORGET: 'filo_memory_forget',
    // main → home: i ricordi passati dal guardiano (#592.5, #4500). { chat, turno, voci } (voci d'archivio
    // LEZIONE_IMPARATA): la chat li mostra sotto la risposta delle ore `turno`. Con `alPosto`, prendono il posto delle righe
    // con lo stesso ricordo, dovunque stiano.
    FILO_LEZIONI_IMPARATE: 'filo_lezioni_imparate',
    // Un gesto sulla riga di un ricordo: { chat, id, cosa: 'annulla' | 'rimetti' | 'salva' | 'lascia' | 'correggi', testo? }.
    // Solo pagine filo://. Risposta: { ok, voce } (la riga com'è adesso) o { ok: false, error } (la frase da mostrare).
    FILO_RICORDO: 'filo_ricordo',
    // Il quaderno delle memorie (#872): righe con data e fonti risolte nel filo, lezioni, siti tenuti aperti e
    // righe nascoste. Solo pagine filo://.
    // Risposta: { ok, moduli: [{ nome, righe: [{ testo, via, nata, corretta, fonti: [{ id, ts, chat?, i? }] }] }], lezioni, sempreAperte, nascoste,
    //   diario: { ore, giorni, nascoste } } (le righe della compattazione, con `id` e le stesse fonti risolte)
    FILO_QUADERNO: 'filo_quaderno',
    // Una riga del diario (#1563): { id, cosa: 'correggi' | 'togli' | 'rimetti' | 'per_sempre', testo? }. Risponde come il
    // gesto gemello sulla memoria. Solo pagine filo://.
    FILO_DIARIO_RIGA: 'filo_diario_riga',
    // Main → sole pagine filo://: il diario è cambiato, senza contenuto: chi lo mostra lo richiede.
    FILO_DIARIO_CAMBIATO: 'filo_diario_cambiato',
    // La correzione di una riga: { via: { modulo, riga } | { lezione }, testo }. Risposta: { ok, corretta } o { ok:false, error }.
    FILO_MEMORY_EDIT: 'filo_memory_edit',
    // Una riga nascosta torna in memoria: { id, da?, lezione?, fonti? }. Risposta: { ok, rimessa, ricordata? } (con
    // `lezione`, `ricordata`: dopo questo passo la lezione è di nuovo in memoria, da qualunque posto).
    FILO_MEMORY_RESTORE: 'filo_memory_restore',
    // Una riga nascosta si cancella per sempre: { id }. Risposta: { ok, cancellata }.
    FILO_MEMORY_FOREVER: 'filo_memory_forever',
    // Un ricordo che il guardiano non ha potuto giudicare, in cima al quaderno: { id, tieni, testo? } (`testo`: corretto
    // prima di salvarlo). Risposta: { ok, scritta, rifiuto? }. Solo pagine filo://.
    FILO_MEMORIA_PROPOSTA: 'filo_memoria_proposta',
    // Quanto costa e quanto fa aspettare una soglia di compattazione: { soglia }. Risposta: { ok, testo } (la frase
    // accanto al campo). Solo pagine filo://.
    FILO_STIMA_SOGLIA: 'filo_stima_soglia',
    // Dov'è un evento del filo o una conversazione, per saltarci dalla home (#872, #3031): { id }. Risposta:
    // { ok, dove: { tipo: 'messaggio' | 'chat' | 'pagina', chat, i, ts, app } | null }.
    FILO_DOVE: 'filo_dove',
    // Main → la sola home che ha chiesto filo(vai) (#3031): { chat, i, app, ts }, come FILO_DOVE. La home ci va e apre.
    FILO_VAI_A: 'filo_vai_a',
    // Main → sole pagine filo://: la memoria è cambiata. Porta { moduli, lezioni }
    // come FILO_MEMORY_VIEW, così chi la mostra non la richiede.
    FILO_MEMORY_CHANGED: 'filo_memory_changed',
    // Mittenti e siti fidati (#534), per le Preferenze. Tutti solo pagine filo://: sono dati dell'utente, e
    // alzare la fiducia la dà solo chi la chiede da Filo.
    // VISTA → { ok, mittenti: [{ indirizzo, via, dal }], siti: [{ sito, via, dal }] }
    FIDUCIA_VISTA: 'fiducia_vista',
    // PREPARA { mittente | sito } → { ok, tipo, voce, gia, sconsiglio }: cosa si segnerebbe, prima della conferma.
    FIDUCIA_PREPARA: 'fiducia_prepara',
    // AGGIUNGI { mittente | sito } → { ok, voce, aggiunto, error }. Chi la manda ha già avuto la «conferma».
    FIDUCIA_AGGIUNGI: 'fiducia_aggiungi',
    // TOGLI { mittente | sito } → { ok, tolto }. Senza conferma: abbassa la fiducia.
    FIDUCIA_TOGLI: 'fiducia_togli',
    // Main → pagine filo://: gli elenchi sono cambiati (dalla chat, dalle Preferenze, dagli Inviati).
    FIDUCIA_CAMBIATA: 'fiducia_cambiata',
    // La posta letta in sottofondo (#535). Solo pagine filo://. { cosa: 'home' | 'pagina' } legge; 'chiudi', 'rimetti',
    // 'apri' { id }, 'proposta' { id, proposta, si, confermato }, 'congeda', 'classe' { classe, riaccendi },
    // 'riprova' { id? }, 'vecchie', 'togli' { id }, 'svuota'. → { ok, error?, … } (services/handlers/posta.js).
    POSTA: 'posta_sottofondo',
    // Main → pagine filo://: il giro o la sua memoria sono cambiati, chi li mostra li richiede.
    POSTA_CAMBIATA: 'posta_cambiata',
    // Stato della micro-intervista di benvenuto (#524). Solo pagine filo://.
    // Risposta: { ok, onboarding: { done, ticked, thread, … }, welcome }
    FILO_GET_ONBOARDING: 'filo_get_onboarding',
    // Rilancia l'intervista da capo (pulsante in Preferenze): azzera spunte,
    // conversazione e il segno "già accolto". Solo pagine filo://.
    // L'intervista precedente NON si perde: viene archiviata in `past`.
    // Con { riprendi: true } («Riprendiamola» della home) riapre invece quella
    // chiusa a metà, dov'era. Risposta: { ok, onboarding, resume? }
    FILO_RESTART_ONBOARDING: 'filo_restart_onboarding',
    // Toglie un'intervista conservata { chiave } (la × in Preferenze). Solo
    // pagine filo://. Risposta: { ok, onboarding, tolta }
    FILO_ONBOARDING_TOGLI: 'filo_onboarding_togli',
    // Chiude l'intervista SENZA passare dal modello: è il pulsante "Salta
    // l'accoglienza" della chat, la via d'uscita che funziona anche quando il
    // modello non risponde (rete assente, provider giù, crediti finiti). Solo
    // pagine filo://. Risposta: { ok, onboarding }
    FILO_CLOSE_ONBOARDING: 'filo_close_onboarding',
    // L'utente ha letto la riga che la home mostra dopo un'accoglienza chiusa a metà: si spegne.
    // Solo filo://. → { ok, onboarding }
    FILO_ONBOARDING_NOTICE_SEEN: 'filo_onboarding_notice_seen',
    // Gli appunti sono file dell'editor: li scrive l'azione SALVA_APPUNTO, li legge l'editor.
    FILO_GET_TIMERS: 'filo_get_timers',
    FILO_ADD_TIMER: 'filo_add_timer',              // { label, seconds }
    FILO_DELETE_TIMER: 'filo_delete_timer',        // { id }
    FILO_RESTORE_TIMER: 'filo_restore_timer',      // { id } — rimette l'ultimo tolto, com'era
    FILO_PAUSE_TIMER: 'filo_pause_timer',          // { id } — mette in pausa un timer (congela il conto alla rovescia)
    FILO_RESUME_TIMER: 'filo_resume_timer',        // { id } — riprende un timer in pausa
    FILO_STOP_TIMER_ALARM: 'filo_stop_timer_alarm', // { id } — silenzia/rimuove un timer che sta suonando
    FILO_SNOOZE_TIMER: 'filo_snooze_timer',        // { id, minuti } — #2097: smette di suonare e risuona fra `minuti`
    FILO_REPEAT_TIMER: 'filo_repeat_timer',        // { id } — #2097: il timer riparte con la sua durata
    FILO_GET_NOTIFICATIONS: 'filo_get_notifications',
    FILO_DISMISS_NOTIFICATION: 'filo_dismiss_notification', // { id }
    // #811 — «Non dirmelo più» sull'avviso che consiglia un livello di autonomia: lo spegne e chiude l'avviso. { id } → { ok }
    CONSIGLIO_AUTONOMIA_SPEGNI: 'consiglio_autonomia_spegni',
    // #2390 — gli avvisi della barra volati nella colonna della home (il modello sta nella shell della finestra), solo
    // pagine filo://. LEGGI {} → { ok, carte }; AZIONE { id, azione: 'chiudi' | 'assorbi' | indice } → { ok };
    // COLONNA è l'annuncio { carte } alle home della finestra a ogni cambio.
    AVVISI_COLONNA: 'avvisi_colonna',
    AVVISI_COLONNA_LEGGI: 'avvisi_colonna_leggi',
    AVVISI_COLONNA_AZIONE: 'avvisi_colonna_azione',
    // #1288 — dal documento principale di una scheda: dove stanno menu, riquadri e riga per scrivere di Filo, che la
    // pila della barra non deve coprire. { zone: [{ x, y, w, h, modo: 'copre' | 'spinge' }] } in px della pagina.
    AVVISI_ZONE: 'avvisi_zone',
    // #1453.1 — (riquadro incorporato → main → documenti che lo contengono) { aperto } il menu del tasto destro si è
    // aperto o chiuso nel documento di un riquadro incorporato: le pile degli avvisi di sopra gli stanno sotto.
    MENU_IN_UN_RIQUADRO: 'menu_in_un_riquadro',
    // «Installa» sulla carta della versione nuova (#786): scarica, e si installa alla chiusura. {} → { ok } | { ok:false, error }
    FILO_INSTALLA_AGGIORNAMENTO: 'filo_installa_aggiornamento',
    // «Annulla» sulla stessa carta (#786.1), finché l'installazione non è partita. {} → { ok, annullato } | { ok:false, error }
    FILO_ANNULLA_AGGIORNAMENTO: 'filo_annulla_aggiornamento',
    // Le carte della home (#870), solo pagine filo://. La mossa è quella di SN_CARTE_HOME.applica: la pagina
    // manda il cambio, non la disposizione intera; { tipo: 'annulla' } rifà la home com'era prima dell'ultima mossa.
    // CAMBIATE va alle pagine di Filo quando la disposizione cambia. `rinnovata`: la griglia di partenza nuova, una volta.
    CARTE_HOME_GET: 'carte_home_get',             // {} → { ok, layout, primoIncontro, rinnovata? }
    CARTE_HOME_MODIFICA: 'carte_home_modifica',   // { mossa, genere? } → { ok, layout } | { ok:false, error, layout } ; genere: il tipo della carta di sinistra mossa, per l'appunto di Filo
    CARTE_HOME_CAMBIATE: 'carte_home_cambiate',   // broadcast { layout, aParole?, tornate? } ; aParole: una mossa chiesta a parole, che Ctrl+Z annulla ; tornate: { tipo, prima } se ha cambiato tutta la disposizione
    // La barra dei siti della nuova scheda (#1803), solo pagine filo://. La mossa è quella di SN_BARRA_SITI.applica;
    // AVVIA prende l'id di una voce-programma, mai un percorso.
    BARRA_SITI_GET: 'barra_siti_get',             // {} → { ok, voci }
    BARRA_SITI_MODIFICA: 'barra_siti_modifica',   // { mossa } → { ok, voci, voce? } | { ok:false, error, voci }
    BARRA_SITI_AVVIA: 'barra_siti_avvia',         // { id } → { ok } | { ok:false, error }
    BARRA_SITI_CAMBIATA: 'barra_siti_cambiata',   // broadcast { voci }
    // La riflessione (#3450), solo pagine filo://. `cosa`: 'stato' → { ok, argomenti: [{ id, titolo }] }; 'fallo' e 'no',
    // con { giorno, voce, confermato? }, rispondono a una proposta → { ok } | { ok:false, error, digita? }: con `digita`
    // va scritta la parola, e poi si rimanda con `confermato`.
    FILO_RIFLESSIONE: 'filo_riflessione',
    // Cosa aspetta l'utente e cosa è stato fermato (#4505), solo pagine filo://. { cosa: 'elenco' } → { ok, righe }; le altre
    // vogliono { id } e, dove serve, { confermato, testo }. Forma delle righe e delle risposte: src/main/services/inSospeso.js.
    IN_SOSPESO: 'in_sospeso',
    IN_SOSPESO_CAMBIATO: 'in_sospeso_cambiato',   // broadcast {}: chi mostra l'elenco lo rilegge
    // La salute del computer (#4268), solo pagine filo://. `cosa` e i suoi campi: handlers/salute.js.
    SALUTE_COMPUTER: 'salute_computer_pagina',
    SALUTE_CAMBIATA: 'salute_cambiata',           // broadcast { id }: un piano è cambiato, chi lo mostra lo rilegge
    // Il riavvio che un aggiornamento di Windows aspetta (#4308), solo pagine filo://. `cosa`: handlers/riavvioPc.js.
    RIAVVIO_PC: 'riavvio_pc_pagina',
    // I compiti ricorrenti (#3452), solo pagine filo://. `cosa` e i suoi campi: handlers/compitiRicorrenti.js.
    COMPITI_RICORRENTI: 'compiti_ricorrenti',
    COMPITI_RICORRENTI_CAMBIATI: 'compiti_ricorrenti_cambiati', // broadcast {}
    // Una ricerca o un comando della barra della home, com'è andato: entra nel filo di chi l'ha scritto, mai nei contatori.
    // `chat`: la conversazione in cui un comando sconosciuto è partito come messaggio.
    FILO_BARRA: 'filo_barra',                     // { testo, dove: 'filo' | 'comando', risultati, chat? } → { ok }
    // I lavori lunghi in corso (una risposta di Filo, un comando del terminale): la home li mostra a sinistra.
    LAVORI_IN_CORSO: 'lavori_in_corso',           // {} → { ok, lavori: [{ id, tipo, chat, testo, iniziato, siFerma? }] }
    LAVORO_FERMA: 'lavoro_ferma',                 // { id } → { ok }: solo quelli con `siFerma`
    LAVORI_CAMBIATI: 'lavori_cambiati',           // broadcast { lavori }
    // I cambi di stato come eventi del filo (#867). Solo dalle pagine di Filo: leggono e riscrivono le
    // impostazioni dell'utente. LEGGI { ids } → { eventi }; ANNULLA { id } → { ok, eventi }.
    CAMBI_LEGGI: 'cambi_leggi',
    CAMBI_ANNULLA: 'cambi_annulla',
    CAMBI_AGGIORNATI: 'cambi_aggiornati',           // main → pagine di Filo { ids }: un cambio è nato o è stato annullato

    // L'utente aggiunge al calendario del suo computer l'evento che Filo gli
    // ha proposto in chat: il main scrive un .ics e lo apre col programma di
    // calendario. → { ok, file, aperto, error }  { evento: { data, ora, titolo, dettagli } }
    //
    // ORIGINE: solo filo:// (scrive un file e chiede al sistema di aprirlo, e
    // la risposta contiene un percorso assoluto). Una pagina web che potesse
    // chiamarlo farebbe aprire un file al sistema operativo.
    CALENDAR_ADD: 'calendar_add',

    // Broadcast da background -> dashboard: lo stato live è cambiato
    // (nuovo timer, notifica, ecc.) e va re-renderizzato.
    FILO_LIVE_UPDATED: 'filo_live_updated',
    // Broadcast: il ricalcolo in background della home è pronto. La scheda aggiorna messaggio e
    // suggerimenti senza rifare la chiamata all'LLM. { message, suggestions, ts }
    FILO_DASHBOARD_UPDATED: 'filo_dashboard_updated',
    // L'intervista è finita e la PRIMA home personale è pronta: la chat lascia il posto alla
    // home, perché l'ultimo atto dell'accoglienza è il risultato, non un «fatto».
    FILO_ONBOARDING_DONE: 'filo_onboarding_done',
    // La conversazione è cambiata: le schede che hanno l'accoglienza a schermo ma non stanno
    // scrivendo si riallineano, così due schede aperte mostrano la stessa conversazione.
    FILO_ONBOARDING_UPDATED: 'filo_onboarding_updated',
    // Broadcast da background -> dashboard (#663): è cambiato se Filo ha o no
    // un modello da chiamare. La configurazione condivisa arriva dalla rete
    // DOPO che la prima home è già a schermo: senza questo avviso l'utente
    // resta davanti al cartello «non posso rispondere» finché non ricarica.
    // { ready: bool }
    FILO_READY_CHANGED: 'filo_ready_changed',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
