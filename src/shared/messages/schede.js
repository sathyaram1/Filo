// I messaggi di schede e finestra: archivio, navigazione, barra e icone, schermo intero, riquadri sopra una scheda,
// permessi, pulizia. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.schede = {
    // §3.1/§3.3 — archivio tab chiuse (metadati). La scrittura la fa il main alla chiusura;
    // questi servono alla pagina archivio per leggere, rimuovere, svuotare.
    GET_ARCHIVED_TABS: 'get_archived_tabs',
    REMOVE_ARCHIVED_TAB: 'remove_archived_tab',   // { id }
    CLEAR_ARCHIVED_TABS: 'clear_archived_tabs',
    // Riapre una scheda archiviata come nuova tab, ripristinando lo scroll
    // registrato. { url, scrollPct? }
    REOPEN_ARCHIVED_TAB: 'reopen_archived_tab',
    // §3.2 — ricerca semantica nell'archivio (embedding Google). { query }
    SEARCH_ARCHIVED_TABS: 'search_archived_tabs',
    // §5 — le schede archiviate da proporre per la cancellazione: solo le
    // pertinenti, tutte. { query, richiesta } → { ok, results } | { ok: false, error }
    ARCHIVIO_DA_CANCELLARE: 'archivio_da_cancellare',
    // Main → la pagina che ha chiesto: { richiesta, fatte, totali } schede giudicate.
    ARCHIVIO_DA_CANCELLARE_AVANZAMENTO: 'archivio_da_cancellare_avanzamento',
    // §5 — cancellazione PERMANENTE di più tab archiviate (dopo conferma). { ids }
    DELETE_ARCHIVED_TABS: 'delete_archived_tabs',
    // #848 — l'icona di un sito per la home e la chat, senza servizi di terzi. { url } → { ok, dato } (data:image/… o '')
    ICONA_SITO: 'icona_sito',
    // Main → pagine di Filo dello stesso ambito: la prima icona che una scheda trova per il suo sito. { sito, dato }
    ICONA_SCHEDA: 'icona_scheda',
    OPEN_HOME: 'open_home',
    GO_HOME: 'go_home',                             // naviga la scheda corrente alla home (filo://newtab/)
    OPEN_OPTIONS: 'open_options',
    OPEN_SPELLCHECK_PAGE: 'open_spellcheck_page',
    CLOSE_TAB: 'close_tab',
    CLOSE_ALL_TABS: 'close_all_tabs',               // chiude tutte le tab → 1 newtab
    OPEN_URL: 'open_url',                           // { url }
    APRI_COMUNQUE: 'apri_comunque',                 // { url } — sito della lista dei siti bloccati: pagine filo://, o l'assistente per una sua apertura fermata (#590)
    APERTURA_FERMATA: 'apertura_fermata',           // main → assistente sulla pagina: { callId, host, reason, url } (#590)
    QUIT_APP: 'quit_app',
    // #1039 — «Riavvia e aggiorna»: chiude Filo e lancia l'installatore, quindi solo dalle superfici di Filo (soloFilo).
    AGGIORNAMENTO_INSTALLA: 'aggiornamento_installa', // { avvisa? | daChat? } → { ok } | { ok:false, frase }; daChat: l'esito di «aggiornati»
    AGGIORNAMENTO_PULSANTE: 'aggiornamento_pulsante', // { versione } → { ok, serve, etichetta?, pagina? }: sotto «Arriva con l'aggiornamento» (#3487)
    AGGIORNAMENTO_IN_BREVE: 'aggiornamento_in_breve', // {} → { ok, versione in uso, siInstallaDaSolo: qui Filo può }
    NAV_BACK: 'nav_back',
    NAV_FORWARD: 'nav_forward',
    NAV_RELOAD: 'nav_reload',
    // Barra laterale (#871): aperti anche ai content script dei siti, perché dicono solo il nome che hanno adesso le
    // azioni della pagina. La disposizione delle icone la scrive il main, uno solo.
    BARRA_ETICHETTE_CHIEDI: 'barra_etichette_chiedi', // spinta alla scheda davanti → { ids }: come si chiamano adesso le sue azioni nella barra
    BARRA_ETICHETTE: 'barra_etichette',             // dalla scheda davanti { voci: [{ id, etichetta, icona }] } → { ok }
    // La fila del tasto destro (#1434): il menu di una scheda legge e sposta le icone, solo per id e zona.
    ICON_LAYOUT_GET: 'icon_layout_get',             // → { ok, layout }
    ICON_LAYOUT_DROP: 'icon_layout_drop',           // { id, target, beforeId | scambiaCon, source: menu|bar } → { ok, layout }
    ICONA_USATA: 'icona_usata',                     // { contesto, id }: un'icona del tasto destro scelta, per l'ordine dall'uso (#2556) → { ok }
    USI_ICONE_AZZERA: 'usi_icone_azzera',           // dalle Preferenze { rimetti? } → { ok, prima }: i conti di prima, per rimetterli
    // Le combinazioni di tasti delle icone (#2556): la pagina dice dove stanno fuoco e puntatore, il main ascolta i tasti.
    COMBINAZIONI_STATO: 'combinazioni_stato',       // { inizio?, fuoco?: campo|altrove|libero|via, puntatore?: bool, presa?: n, manca?: true, campo? } → { ok, letti? }: gli appunti, alla ricevuta di Incolla
    COMBINAZIONE_ESEGUI: 'combinazione_esegui',     // spinta al frame col puntatore → { azione, n, x?, y? }: la ricevuta è `presa: n`
    ICON_LAYOUT_CHANGED: 'icon_layout_changed',     // spinta alle schede → { layout }
    BARRA_TRASCINA: 'barra_trascina',               // dal menu della scheda davanti { fase: inizio|sopra|posa|fine, id, menuSinistra, y } → { ok, larghezza }
    BARRA_FUORI: 'barra_fuori',                     // spinta alla scheda davanti → { fase: muovi|rilascia|annulla, id, x, y }
    FILA_FINESTRA: 'fila_finestra',                 // dalla scheda davanti → { ok, icone: { id: { icona, etichetta, tasto, spenta, accesa, inCorso } } }
    FILA_FINESTRA_ESEGUI: 'fila_finestra_esegui',   // dalla scheda davanti { id }: un'icona della finestra premuta nella fila → { ok }
    // Aperti ai siti (#1432): ci scrive il content script dell'Aiuto, e toccano solo la scheda che li manda.
    AIUTO_STATO: 'aiuto_stato',                     // { pannello: chiuso|ridotto|aperto, voce, spento: ''|aiuto|sito|pagina, daPerdere, detta } → { ok }
    RISPOSTA_IN_ATTESA: 'risposta_in_attesa',       // { fonte: aiuto|app, attesa } → { ok }: la striscia della barra si accende
    // main → la sola scheda davanti (#1623): le immagini lasciate sulla fila delle schede o sulla barra laterale.
    // { dove: casa|aiuto, immagini: [{ dataUrl, nome, percorso }], file: [percorso], grandi }: la home prende le sue,
    // l'Aiuto le altre; `grandi` sono quelle oltre il tetto che non entrano.
    CHAT_ALLEGA: 'chat_allega',
    // main → la vista sotto il puntatore (#2084): una scheda portata fuori dalla fila.
    // { fase: sopra|lascia|esci, x, y (px della pagina), scheda: { id, titolo, url, icona } } (src/shared/schedaTrascinata.js).
    SCHEDA_TRASCINATA: 'scheda_trascinata',
    // Frame di un sito → main, durante quel trascinamento: il punto cade in un suo riquadro incorporato.
    // { fase, x, y (px del contenuto del riquadro), indice, src }: il main gira SCHEDA_TRASCINATA a quel riquadro.
    SCHEDA_NEL_RIQUADRO: 'scheda_nel_riquadro',
    // Da una chat, sul gettone di una scheda (#2085): { op: anteprima|nascondi|apri, scheda, rect } → { ok }.
    GETTONE_SCHEDA: 'gettone_scheda',
    // Il pannello di destra delle app di Filo (#1433): solo dalle pagine di Filo (`soloFilo`), un sito non ha un pannello.
    PANNELLO_APP_LEGGI: 'pannello_app_leggi',       // { app } → { ok, stato: { elementi, config } }
    PANNELLO_APP_MODIFICA: 'pannello_app_modifica', // { app, op: posa|togli|scambia|rimetti|configura|migra|conosci, id, primaDi?, con?, config? } → { ok, stato }
    PANNELLO_APP_STATO: 'pannello_app_stato',       // { app, aperto, dentro } → { ok }: la scheda ha il pannello, e com'è
    PANNELLO_APP_CAMBIATO: 'pannello_app_cambiato', // spinta → { app, stato }: gli elementi o la loro configurazione
    PANNELLO_APP_COMANDO: 'pannello_app_comando',   // spinta alla scheda → { azione: apri|chiudi|commuta|bordo|foto|usa, motivo, acceso, richiesta, gettone, elemento }
    TOGGLE_FULLSCREEN: 'toggle_fullscreen',
    EXIT_FULLSCREEN: 'exit_fullscreen',             // idempotente (Esc)
    FULLSCREEN_CHANGED: 'fullscreen_changed',       // broadcast → { fullscreen: bool }
    WINDOW_AT_SCREEN_EDGE: 'window_at_screen_edge', // spinta alla shell della finestra → { alBordo, massimizzata }: alBordo anche a schermo intero
    // Lo stato a tutto schermo CHIESTO dalla pagina appena si monta: chi nasce a modalità già
    // accesa non sentirebbe mai l'annuncio. Aperto anche alle pagine web. → { ok, fullscreen }
    FULLSCREEN_STATE: 'fullscreen_state',
    // Un riquadro di Filo si è preso l'Esc: era suo, non della modalità, e il main annulla
    // l'uscita in attesa. Il silenzio significa «nessuno l'ha usato», e allora si esce.
    ESC_CONSUMATO: 'esc_consumato',
    // Il main consegna un Esc che il browser avrebbe mangiato: se lo schermo pieno è del SITO
    // il documento non lo vede, e ogni riquadro di Filo aperto sopra veniva scavalcato.
    ESC_INOLTRATO: 'esc_inoltrato',
    // Un riquadro ha aperto qualcosa di Filo sopra uno schermo pieno, ma l'uscita la può
    // chiedere solo il frame principale: lo dice al main, che gira la richiesta a chi può.
    ESC_CHIEDI_TASTO: 'esc_chiedi_tasto',
    OPEN_NEW_TAB: 'open_new_tab',
    OPEN_INCOGNITO: 'open_incognito',               // apre una nuova finestra incognito
    // L'agente «Aiuto» aziona i comandi rapidi della barra («close» è ESCLUSO di proposito): il
    // main inoltra alla shell, che clicca il bottone reale e riusa il comportamento esistente.
    SHELL_ACTION: 'shell_action',                   // { command }
    REPLACE_MISSPELLING: 'replace_misspelling',     // { suggestion }

    // «Vetro smerigliato» della tab attiva: il content script campiona il colore dominante in
    // cima al viewport, il main lo mette sullo snapshot e la shell tinge la tab attiva.
    TAB_DOMINANT_COLOR: 'tab_dominant_color',       // { color: 'rgb(r,g,b)' | null }

    // §1.2 — colore IDENTITÀ del sito (theme-color → manifest → favicon →
    // fallback), calcolato una volta dal content script e cachato per dominio dal
    // main; la shell lo mescola col fondo della barra nelle tab INATTIVE.
    TAB_IDENTITY_COLOR: 'tab_identity_color',        // { color: 'rgb(r,g,b)' | null }

    // La scheda è sotto gli occhi di qualcuno (attiva, finestra né nascosta né
    // ridotta a icona)? In una WebContentsView `document.hidden` resta falso
    // anche in secondo piano, quindi chi legge dalla rete a intervalli lo
    // chiede qui. Il main lo spinge anche da sé, a ogni cambio, come broadcast
    // TAB_IN_VISTA (solo alle pagine filo://).
    TAB_IN_VISTA_GET: 'tab_in_vista_get',            // {} → { ok, inVista }
    TAB_IN_VISTA: 'tab_in_vista',                    // broadcast { inVista }
    // Una pagina filo:// ha caselle scritte e non ancora spedite (SN_CASELLE): chiudere la sua scheda aspetta che spedisca.
    // Con `motivo: 'foto'` è la copia di una foto modificata che si sta ancora scrivendo.
    CASELLE_IN_SOSPESO: 'caselle_in_sospeso',        // { inSospeso, motivo? } → { ok }
    // La casella della home, che la sessione tiene con la sua scheda (#4308); solo filo://. { casella: { piena, intera?,
    // testo?, daFuori?, daModello?, pezzi? } } → { ok }; { leggi: true } → { ok, casella | null }
    CASA_CASELLA: 'casa_casella',
    // Incolla di Filo: gli appunti li legge il main, la pagina non riceve il permesso (#586); da fuori Filo solo lo
    // strato dei riquadri (#1056).
    APPUNTI_DI_FILO: 'appunti_di_filo',              // { campo, forma? } → { ok, testo, html, immagine (data URL) }: la forma di quel campo (#2557, SN_FORME)
    // Il menu del tasto destro nello strato sopra la scheda (#1054): il content script lo descrive, lo strato lo disegna.
    STRATO_MENU_APRI: 'strato_menu_apri',            // { id, menu: { items, keepOnScroll } } → { ok }
    STRATO_MENU_AGGIORNA: 'strato_menu_aggiorna',    // { id, cosa: riga|collegamento-apri|fuori|correzione|inline, … }
    STRATO_MENU_CHIUDI: 'strato_menu_chiudi',        // { id }
    STRATO_MENU_ESEGUI: 'strato_menu_esegui',        // main → content script { id, n, args, chiude } | { id, inline, cammino }
    STRATO_MENU_INCOLLA: 'strato_menu_incolla',      // main → content script { id, testo, immagine } | { id, voce }
    STRATO_MENU_CHIUSO: 'strato_menu_chiuso',        // main → content script { id }
    // I riquadri di Filo su un sito nello strato sopra la scheda (#1509.1). Aperto ai siti: chi apre è il content script
    // della scheda, e il riquadro nasce dove il sito non lo vede.
    RIQUADRO_APRI: 'riquadro_apri',                  // { tipo: feedback|modifica|redteam|risposta|aiuto, dati } → { ok, id }
    // Un tasto destro o una selezione dell'utente su un sito (#1509.2): lo strato nasce prima del riquadro. {} → { ok }
    RIQUADRI_PREPARA: 'riquadri_prepara',
    RIQUADRO_SOSTITUISCI: 'riquadro_sostituisci',    // main → content script { id, testo }: Sostituisci della Modifica
    // Spiegazione e Aiuto sono la chat della home accanto alla pagina (#2259). Aperto ai siti, con un gesto vero.
    CHAT_ACCANTO: 'chat_accanto',                    // { op: apri|alterna|chiudi, riferimento?: { titolo, testo }, spiega? } → { ok, aperta }
    CHAT_ACCANTO_PREPARA: 'chat_accanto_prepara',    // main → chat accanto { riferimento?, invia? }
    CHAT_ACCANTO_FUOCO: 'chat_accanto_fuoco',        // main → chat accanto: il cursore nella casella
    CHAT_ACCANTO_CHIUDI: 'chat_accanto_chiudi',      // chat accanto → main: la sua X
    // La chat accanto ridotta alla sola casella, aperta scrivendo fuori da un campo (#4303). main → chat { op: modo|scheda|
    // aperta|chiusa|scordata|casella|azione, … }; chat → main { op: stato|esc|inviata|metti|spegni|menu|etichetta|… }.
    CHAT_ACCANTO_BARRA: 'chat_accanto_barra',
    SCRIVI_OVUNQUE_SITO: 'scrivi_ovunque_sito',      // solo Filo: { voce: sito o filo://pagina, spenta } → { ok, cambiata }
    // L'Aiuto di un sito sta nello strato (#1509.3) e lavora sulla pagina sotto: lo strato chiede, il frame principale
    // della pagina fa e risponde; la pagina gli manda i gesti dell'utente sui passi indicati.
    AIUTO_ALLA_PAGINA: 'aiuto_alla_pagina',          // solo dallo strato: { op, args } → { ok, esito }
    AIUTO_DALLO_STRATO: 'aiuto_dallo_strato',        // main → frame principale della pagina { rid, op, args }
    AIUTO_ESITO: 'aiuto_esito',                      // solo dal frame principale della pagina: { rid, esito } → { ok }
    AIUTO_ALLO_STRATO: 'aiuto_allo_strato',          // solo dalla pagina: { comando: passo|chiudi|posa|azione|campo, … } → { ok }
    // Le risposte ai permessi dei siti che restano fra un avvio e l'altro: la pagina Sicurezza le elenca e le toglie.
    PERMESSI_SITI_GET: 'permessi_siti_get',          // {} → { ok, scelte: [{ origine, parte, si, sotto, dominio }] }
    PERMESSI_SITI_TOGLI: 'permessi_siti_togli',      // { origine, parte } → { ok }
    PERMESSI_SITI_CAMBIATI: 'permessi_siti_cambiati', // main → pagine di Filo: le risposte ricordate sono cambiate, da qualunque strada

    // §2.1 — segnali di attività della tab riportati dal content script, per la
    // decisione di auto-archiviazione. Throttled. { scrollPct?, mediaPct?, formDirty?, impronte?, daInviare? } L'ultima interazione
    // non passa da qui: la dice il gesto vero dei preload (src/preload/presenza.js).
    TAB_ACTIVITY: 'tab_activity',
    // Main → ogni frame: «rimanda adesso se hai testo da inviare» (la pulizia sta
    // per decidere, #824). { impronte: del documento di prima, testi? } → TAB_ACTIVITY con formDirty,
    // o con `testi` (prima di aggiornarsi da fermo, #4296) { daInviare: { daPerdere: c'è un testo non inviato,
    // gesti: [{ t, come, nome, volte, mandato?, nellIndirizzo }], testo e intorno: della pagina } }.
    FORM_RECHECK: 'form_recheck',
    // Main → frame dello stesso sito: una richiesta della scheda ha portato fuori questo testo
    // (senza spazi, in più forme). Le righe dell'utente che ci stanno dentro sono partite.
    // { testo, partita: quando è partita, respinto?, lettura?: la richiesta era una GET o una HEAD }
    FORM_SENT: 'form_sent',

    // §2.1 — pulizia/riordino su richiesta esplicita dell'utente (lo invoca
    // l'agente Filo dopo conferma). Esegue il triage su tutte le tab della finestra.
    RUN_TAB_TRIAGE: 'run_tab_triage',

    // Riordino cromatico ESPLICITO della striscia: riordina le tab per colore come alla
    // riapertura, ma senza archiviare né chiudere niente (a differenza di RUN_TAB_TRIAGE).
    REORDER_TABS: 'reorder_tabs',
    // «Riapri» dall'avviso della pulizia: { pulizia } → { ok, riaperte } | { ok:false, error:'scaduta' }.
    RIAPRI_PULIZIA_SCHEDE: 'riapri_pulizia_schede',

    // Porta in primo piano una scheda già aperta (per id): serve ai riferimenti in chat quando
    // Filo ha aperto qualcosa in secondo piano, invece di aprire una seconda scheda uguale.
    FOCUS_TAB: 'focus_tab',                        // { id }
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
