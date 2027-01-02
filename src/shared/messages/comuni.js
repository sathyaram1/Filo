// I messaggi che non sono di un'area sola: modelli e voce, impostazioni e dati, cronologia e pagine salvate, account,
// appunti, scorciatoie. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.comuni = {
    // Da content -> background
    AI_REQUEST: 'ai_request',                     // { action, payload }
    // Sintesi vocale via modello: senza provider/modello TTS torna { ok:false } e il chiamante
    // ripiega sulla voce del browser. { text, lang? } — la lingua sceglie la voce.
    TTS_SYNTH: 'tts_synth',                        // → { ok, audioBase64, mimeType } | { ok:false, error }
    TTS_VOICES: 'tts_voices',                      // → { ok, model, catalog, required, groups, chosen } (voci del modello di lettura in uso)
    // Stato lettura condiviso: il main tiene il conteggio globale e lo ribroadcast a tutte,
    // così anche una scheda che non sta leggendo mostra «Interrompi lettura».
    TTS_READING_STATE: 'tts_reading_state',        // content→main { reading: bool }
    // Richiesta di fermare la lettura attiva ovunque sia (anche in un'altra
    // scheda). Il main inoltra TTS_STOP a tutte le schede.
    TTS_STOP_READING: 'tts_stop_reading',          // content→main
    // Una scheda appena caricata chiede lo stato: la lettura può essere partita PRIMA che
    // esistesse, quindi avrebbe perso il broadcast.
    TTS_READING_STATUS: 'tts_reading_status',       // content→main → { active: bool }
    SAVE_PAGE: 'save_page',                       // { page }
    SAVE_LINK: 'save_link',                       // { url, title }
    GET_SETTINGS: 'get_settings',
    UPDATE_SETTINGS: 'update_settings',           // { settings }
    RESET_SETTINGS: 'reset_settings',             // → riporta TUTTE le impostazioni ai predefiniti
    REGISTRA_TASTI: 'registra_tasti',             // { attivo } → i tasti premuti arrivano alla pagina (Preferenze, #842)
    EXPORT_DATA: 'export_data',                   // → salva tutti i dati come .zip
    // Reimportazione del .zip di EXPORT_DATA, in due passi: prima si sceglie e
    // si LEGGE il file (anteprima con quante sezioni/immagini contiene), poi si
    // APPLICA dopo la conferma dell'utente. Come EXPORT_DATA sono riservati
    // all'origine filo://: una pagina web non deve poter aprire un file dialog
    // né riscrivere lo storage (comprese le chiavi API).
    IMPORT_DATA_PREVIEW: 'import_data_preview',   // → { ok, fileName, exportedAt, sections, images, immaginiPerse, filoPerso, vociPerse, pagineFuori, appuntiFuori, downloadFuori, tettoSpesa, token }
    IMPORT_DATA_APPLY: 'import_data_apply',       // { token, tettoDelBackup } → { ok, added, updated, images }
    // Segnale senza contenuto alle pagine filo:// a importazione finita: chi mostra una lista la rilegge (#1256).
    DATI_IMPORTATI: 'dati_importati',
    // Solo dalla pagina Sicurezza (#850): Filo si chiude e al riavvio svuota la cartella dei dati.
    CANCELLA_TUTTI_I_DATI: 'cancella_tutti_i_dati',             // { parola: 'conferma', ancheIdentita } → { ok } | { ok:false, error }
    CANCELLA_TUTTI_I_DATI_STATO: 'cancella_tutti_i_dati_stato', // → { ok, identita, inCorso }
    GET_HISTORY: 'get_history',
    GET_HISTORY_ENTRY: 'get_history_entry',       // { id } → { ok, voce: { id, conversazione, turni } }
    APPEND_HISTORY: 'append_history',             // { entry }
    REMOVE_HISTORY_ENTRY: 'remove_history_entry', // { id }
    CLEAR_HISTORY: 'clear_history',
    GET_SAVED_PAGES: 'get_saved_pages',
    REMOVE_SAVED_PAGE: 'remove_saved_page',       // { id }
    RESTORE_SAVED_PAGE: 'restore_saved_page',     // { id, url? } — rimette una tolta di recente (anche l'«Annulla»): la voce la tiene il main
    GET_PAGINE_TOLTE: 'get_pagine_tolte',         // {} → { ok, tolte } — le tolte di recente (#844.1)
    DIMENTICA_PAGINA_TOLTA: 'dimentica_pagina_tolta', // { id } — la toglie anche dalle tolte, per sempre
    // broadcast alle pagine di Filo: l'elenco o le tolte sono cambiati, da qualunque strada (#839.3)
    PAGINE_SALVATE_CAMBIATE: 'pagine_salvate_cambiate',
    CONSUME_SAVED_PAGE: 'consume_saved_page',     // { id }
    APRI_PAGINA_SALVATA: 'apri_pagina_salvata',   // { id, tieni } — dalla chat: apre con l'indirizzo in elenco e la toglie (#845)
    SET_SAVED_PAGE_THUMB: 'set_saved_page_thumb', // { id } — il main fotografa la scheda di chi chiede e ne fa la miniatura

    // Recap aggiornamento: le note delle versioni saltate dall'ultima vista.
    // Al primo avvio marca la versione come vista e non torna note: niente popup a sorpresa.
    GET_UPDATE_RECAP: 'get_update_recap',
    // L'utente ha chiuso il recap: salva app.getVersion() come ultima vista, con la fotografia delle sue novità.
    MARK_UPDATE_SEEN: 'mark_update_seen',
    // Pagina Novità (#1956): tutte le versioni uscite fino a quella installata. Solo da Filo.
    // { } → { ok, current, versioni:[{ version, date, features:[{ testo, segnalazione }], fixes }] }.
    NOVITA_ELENCO: 'novita_elenco',
    // TRASCINO_INTERNO_* (#2300): il contenuto di un trascinamento interno, dietro il gettone casuale che porta il tipo.
    //   Solo dalle pagine di Filo; ARRIVA lo dà una volta. PARTE { gettone, cosa, dati } → { ok };
    //   ARRIVA { gettone, cosa } → { ok, dati }
    TRASCINO_INTERNO_PARTE: 'trascino_interno_parte',
    TRASCINO_INTERNO_ARRIVA: 'trascino_interno_arriva',
    // Test provider: misura latenza al primo token e token al secondo
    // su un piccolo prompt fisso. Usato dalla pagina Opzioni.
    TEST_PROVIDER: 'test_provider',                 // { provider, apiKey, model? }
    // Voce o dettatura partirebbero col modello scelto? (#1141) { action, nickname } da chiunque (la scelta di
    // «Detta» vive nei siti); { action, provider, model } solo da filo://. → { verdict, hosts?, warning? }
    AUDIO_HOST_CHECK: 'audio_host_check',
    // Test di un modello del registry PREDEFINITO con le chiavi predefinite.
    // { nickname } → risolve nel registry predefinito (lista read-only Opzioni);
    // { provider, model } → testa la riga così com'è scritta, anche non ancora
    // salvata (editor admin, solo amministratori).
    TEST_DEFAULT_MODEL: 'test_default_model',
    // Catalogo modelli di un provider recuperato dal main con le chiavi
    // predefinite (solo admin). { provider } → { ok, items: [{ id, label }] }
    DEFAULT_MODELS_LIST: 'default_models_list',
    // Fornitori dello smistatore (solo admin): → { ok, items: [{ name, slug }] }
    DEFAULT_PROVIDERS_LIST: 'default_providers_list',

    // #1447 — un passo di quello che il correttore impara, o del dizionario personale (src/main/services/correttoreImpara.js).
    // Dai content script dei siti, che sono quelli che vedono scrivere, solo i passi che imparano; gli altri da filo://.
    CORRETTORE_IMPARA: 'correttore_impara',
    CORRETTORE_MEMORIE: 'correttore_memorie',       // spinta → { memorie: { sn_personal_dict?, sn_autocorrect?, rifiutate? } } (#1447)

    // Aiuto: invio percorso completato a fine sessione (passa per la pipeline
    // di sanitizzazione 2-LLM in pathsCollector.js prima di toccare Firestore).
    SAVE_PATH: 'save_path',                        // { path: { domain, initialUrl, sanitizedSteps, rawUserMessages, success } }

    // «Se l'utente rispondesse, da qui partirebbe qualcosa?». Lo chiede il riquadrino «Ha
    // funzionato?» prima di comparire: risponde la stessa porta della raccolta, o divergono.
    PATH_COLLECTABLE: 'path_collectable',          // { url }

    // Broadcast main→content per un toast di sistema (es. esito differito di un invio).
    // Lo mostra solo la scheda in primo piano. { text, duration? }
    SHOW_TOAST: 'show_toast',                      // { text, duration?, rimedio?, segnala? (testo già scritto per «Invia feedback»), avviso? (id in coda) }

    // === Account "Accedi con Google" (vedi src/main/auth/) ===
    // Login/logout/stato. Tutto vive nel main process: i token non sono mai
    // esposti alle pagine. La risposta porta solo il profilo pubblico.
    AUTH_SIGNIN: 'auth_signin',                    // solo da Filo → { ok, profile, isAdmin, remembered } | { ok: false, code, error: frase per l'utente }
    // Il pannello del red-team sopra un sito (#1132): passa solo a un clic vero dell'utente. A un sito { ok, signedIn, isAdmin }.
    AUTH_SIGNIN_CLIC: 'auth_signin_clic',
    // «Lascia stare» sull'attesa dell'accesso: solo da Filo, toglie il freno delle riaperture (#1351) → { ok }.
    AUTH_SIGNIN_LASCIA: 'auth_signin_lascia',
    // L'icona del profilo durante l'attesa: solo da Filo, riporta davanti la scheda di Google se c'è (#1281) → { ok, riportata }.
    AUTH_SIGNIN_TORNA: 'auth_signin_torna',
    AUTH_SIGNOUT: 'auth_signout',                  // → { ok }
    AUTH_STATUS: 'auth_status',                    // { senzaRete? } → { ok, signedIn, isAdmin, profile|null, uid (non con senzaRete), remembered, googleNelleSchede }; a un sito solo { ok, signedIn, isAdmin }
    AUTH_COLLEGA_GOOGLE: 'auth_collega_google',    // solo da Filo: apre l'accesso web a Google in una scheda (#1123) → { ok } | { ok: false, error }
    AUTH_CHANGED: 'auth_changed',                  // broadcast alle sole pagine di Filo → { signedIn, isAdmin, profile|null, remembered }

    // Clipboard history (per il menu "Incolla"). Chi legge e chi scrive da un sito: services/appuntiDaiSiti.js. L'elenco
    // lo dà solo GET; le scritture rispondono { ok } e basta.
    GET_CLIPBOARD_HISTORY: 'get_clipboard_history',   // { campo? } → { ok, items, nascoste?, forme? }: le nascoste solo alla pagina Sicurezza; `forme` di «Incolla come» per quel campo (#2557)
    PUSH_CLIPBOARD_ENTRY: 'push_clipboard_entry',     // { entry, via?: 'paste' | 'cronologia' }
    COPY_TEXT_TO_CLIPBOARD: 'copy_text_to_clipboard', // { text, html? } → { ok }: appunti di sistema e cronologia, dal «Copia» delle risposte (#846); cancello di PUSH
    SHARE_ADDRESS: 'share_address', // { url, nome? } → { ok, esito, avviso }: Condividi (services/condividi.js); cancello di PUSH
    COPY_IMAGE_TO_CLIPBOARD: 'copy_image_to_clipboard', // { dataUrl png, src?, alt?, dentro? } → { ok }: solo appunti di sistema, coi due indirizzi; la pagina può non avere il fuoco (#1343); cancello di PUSH
    UPDATE_CLIPBOARD_DESCRIPTION: 'update_clipboard_description', // { dataUrl, description }
    REMOVE_CLIPBOARD_ENTRY: 'remove_clipboard_entry', // { entry }
    PUT_BACK_CLIPBOARD_ENTRY: 'put_back_clipboard_entry', // { entry, posto }: quella appena tolta dal menu, dov'era (#2556)
    RIMETTI_APPUNTO: 'rimetti_appunto',               // { entry } → { ok }: una voce della cronologia torna negli appunti di sistema, con tutte le sue forme; solo pagine di Filo
    RESTORE_CLIPBOARD_ENTRY: 'restore_clipboard_entry', // { entry }: una nascosta torna in vista; solo dalle pagine di Filo
    CLEAR_CLIPBOARD_HISTORY: 'clear_clipboard_history', // { ancheNascoste? }
    // Broadcast alle sole pagine filo:// quando la cronologia appunti cambia
    // (copia nuova, voce tolta, svuotamento, descrizione di un'immagine
    // arrivata). Non porta le voci con sé: chi lo riceve rilegge la cronologia
    // con GET_CLIPBOARD_HISTORY. Così una scheda ferma sulla pagina della
    // sicurezza non mostra più una lista vecchia, e nessun elenco di ciò che
    // l'utente ha copiato viaggia verso schede che non l'hanno chiesto.
    CLIPBOARD_HISTORY_UPDATED: 'clipboard_history_updated',

    // Da background -> content (broadcast)
    SETTINGS_UPDATED: 'settings_updated',
    SHORTCUT_TRIGGERED: 'shortcut_triggered',     // { command }
    // Risposta della pagina a una scorciatoia consegnata con ricevuta: se non l'ha presa, la fa il main (#839). { ricevuta, presa }
    SHORTCUT_RECEIPT: 'shortcut_receipt',
    // Broadcast da background -> content: una lettura ad alta voce è attiva
    // (in QUALCHE scheda) oppure no. Ogni scheda usa questo flag per mostrare
    // "Interrompi lettura" nel menu anche se non è lei a leggere. { active: bool }
    TTS_GLOBAL_READING: 'tts_global_reading',
    // Broadcast da background -> content: ferma la tua lettura locale, se ne hai
    // una. Inviato a tutte le schede quando una di esse chiede lo stop globale.
    TTS_STOP: 'tts_stop',
    // Main -> la sola pagina della chat che l'ha chiesto (#1619): leggi questa frase con questa voce. { testo, voce, sistema }
    TTS_PROVA: 'tts_prova',
    // Da content -> background: l'ascolto si è chiuso senza che la persona lo chiedesse. Il main suona, se l'utente lo vuole. {}
    DETTATURA_CHIUSA: 'dettatura_chiusa',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
