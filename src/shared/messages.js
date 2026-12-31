// Protocollo messaggi tra content script, background e pagine.
// Un tipo che un content script chiede dentro i siti va anche in DOMANDE_WEB (services/impostazioniPerOrigine.js).

(function (global) {
  'use strict';

  const MSG = {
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
    // Deck builder Commander: CRUD dei mazzi, storage
    // locale nel main (deckStore). Usati dalla pagina filo://decks.
    DECKS_LIST: 'decks_list',
    DECKS_GET: 'decks_get',             // { id }
    DECKS_CREATE: 'decks_create',       // { nome? }
    // { deck, base? } (mazzo intero già toccato dal modello). `base`: la versione da cui è partita la modifica; se il
    // salvato è andato avanti → { ok:false, error:'conflict', deck: <il salvato> }, e chi scrive la rifà su quello.
    DECKS_UPDATE: 'decks_update',
    DECKS_DELETE: 'decks_delete',       // { id }
    DECKS_DUPLICATE: 'decks_duplicate', // { id }
    // Imposta il commander di un mazzo: il main risolve la carta via
    // Scryfall e scrive commander + commanderMeta (nome, identity, art crop).
    DECKS_SET_COMMANDER: 'decks_set_commander', // { id, scryfallId }
    // Annulla o rifà una modifica del mazzo (#977, src/main/services/deckAnnulla.js), solo dalle pagine filo://.
    // { deckId, id?, verso:'annulla'|'rifai', clientId } (senza id: l'ultima) → { ok, id, annullata, decks, frase } | { ok:false, frase }
    DECKS_ANNULLA: 'decks_annulla',
    // Una carta in un altro mazzo, copiata o spostata: { id, a, cardId, sposta } → { ok, deck, merged }
    DECKS_PORTA: 'decks_porta',
    // Broadcast alle pagine filo:// dopo ogni scrittura di un mazzo: { id, versione }
    DECKS_CAMBIATO: 'decks_cambiato',
    // Chat unificata del Builder sul motore a strumenti (#976, src/main/services/chatDeiMazzi.js), solo dalle
    // pagine filo://. { deckId, text, history?, lastResults?, vista?, reasoningReqId? } → { ok, reply, cardIds, cards, query,
    // deck?, clearChat?, attivita } | { ok:false, stopped:true, attivita }. Con le azioni sul mazzo (#977) anche `modifica`
    // (ciò che «Annulla» disfa), `annullate`, `file`, `mazzi`, `eliminaMazzo`, `toccate` (le carte da evidenziare) e
    // `pagina` (cosa la pagina apre o chiude). `vista`: { carta, gruppiChiusi }, ciò che l'utente ha davanti.
    // `history` porta con ogni risposta la lista
    // che ha mostrato (cardIds, sort, title); `lastResults` sono gli id dell'ultima CardList; `clearChat`: l'utente
    // ha chiesto a parole di svuotare la chat, la pagina chiede conferma. Il lavoro arriva in diretta col reqId sui canali
    // della chat principale (filo:reasoning, filo:answer, filo:action), e `attivita` lo riassume giro per giro.
    DECKS_CHAT: 'decks_chat',
    // «Ferma» sulla chat dei mazzi (#792): { reqId } (il reasoningReqId del turno) → { ok, fermato }. Solo dalle
    // superfici di Filo e solo dalla scheda che ha avviato il turno.
    DECKS_CHAT_STOP: 'decks_chat_stop',
    // La chat salvata di un mazzo, solo dalle pagine filo://. EDIT applica UNA modifica alla chat salvata
    // (SN_DECK_CHAT.applyEdit: op 'append' | 'fill' | 'drop' | 'names') e rifiuta un mazzo che non esiste più, una
    // chat oltre il tetto (error 'too_many', max) o un turno che non c'è più (error 'gone').
    DECKS_CHAT_GET: 'decks_chat_get',     // { deckId } → { ok, messages }
    DECKS_CHAT_EDIT: 'decks_chat_edit',   // { deckId, op, messages?|turn+message?|turn+userText?|turn+nameIds?, clientId } → { ok } | { ok:false, error, max? }
    DECKS_CHAT_CLEAR: 'decks_chat_clear', // { deckId, clientId } → { ok }
    // Broadcast alle pagine filo:// dopo EDIT/CLEAR: le altre schede sullo stesso mazzo si rileggono la chat.
    DECKS_CHAT_CHANGED: 'decks_chat_changed', // { deckId, clientId }
    // Chat pura (#1381), solo dalle pagine filo://. Le risposte arrivano a pezzi su `filo:answer` / `filo:reasoning`
    // con reqId «id|turno|modello»; finite, le salva il main e lo annuncia con CHAT_PURA_CAMBIATA { id }.
    CHAT_PURA_ELENCO: 'chat_pura_elenco',       // {} → { ok, conversazioni: [riepilogo] }
    CHAT_PURA_LEGGI: 'chat_pura_leggi',         // { id } → { ok, conversazione }
    CHAT_PURA_RIFERIMENTO: 'chat_pura_riferimento', // { id } → { ok, riferimento: { titolo, testo } } (SN_RIFERIMENTI_CHAT)
    CHAT_PURA_NUOVA: 'chat_pura_nuova',         // { modelli? } → { ok, conversazione } | { ok:false, errore:'modello_escluso', motivo }
    CHAT_PURA_MODIFICA: 'chat_pura_modifica',   // { id, op, ... } (SN_CHAT_PURA.applica) → { ok, conversazione } | { ok:false, errore, max?, motivo? }
    CHAT_PURA_ELIMINA: 'chat_pura_elimina',     // { id } di una già eliminata, per sempre → { ok }
    CHAT_PURA_CHIEDI: 'chat_pura_chiedi',       // { id, domanda } → { ok, turno, conversazione } | { ok:false, errore, max? }
    CHAT_PURA_RIPROVA: 'chat_pura_riprova',     // { id, turno, modello } → { ok, tentativo, conversazione }
    CHAT_PURA_ANNULLA_RIFAI: 'chat_pura_annulla_rifai', // { id, turno, modello, tentativo } → { ok, conversazione }
    CHAT_PURA_FERMA: 'chat_pura_ferma',         // { id, turno?, modello? } → { ok, fermate }
    CHAT_PURA_MODELLI: 'chat_pura_modelli',     // {} → { ok, registro, catalogo, partenza }
    CHAT_PURA_GIUDICA: 'chat_pura_giudica',     // { modello } scritto a mano → { ok, voce } | { ok:false, motivo }
    CHAT_PURA_CAMBIATA: 'chat_pura_cambiata',   // broadcast { id }
    // Scacchissimi (#1378), solo dalla pagina filo://scacchissimi: la mossa del modello sfidato e la chat d'aiuto.
    SCACCHISSIMI_CHIEDI: 'scacchissimi_chiedi', // { tipo, modello?, sistema, utente } → { ok, testo, ms } | { ok:false, codice, errore }
    SCACCHISSIMI_STATO: 'scacchissimi_stato',   // {} → { ok, motivo: ''|'chiave'|'modelli', modelli: [{ ref, nome, modello, fornitore }], partenza }
    // La partita da riprendere per la carta della home (#1378.1): la manda il gioco, la legge la home, la annuncia il main.
    SCACCHISSIMI_PARTITA: 'scacchissimi_partita',                  // { partita: { avversario, turni } | null } → { ok }
    SCACCHISSIMI_PARTITA_GET: 'scacchissimi_partita_get',          // {} → { ok, partita: { avversario, turni, aggiornata } | null }
    SCACCHISSIMI_PARTITA_CAMBIATA: 'scacchissimi_partita_cambiata', // broadcast { partita }
    // Parere LLM carta-vs-mazzo. { deckId, cardIds, compute?, refresh? } →
    // { ok, opinions: { cardId → { text, versione, stale } } }.
    // compute=false: solo cache (mai LLM). refresh=true: ricalcola anche i freschi.
    DECKS_OPINION: 'decks_opinion',
    // Import/Export: parser rigido testo↔carte, MAI l'LLM (quello vive nella chat).
    // PREVIEW risolve ogni nome via Scryfall PRIMA di applicare: mai un import a scatola chiusa.
    DECKS_IMPORT_PREVIEW: 'decks_import_preview', // { id, text } → { ok, entries:[{name,qty,card}], commander:{name,card}|null, dirtyLines }
    DECKS_IMPORT_APPLY: 'decks_import_apply',     // { id, entries:[{scryfallId,qty}], commanderId? } → { ok, deck, addedCount, updatedCount }
    DECKS_EXPORT: 'decks_export',                 // { id, file? } → { ok, text, avvisi, file? } (stesso formato testuale dell'import; `file`: scritto nei Download)
    // Client Scryfall, tutto nel main (rate limit + cache condivisi).
    SCRYFALL_SEARCH: 'scryfall_search',   // { query, deckId? } → identity auto dal commander
    SCRYFALL_NAMED: 'scryfall_named',     // { name } (risoluzione fuzzy)
    SCRYFALL_CARDS: 'scryfall_cards',     // { ids, freshPrices?, cacheOnly?, query? } → mappa id → carta (`query`: la ricerca da cui vengono)
    SCRYFALL_SYMBOLS: 'scryfall_symbols', // {} → mappa '{U}' → svg_uri
    SCRYFALL_PRINTS: 'scryfall_prints',   // { name } → { ok, prints } (n. stampe, cache permanente)
    GET_COSTS: 'get_costs',
    // Le stime di costo dei modelli (#819): {} → { ok, contesto } (listino, token medi, predefiniti).
    STIMA_COSTO_MODELLI: 'stima_costo_modelli',
    // Gli host misurati (#1371): {} → { ok, modelli: { [modello]: { tipici, ordine, contati } } }.
    HOST_VELOCITA: 'host_velocita',
    // La stima di una funzione col modello che usa adesso: { action } → { ok, stima } (quella di SN_STIMA_COSTO.stima).
    STIMA_COSTO_FUNZIONE: 'stima_costo_funzione',
    // Il modello che usa adesso ogni funzione nominata in un documento di trasparenza: { doc } → { ok, inUso: { azione: id } }.
    TRASPARENZA_MODELLI: 'trasparenza_modelli',
    // Broadcast main→pagine filo:// quando cambia con cosa Filo paga le risposte, o quanto resta: chi lo mostra rilegge.
    //   { ownKeyUsed?, walletNotice?: { kind, text } }
    USO_CAMBIATO: 'uso_cambiato',
    // La riga «ho risposto con la chiave di Filo» è a schermo (#662): l'avviso che la
    // ripeterebbe non parte. Da ogni superficie, siti compresi. { } → { ok }.
    KEY_FALLBACK_SHOWN: 'key_fallback_shown',
    // Recap aggiornamento: le note delle versioni saltate dall'ultima vista.
    // Al primo avvio marca la versione come vista e non torna note: niente popup a sorpresa.
    GET_UPDATE_RECAP: 'get_update_recap',
    // L'utente ha chiuso il recap: salva app.getVersion() come ultima vista, con la fotografia delle sue novità.
    MARK_UPDATE_SEEN: 'mark_update_seen',
    // Pagina Novità (#1956): tutte le versioni uscite fino a quella installata. Solo da Filo.
    // { } → { ok, current, versioni:[{ version, date, features:[{ testo, segnalazione }], fixes }] }.
    NOVITA_ELENCO: 'novita_elenco',
    // Feedback dell'utente chiusi da quando non guardava (C5): il main cerca su Firestore quelli inviati da qui e
    // torna, una volta sola per ognuno, l'elenco da ringraziare nel riquadro della home.
    // { } → { ok, rewards:[{ id, num, name, explanation, status:'done'|'closed' }] }
    GET_FEEDBACK_REWARDS: 'get_feedback_rewards',
    // Bacheca — voto funziona/non-funziona. Vota chi ha il posto, con l'identità dell'installazione (l'owner con la
    // sua, #1076); il token non arriva al renderer. { id, vote } → { ok, uid, votes } | { ok:false, code?, error }
    // (`code:'portafoglio'`: manca il posto).
    BOARD_CAST_VOTE: 'board_cast_vote',
    // Ritiro del voto, con la stessa identità. { id } → { ok, votes }
    BOARD_CLEAR_VOTE: 'board_clear_vote',
    // «Ancora rotto?»: lo fa il server (callable `bachecaRiapri`, #1076), che crea il feedback collegato (`parentId`)
    // e segna `reopenRequests.<uid>` sulla scheda insieme. L'owner riapre con la sua credenziale, firmando come lui
    // (#953). { id, text } → { ok, feedbackId } | { ok:false, code?, error }.
    BOARD_REOPEN: 'board_reopen',
    // BOARD_IDENTITA: con quale identità questa installazione vota e riapre, e
    // se può farlo (#1076). La bacheca ci riconosce il proprio voto. Solo da Filo.
    // { } → { ok, uid|null, portafoglio?, motivo? } (senza accesso Google niente `portafoglio`).
    BOARD_IDENTITA: 'board_identita',
    // #986 — la copia locale delle segnalazioni mandate da questo computer. Testi scritti dall'utente: solo dalle
    // superfici di Filo (soloFilo), mai da un sito. {} → { ok, voci } (in incognito { ok, voci: [], incognito: true })
    SEGNALAZIONI_MIE_LIST: 'segnalazioni_mie_list',
    // { id } → { ok, voci }: la voce esce dall'elenco e dal disco; la segnalazione mandata resta dov'è.
    SEGNALAZIONI_MIE_TOGLI: 'segnalazioni_mie_togli',
    // Il ritiro di una non ancora risolta (#1400), dalla coda o dal server; solo da Filo.
    // { id } → { ok } | { ok:false, error, riprova? }. L'elenco cambiato arriva col segnale qui sotto.
    SEGNALAZIONI_MIE_RITIRA: 'segnalazioni_mie_ritira',
    // Segnale BROADCAST main→pagine filo:// (mai incognito): l'elenco è cambiato. Senza dati: si rilegge con LIST.
    SEGNALAZIONI_MIE_CAMBIATE: 'segnalazioni_mie_cambiate',
    // === Il posto sul server e la chiave personale (#598, #3148) ============
    // ORIGINE: tutti i WALLET_* sono riservati alle pagine filo:// e alla
    // shell (leggono stato e codici, riscattano, fanno emettere una chiave):
    // da una pagina web rispondono { ok:false, error:'forbidden' }.
    // WALLET_STATE: stato del posto dell'INSTALLAZIONE (identità anonima
    //   Firebase, non l'account Google): pseudonimo, se c'è la chiave
    //   personale, se l'utente usa una chiave sua.
    //   { } → { ok, identity:{ok,error?}, hasPersonalKey, pseudonym, usingOwnKey,
    //   server:{ hasWallet, … }|null, posto, limite, error? }
    WALLET_STATE: 'wallet_state',
    // LIMITE_SETTIMANALE_STATO (#3148): la settimana della chiave personale, letta da OpenRouter (GET /api/v1/key) con
    //   una cache di mezzo minuto; `forza` la rilegge adesso. Solo pagine filo:// e shell.
    //   { forza? } → { ok, percentuale|null, testoPercentuale, azzeraIl, giorno, stato:'normale'|'leggera'|'limite'|
    //   'attesa'|'sconosciuto', sogliaLeggera, limite, chiavePropria, leggera:{ accesa, perche:'soglia'|'freno'|null,
    //   fino }, lettoIl, errore, personale, rifiutata, posto:{ stato:'ok'|'attesa'|'prepara'|'fermo', posizione?, motivo?,
    //   riapreIl?, ritorno? } }
    LIMITE_SETTIMANALE_STATO: 'limite_settimanale_stato',
    // Broadcast main→pagine filo:// quando stato, percentuale o modalità leggera cambiano: { stato: <come sopra, senza posto> }.
    LIMITE_SETTIMANALE_CAMBIATO: 'limite_settimanale_cambiato',
    // WALLET_REDEEM: riscatta un codice d'invito. Il server crea la chiave
    //   personale e la consegna UNA volta: il main la salva cifrata.
    //   { code } → { ok, status, message, state? }
    WALLET_REDEEM: 'wallet_redeem',
    // Il posto c'è sul server ma la chiave personale non è su questo computer: il server
    // ne emette un'altra, la vecchia si spegne. { } → { ok, status, message }
    WALLET_REISSUE: 'wallet_reissue',
    // WALLET_RESET_IDENTITY: l'identità dell'installazione è annullata sul
    //   server o illeggibile qui (il portafoglio legato a essa non si
    //   raggiunge): l'utente sceglie di ricominciare con un'identità nuova e
    //   un nuovo invito. I file di prima restano accanto.
    //   { confermato: true } → { ok, state } | { ok:false, status:'needs_confirm'|'identity_ok'|'not_reachable' }
    WALLET_RESET_IDENTITY: 'wallet_reset_identity',
    // WALLET_OWN_KEY_INFO (#629): spesa e residuo che OpenRouter dichiara per
    //   la chiave OpenRouter scritta dall'utente (la pagina dell'uso li mostra;
    //   la chiave resta nel main). { } → { ok, limit|null, usage,
    //   limit_remaining|null, line } oppure { ok:false, status, message }
    WALLET_OWN_KEY_INFO: 'wallet_own_key_info',
    // WALLET_NOTICE_SEEN (#651): l'avviso di benvenuto («L'invito ha
    //   funzionato») è stato mostrato da una superficie. Lo dicono la home e
    //   la pagina dell'uso, ognuna per sé: chi l'ha già visto in una non se
    //   lo ritrova addosso a ogni apertura dell'altra. { where: 'home'|'credits' } → { ok }
    WALLET_NOTICE_SEEN: 'wallet_notice_seen',
    // WALLET_NOTICE_PENDING (#651): l'avviso di benvenuto che questa
    //   superficie non ha ancora mostrato. L'avviso si SPINGE appena il
    //   riscatto è andato, ma al primo avvio quella spinta parte mentre la
    //   home si sta ancora aprendo e non la sente nessuno: chi apre chiede
    //   anche se c'era qualcosa da dire. Si legge da quello che è scritto in
    //   locale, senza toccare il server. Con `claim` chi chiede lo prende, e
    //   alla domanda dopo non c'è più (#664: una home sola lo racconta).
    //   { where: 'home'|'credits', claim? } → { ok, notice: { kind, text } | null }
    WALLET_NOTICE_PENDING: 'wallet_notice_pending',
    // WALLET_INVITE_OPEN (#664): un collegamento d'invito portato dentro Filo
    //   da un gesto vero dell'utente in una pagina (clic, tasto destro). Si
    //   riscatta e si apre la pagina dell'uso, come dal collegamento arrivato da fuori.
    //   Il preload delle pagine lo manda col valore letterale.
    //   { link } → { ok }
    WALLET_INVITE_OPEN: 'wallet_invite_open',
    // Riservati all'owner (auth.isAdmin()), col token dell'account Google.
    // WALLET_OWNER_OVERVIEW: { } → { ok, overview } (#3148): { config, limiteProposto, budgetSettimanaUsd,
    //   posti:{attivi,totali,massimi,inAttesa}, giro:{at,errori}, credito, freno, guardrail, users, ownerInvites }.
    //   Una riga di users: { pseudonym, createdAt, entrata, tipo:'computer'|'telefono', limiteUsd, limitePersonaleUsd, usoSettimanaUsd,
    //   ultimoUsoAt, attivo, chiaveDaRitirare, disabled } (userView nel server).
    WALLET_OWNER_OVERVIEW: 'wallet_owner_overview',
    // WALLET_OWNER_LIMITE_PERSONALE (#3148): { pseudonym, usd: numero | null (torna al limite di tutti) }
    //   → { ok, result: { ok, limiteUsd, applicato } | { ok:false, reason } }
    WALLET_OWNER_LIMITE_PERSONALE: 'wallet_owner_limite_personale',
    // WALLET_OWNER_APPLICA_MANOPOLE (#3148): porta le manopole scritte alle chiavi adesso.
    //   { } → { ok, applicate: { ok, at, somma, errori } | { ok:false } }
    WALLET_OWNER_APPLICA_MANOPOLE: 'wallet_owner_applica_manopole',
    // ACCOUNT_ANONIMI (#2067, solo owner): il censimento degli account anonimi e la loro pulizia, dal server.
    //   { op: 'stato' } | { op: 'cancella', attesi } | { op: 'ferma' } → { ok, censimento, pulizia } | { ok:false, error }
    ACCOUNT_ANONIMI: 'account_anonimi',
    // CONTATORI_INSTALLAZIONI (#969): quante copie di Filo hanno spedito i contatori giornalieri di ieri e del mese in
    //   corso, cioè gli pseudonimi distinti. Solo pagine di Filo e solo owner, col token dell'account Google.
    //   { } → { ok, installazioni: { ieri: { giorno, n, completo }, mese: { mese, n, completo } } }; sotto le cinque
    //   copie `n` è null e `sotto` è vero.
    CONTATORI_INSTALLAZIONI: 'contatori_installazioni',
    // CONTATORI_SOMME (#1462): le somme della scheda Contatori di Gestione per un intervallo di giorni, una versione e un
    //   sistema ('' per tutti). Solo pagine di Filo e solo owner; alla pagina escono solo somme, e una cella con meno di
    //   cinque copie esce come { sotto: true }. `forza`: rilegge invece di usare la lettura di pochi minuti fa.
    //   { dal, al, app, os, forza } → { ok, somme } (forma: src/main/services/contatoriSomme.js)
    CONTATORI_SOMME: 'contatori_somme',
    // CONTATORI_TEMPI (#3181): i tempi di risposta per elemento della stessa scheda, con la classe del PC ('ram:g8',
    //   'core:c4' o '') e una versione di confronto. Stesse porte e stessa soglia di CONTATORI_SOMME.
    //   { dal, al, app, os, classe, confronto, forza } → { ok, tempi } (forma: src/main/services/contatoriTempiSomme.js)
    CONTATORI_TEMPI: 'contatori_tempi',
    // STATISTICHE_GIORNI_GET (#3115): le fotografie del giorno del server fra due giorni, per le Statistiche feedback.
    //   Solo pagine di Filo e solo owner. { dal, al } → { ok, giorni: [fotografia], letti } (forma: shared/feedbackAndamento.js)
    STATISTICHE_GIORNI_GET: 'statistiche_giorni_get',
    // CONTATORI_USO (#969): la persona ha visto la risposta di una chiamata partita prima che la chiedesse (una
    //   spiegazione preparata alla selezione, la correzione di una parola già pronta): l'uso lo conta chi la mostra.
    //   `anticipata`: la risposta era stata preparata in anticipo, e questa è la sua apertura (#1461).
    //   { action, attesaMs, anticipata } → { ok }
    CONTATORI_USO: 'contatori_uso',
    // CONTATORI_EVENTO (#1461): un gesto contato dove la persona lo fa (un'azione misurata, un'icona, una ricerca in un
    //   pannello, una proposta del correttore, un annullo in pagina, una risposta chiesta, un avviso d'errore, una
    //   scelta dell'intervista). Solo nomi da elenchi chiusi e numeri; il main rifiuta il resto.
    //   { misura, ... } → { ok }
    CONTATORI_EVENTO: 'contatori_evento',
    // TRASCINO_INTERNO_* (#2300): il contenuto di un trascinamento interno, dietro il gettone casuale che porta il tipo.
    //   Solo dalle pagine di Filo; ARRIVA lo dà una volta. PARTE { gettone, cosa, dati } → { ok };
    //   ARRIVA { gettone, cosa } → { ok, dati }
    TRASCINO_INTERNO_PARTE: 'trascino_interno_parte',
    TRASCINO_INTERNO_ARRIVA: 'trascino_interno_arriva',
    // WALLET_OWNER_INVITES: genera codici d'invito dell'owner. { count } → { ok, codes }
    WALLET_OWNER_INVITES: 'wallet_owner_invites',
    // WALLET_OWNER_KNOBS_SET (#3148 § 8): scrive le manopole in config/credits (nomi e limiti in
    //   src/shared/manopoleLimite.js; un valore fuori regola si rifiuta col motivo PRIMA di scrivere), poi le applica.
    //   { patch } → { ok, knobs, applicate: { ok, at, somma, errori } | { ok:false } } | { ok:false, error }
    WALLET_OWNER_KNOBS_SET: 'wallet_owner_knobs_set',
    // WALLET_OWNER_USER_DETAIL: la riga di UNA persona, come in WALLET_OWNER_OVERVIEW.
    //   { pseudonym } → { ok, detail } (detail.found false se lo pseudonimo non ha più un posto).
    WALLET_OWNER_USER_DETAIL: 'wallet_owner_user_detail',
    // Le due foto (pagina e barra) vanno solo alla pagina in vista, che inquadra sé stessa: services/fotoDellaPagina.js.
    // { leggera? } → { ok, dataUrl? } (leggera: JPEG ai pixel che si vedono); { perModello } → JPEG leggero coperto, o
    // { code: 'coperture', motivo }; { copiaPerModello } → { dataUrl, perModello: PNG coperta o null }; { perSegnalazione }
    // (feedback, #2116.3) → PNG coi soli password e carta coperti, anche dentro i riquadri di altri siti, o lo stesso `code`.
    CAPTURE_VISIBLE_TAB: 'capture_visible_tab',
    // Main→un solo riquadro: cosa copriresti qui dentro? Risponde extractContext.js, che ricorda le password rese visibili.
    RIQUADRO_SEGRETI: 'riquadro_segreti',           // { id }
    RIQUADRO_SEGRETI_QUI: 'riquadro_segreti_qui',   // { id, campi, ripetuti } (rettangoli nel riquadro, mai un valore) → { ok }
    // Il contagocce su tutto lo schermo, o sulla pagina che chiede quando lo schermo non si fotografa (src/main/contagocce.js).
    // → { ok, hex ('' = rinuncia), nota? } | { ok: false, code }.
    CONTAGOCCE: 'contagocce',
    // "Salva immagine come…" dal menu contestuale. Instradato dal main
    // (session download + will-download) perché l'attributo `download` di un
    // <a> lato pagina è onorato da Chromium SOLO per URL same-origin/blob:/
    // data:: per un'immagine su un altro dominio (la stragrande maggioranza)
    // veniva ignorato e la scheda NAVIGAVA sull'immagine senza scaricare nulla
    // (#274). { url } → { ok, path?, filename? } | { ok:false, cancelled?, error? }
    // (la risposta arriva a download concluso/annullato).
    DOWNLOAD_IMAGE: 'download_image',
    // #711 — che cosa DICHIARA un'immagine sulla propria origine (credenziali
    // C2PA firmate, etichetta IPTC/XMP, parametri di generazione nei PNG).
    // Letto in locale, niente modelli; la sola rete è l'elenco ufficiale dei
    // firmatari, che il main rinfresca per conto suo. Aperto anche ai content
    // script: la risposta parla SOLO dei byte che la pagina ha appena mandato.
    // { dataUrl } → { ok, frase, forte, origine, prova, dichiarante, firmatario, avvisi }
    IMAGE_PROVENANCE: 'image_provenance',
    // #946 — i byte originali di un'immagine di un'altra origine (le foto stanno quasi
    // sempre su un CDN), che lo script di pagina non può leggere. Scaricati nel main
    // come «Salva immagine come…», con Referer e cookie della scheda. Restituisce solo immagini.
    // { url } → { ok, dataUrl } | { ok:false, error, tooBig?, notImage? }
    IMAGE_BYTES: 'image_bytes',
    // #1623.1 — un'immagine presa da una pagina e lasciata in una chat di Filo, per conto della scheda da cui è partita.
    // { url } → { ok, dataUrl } | { ok:false, motivo }
    IMMAGINE_TRASCINATA: 'immagine_trascinata',
    // #1307 — se Filo non contatterebbe il sito di un link (sospetto, o in lista), senza contattarlo.
    // { url } → { bloccato?: 'blacklist'|'lists', host?, sospetto? } | {}
    LINK_FERMATO: 'link_fermato',
    // #1816 — l'avviso del tasto destro su un link: lo calcola il main, che ha i marchi e i siti più visitati.
    // { url } → { codici: string[], grave: boolean, avviso: string }
    LINK_ESAME: 'link_esame',
    // #946 — «Copia immagine» appena scritta negli appunti: gli appunti la ricodificano
    // e ne perdono le etichette, quindi il main ricorda l'esito letto sull'originale
    // per i pixel della copia, e la chat lo ritrova quando la si incolla.
    // { originale, copia } (data URL) → { ok, ricordata }
    IMAGE_COPIED: 'image_copied',
    // "Salva video/audio come…" dal menu contestuale su <video>/<audio>.
    // Stesso identico cammino di DOWNLOAD_IMAGE (il download avviene nel main
    // con Referer + cookie della scheda): cambia solo il tipo di file, che
    // decide il nome di ripiego e l'header Accept.
    // { url, kind:'video'|'audio' } → { ok, path?, filename? } | { ok:false, cancelled?, error? }
    DOWNLOAD_MEDIA: 'download_media',
    // #1660 — la sorgente di «Trascrivi», tenuta dal main per il riquadro: { base64?, url?, politiche? } → { ok, id }
    TRASCRIVI_MEDIA_PREPARA: 'trascrivi_media_prepara',
    // #1488 — «Salva video come…» su un video in streaming: lo scarica yt-dlp dall'indirizzo del riquadro che chiede, o
    // da `indirizzo` (quello del video cliccato) se è dello stesso sito.
    // { kind:'video'|'audio', titolo, indirizzo? } → { ok, path, filename } | { ok:false, cancelled? , motivo?, frase?, spento? }
    SAVE_STREAMING_VIDEO: 'save_streaming_video',
    // "Salva file" dal menu contestuale su un link a un file (#410.2). NON
    // scarica byte a mano come DOWNLOAD_IMAGE/MEDIA: fa partire il download
    // NATIVO della scheda (webContents.downloadURL), così passa per
    // l'intercettazione will-download di #410.1 e ottiene ESATTAMENTE lo stesso
    // trattamento del clic sul link — avanzamento in barra, salvataggio in
    // cartella Download, avviso finale, voce in cronologia (parità dei cammini).
    // { url, diFilo, parole } → { ok } | { ok:false, error, frase }. `diFilo`: il collegamento l'ha scritto un modello
    // di Filo, e lo scaricamento passa dalla porta delle uscite (#810).
    DOWNLOAD_LINK: 'download_link',
    // Download nativi della navigazione, RISERVATI alle superfici interne: la cronologia espone
    // i percorsi assoluti e i comandi aprono file, quindi da http(s) l'handler dice 'forbidden'.
    DOWNLOADS_LIST: 'downloads_list',
    // Svuota la cronologia dei download CONCLUSI (gli attivi restano). → { ok, items }
    DOWNLOADS_CLEAR: 'downloads_clear',
    // Rimuove UNA voce dalla cronologia. { id } → { ok, items }
    DOWNLOAD_REMOVE: 'download_remove',
    DOWNLOAD_RIMETTI: 'download_rimetti',
    // Apre il file scaricato col programma di sistema. Su un PROGRAMMA (#588)
    // risponde { ok:false, needsConfirm:true, text } finché non arriva
    // { id, confirmed:true }: aprirlo lo esegue, e chi lo fa deve saperlo.
    // { id, confirmed? } → { ok } | { ok:false, error }
    DOWNLOAD_OPEN_FILE: 'download_open_file',
    // #588 — risposta alla conferma di uno scaricamento in attesa (un programma
    // fermo fuori dalla cartella Download). { id, allow } → { ok, items }
    DOWNLOAD_CONFIRM: 'download_confirm',
    // Mostra il file nella cartella (evidenziato). { id } → { ok } | { ok:false, error }
    DOWNLOAD_OPEN_FOLDER: 'download_open_folder',
    // Comandi sul download in corso. { id } → { ok }
    DOWNLOAD_CANCEL: 'download_cancel',
    DOWNLOAD_PAUSE: 'download_pause',
    DOWNLOAD_RESUME: 'download_resume',
    // #1287 — rifà uno scaricamento fallito nella stessa voce. { id } → { ok, items } | { ok:false, error, items }
    DOWNLOAD_RIPROVA: 'download_riprova',
    // «Ri-scarica»: una copia nuova dallo stesso indirizzo, nella sessione del file. { id } → { ok, items } | { ok:false, error, items }
    DOWNLOAD_RISCARICA: 'download_riscarica',
    // #588.8 — fa partire il trascinamento di sistema del file scaricato dalla superficie che lo chiede. { id } → { ok }
    DOWNLOAD_TRASCINA: 'download_trascina',
    // #1287 — la risposta della finestra in incognito che si chiude con scaricamenti in corso: solo dalla sua barra.
    // { scelta: 'finire' | 'annulla' } → { ok }
    DOWNLOAD_CHIUSURA: 'download_chiusura',
    // #950 — rimette il nome con cui lo scaricamento era arrivato. { id } → { ok, nome } | { ok:false, frase }
    DOWNLOAD_RIMETTI_NOME: 'download_rimetti_nome',
    // #950 — nome sensato a un file dell'utente. Toccano il disco e rispondono con percorsi assoluti: solo dalle
    // superfici di Filo (soloFilo), mai da un sito. Il percorso arriva intero, o come { downloadId }.
    // {} → { disponibile } (c'è un modello: la voce del menu compare solo allora)
    FILE_NOME_STATO: 'file_nome_stato',
    // { percorso | downloadId } → { ok, percorso, nome, base, ext, proposta } | { ok:false, errore, frase, nome, base, ext }
    FILE_NOME_PROPONI: 'file_nome_proponi',
    // { percorso | downloadId, nome } → { ok, da, a, nome, prima } | { ok:false, errore, frase }
    FILE_RINOMINA: 'file_rinomina',
    // { coppie: [{ attuale, prima }] } → { ok, esiti }
    FILE_RIMETTI_NOMI: 'file_rimetti_nomi',
    // #1909.2 — dal cestino al posto di prima: { file: [{ percorso, ino, quando }], chat } → { ok, esiti }
    FILE_RIMETTI_DAL_CESTINO: 'file_rimetti_dal_cestino',
    // #947 — il bottone di un file in chat: aprirlo col programma del sistema (solo documenti e immagini: un programma
    // aperto è un programma eseguito) e mostrarlo nella sua cartella. Toccano il sistema: solo da Filo (soloFilo).
    // { percorso } → { ok } | { ok:false, errore, frase }
    FILE_APRI: 'file_apri',
    FILE_MOSTRA_CARTELLA: 'file_mostra_cartella',
    // #947 — l'indice dei documenti per la pagina Preferenze: quanti documenti, quali cartelle, se sta leggendo; e la
    // finestra del sistema per scegliere una cartella da aggiungere. Percorsi assoluti: solo da Filo (soloFilo).
    // {} → { ok, documenti, conTesto, scansioni, senzaTesto, cartelle: [{ nome, percorso, esiste }], aggiornato, inCorso }
    DOCUMENTI_STATO: 'documenti_stato',
    // #1313 — gli autori del cui codice l'utente si è fidato nel terminale, per Preferenze: vederli e toglierli.
    // Togliere abbassa soltanto la fiducia; aggiungerla si fa solo confermando un comando. Solo da Filo (soloFilo).
    // {} → { ok, fidati: [{ autore, file? }] } · { autore } → { ok, tolto }
    TERMINALE_FIDATI: 'terminale_fidati',
    TERMINALE_TOGLI_FIDATO: 'terminale_togli_fidato',
    // {} → { ok, percorso } | { ok:false } (annullata)
    DOCUMENTI_SCEGLI_CARTELLA: 'documenti_scegli_cartella',
    // #779 — il componente delle altre applicazioni per la pagina Preferenze. Installano un programma e aprono pannelli del
    // sistema: solo da Filo (soloFilo). Lo stato: { attiva, fase: assente|scarica|verifica|estrae|prova|pronto|errore,
    // ricevuti, totali, versione, byte, errore: { codice, frase } | null, permessi: [{ id, nome, frase, apribile }] }
    // {} → { ok, stato } (la prima volta in una sessione prova anche che il driver parta)
    ALTRE_APP_STATO: 'altre_app_stato',
    // {} → { ok, stato } | { ok:false, motivo }: riscarica e reinstalla, con l'impostazione accesa.
    ALTRE_APP_REINSTALLA: 'altre_app_reinstalla',
    // { permesso: 'accessibilita'|'schermo' } → { ok } | { ok:false, motivo }: su Mac apre il pannello del permesso.
    ALTRE_APP_PERMESSO: 'altre_app_permesso',
    // #1007 — {} → { ok, aperte: [nome] }: le applicazioni con una finestra aperta adesso, per sceglierne il confine in
    // Preferenze prima che Filo le tocchi. Senza componente pronto, elenco vuoto. Solo da Filo.
    ALTRE_APP_APERTE: 'altre_app_aperte',
    // main → pagine di Filo: { stato } a ogni passo dell'installazione (l'avanzamento al più ogni 120 ms).
    ALTRE_APP_CAMBIATO: 'altre_app_cambiato',
    // #782 — la risposta alla domanda dopo 40 passi nelle altre applicazioni, per la chat `chatId`. Solo da Filo.
    // { chatId } → { ok, tetto }: altri 40 passi; { chatId } → { ok }: il compito finisce.
    FUORI_CONTINUA: 'fuori_continua',
    FUORI_BASTA: 'fuori_basta',
    // #947.3 — toglie dall'indice una cartella cercata per l'occasione (Preferenze). Solo da Filo.
    // { percorso } → { ok, tolta, documenti }
    DOCUMENTI_DIMENTICA: 'documenti_dimentica',
    // #947.3 — l'Aiuto di una scheda cerca fra i documenti. APERTI AI SITI, perché l'Aiuto parla come la pagina: su un sito
    // la ricerca parte solo dopo il sì nella vista di Filo sopra la scheda (confermeSopraPagina), e alla pagina tornano
    // nomi, cartelle dette coi nomi di Filo e chiavi a caso, mai percorsi. Le chiavi valgono solo per la scheda che ha
    // cercato. Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md
    // { cosa, cartella? } → { ok, cercato, candidati: [{ n, nome, dove, tipo, data, chiave }], indice, fermata } | { ok:false, annullata }
    AIUTO_CERCA_DOCUMENTI: 'aiuto_cerca_documenti',
    // {} → { ok }: ferma la lettura dei documenti nuovi; la ricerca risponde con quelli già letti.
    AIUTO_DOCUMENTI_FERMA: 'aiuto_documenti_ferma',
    // main → la pagina che cerca: { fatti, totali } mentre l'indice legge i documenti nuovi (niente nomi).
    AIUTO_DOCUMENTI_AVANZAMENTO: 'aiuto_documenti_avanzamento',
    // #578.1 — un AI_REQUEST dell'Aiuto con `turno` riceve il ragionamento in diretta e si può interrompere.
    // main → l'Aiuto che ha chiesto: { turno, testo } pezzo di ragionamento del modello.
    AIUTO_RAGIONAMENTO: 'aiuto_ragionamento',
    // { turno } → { ok }: interrompe la chiamata di quel turno; vale solo per chi l'ha chiesta, anche se arriva prima.
    AIUTO_FERMA: 'aiuto_ferma',
    // #3063 — tutti i commenti della pagina che chiede (l'indirizzo lo sa il main); si ferma con AIUTO_FERMA.
    // { turno, domanda } → { ok, raccolti, nota, commenti: { titolo, testo } } | { ok:false, dettaglio }
    AIUTO_COMMENTI: 'aiuto_commenti',
    // main → l'Aiuto che ha chiesto: { turno, raccolti, dichiarati, riassunto } mentre arrivano (solo numeri).
    AIUTO_COMMENTI_AVANZAMENTO: 'aiuto_commenti_avanzamento',
    // { chiave } → { ok } | { ok:false, frase }: apre il documento, lo mostra nella cartella, o ne avvia il trascinamento
    // vero (un file che la pagina riceve al rilascio, come da una cartella).
    AIUTO_APRI_FILE: 'aiuto_apri_file',
    AIUTO_MOSTRA_FILE: 'aiuto_mostra_file',
    AIUTO_TRASCINA_FILE: 'aiuto_trascina_file',
    // #3494 — «Rimanda a…»: la scheda d'origine apre l'Aiuto (spinta, vuota) e chi lo disegna chiede la copia pronta.
    AIUTO_MOSTRA_COPIA: 'aiuto_mostra_copia',
    AIUTO_COPIA_PRONTA: 'aiuto_copia_pronta',     // {} → { ok, chiave, nome, testo } | { ok: false }
    // I documenti Word e LibreOffice, solo da filo://documento/. Regole: src/main/services/documentiAperti.js.
    DOCUMENTO_LEGGI: 'documento_leggi',           // { id } → { ok, nome, bytes, hash, stato, da, cambiato, sparito } | { ok: false, motivo }
    DOCUMENTO_SALVA: 'documento_salva',           // { id, stato } → { ok }: ciò che l'utente ha fatto, mai l'originale
    DOCUMENTO_IMPRONTA: 'documento_impronta',     // { id } → { ok, hash }: per accorgersi che è cambiato fuori
    DOCUMENTO_COPIA: 'documento_copia',           // { id, nome, bytes } → { ok, nome, percorso } | { ok: false, annullata, motivo }
    DOCUMENTO_PRONTA: 'documento_pronta',         // { id, nome, bytes } → { ok, chiave }: la copia da trascinare
    DOCUMENTO_TRASCINA: 'documento_trascina',     // { chiave } → { ok }
    DOCUMENTO_PDF: 'documento_pdf',               // {} → { ok, bytes }
    DOCUMENTO_STAMPA: 'documento_stampa',         // {} → { ok }
    DOCUMENTO_DESTINAZIONE: 'documento_destinazione', // { id } → { ok, nome, titolo, aperta }
    DOCUMENTO_RIMANDA: 'documento_rimanda',       // { id, chiave, testo } → { ok }
    DOCUMENTO_APRI_FUORI: 'documento_apri_fuori', // { id, copia? } → { ok, frase?, detto? }: la copia, o l'originale, nel suo programma
    DOCUMENTO_MOSTRA: 'documento_mostra',         // { id, percorso? } → { ok }: nella sua cartella
    DOCUMENTO_FIRME: 'documento_firme',           // { firme? } → { ok, firme: [{ id, png, w, h }] }: le legge, o le riscrive
    DOCUMENTO_APRI: 'documento_apri',             // { percorsi } → { ok, errori }: un file lasciato sul foglio
    // { voci? } → { ok, voci: [{ chiave, nome, valore, volte }] }: i dati scritti nei moduli; coi `voci` li ricorda.
    DOCUMENTO_RICORDI: 'documento_ricordi',
    // Dalle Preferenze: { cosa?: 'documento'|'dato'|'firma', id? } → { ok, documenti, dati, firme }; con `cosa` prima toglie.
    DOCUMENTI_APERTI_STATO: 'documenti_aperti_stato',
    DOCUMENTO_CAMBIATO: 'documento_cambiato',    // spinta → { id }: le modifiche sono cambiate in un'altra scheda
    // Segnale BROADCAST main→superfici: "la cronologia scaricamenti è cambiata"
    // (parte/avanza/finisce un download). VOLUTAMENTE contentless (nessun nome
    // file né percorso): la pagina filo://downloads lo riceve e ri-legge la
    // lista dal canale DOWNLOADS_LIST (che è gated alle sole superfici interne).
    // Il broadcast raggiunge anche le schede di siti esterni: mandarci i dati
    // esporrebbe i percorsi ASSOLUTI su disco, quindi qui viaggia solo il tipo.
    DOWNLOADS_UPDATED: 'downloads_updated',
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

    OPEN_HOME: 'open_home',
    GO_HOME: 'go_home',                             // naviga la scheda corrente alla home (filo://newtab/)
    OPEN_OPTIONS: 'open_options',
    OPEN_SPELLCHECK_PAGE: 'open_spellcheck_page',
    // #1447 — un passo di quello che il correttore impara, o del dizionario personale (src/main/services/correttoreImpara.js).
    // Dai content script dei siti, che sono quelli che vedono scrivere, solo i passi che imparano; gli altri da filo://.
    CORRETTORE_IMPARA: 'correttore_impara',
    CLOSE_TAB: 'close_tab',
    CLOSE_ALL_TABS: 'close_all_tabs',               // chiude tutte le tab → 1 newtab
    OPEN_URL: 'open_url',                           // { url }
    APRI_COMUNQUE: 'apri_comunque',                 // { url } — sito della lista dei siti bloccati: pagine filo://, o l'assistente per una sua apertura fermata (#590)
    APERTURA_FERMATA: 'apertura_fermata',           // main → assistente sulla pagina: { callId, host, reason, url } (#590)
    QUIT_APP: 'quit_app',
    // #1039 — «Riavvia e aggiorna»: chiude Filo e lancia l'installatore, quindi solo dalle superfici di Filo (soloFilo).
    AGGIORNAMENTO_INSTALLA: 'aggiornamento_installa', // { avvisa? | daChat? } → { ok } | { ok:false, frase }; daChat: l'esito di «aggiornati»
    AGGIORNAMENTO_PULSANTE: 'aggiornamento_pulsante', // { versione } → { ok, serve, etichetta?, pagina? }: sotto «Arriva con l'aggiornamento» (#3487)
    NAV_BACK: 'nav_back',
    NAV_FORWARD: 'nav_forward',
    NAV_RELOAD: 'nav_reload',
    CORRETTORE_MEMORIE: 'correttore_memorie',       // spinta → { memorie: { sn_personal_dict?, sn_autocorrect?, rifiutate? } } (#1447)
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
    AIUTO_STATO: 'aiuto_stato',                     // { pannello: chiuso|ridotto|aperto, voce, spento: ''|aiuto|sito|pagina } → { ok }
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
    PANNELLO_APP_MODIFICA: 'pannello_app_modifica', // { app, op: posa|togli|scambia|rimetti|configura|migra, id, primaDi?, con?, config? } → { ok, stato }
    PANNELLO_APP_STATO: 'pannello_app_stato',       // { app, aperto, dentro } → { ok }: la scheda ha il pannello, e com'è
    PANNELLO_APP_CAMBIATO: 'pannello_app_cambiato', // spinta → { app, stato }: gli elementi o la loro configurazione
    PANNELLO_APP_COMANDO: 'pannello_app_comando',   // spinta alla scheda → { azione: apri|chiudi|commuta|bordo|foto, motivo, acceso, richiesta, gettone }
    // Una foto da ritoccare (#2347): dal tasto destro di un'immagine, dopo la scelta nel menu, si apre nella pagina delle foto.
    FOTO_APRI: 'foto_apri',                         // { dataUrl, nome } → { ok, gettone } | { ok: false, frase }
    // Solo pagine di Filo: { gettone } → { ok, dataUrl, nome, storia }, o { id } di un file del computer → { ok, byte, tipo, nome, storia, copia, copiaStato }.
    FOTO_LEGGI: 'foto_leggi',
    // Solo pagine di Filo (#3489): { op, id, … } → { ok, … }. `prepara` ({ byte, nome } → { gettone }) e `trascina`
    // ({ gettone }) portano fuori la foto;
    // `anticipo` ({ byte }) → { si }: la foto può andare a un modello senza chiederlo; `limite` → { maxByte, formati, host } | null;
    // `presa` ({ gettone, esito: si|quale|niente }) risponde al comando `foto` di PANNELLO_APP_COMANDO;
    // dalla sola pagina delle foto: conserva (i passi), scrivi (la copia accanto), sostituisci, rimetti, vicina, mostra, dati,
    // mia ({ si }: nessun'altra scheda ha aperto lo stesso file dopo; se no scrivere è rifiutato con motivo 'altrove').
    FOTO_FILE: 'foto_file',
    FOTO_FINISCI: 'foto_finisci',                   // spinta: la scheda si chiude, la foto finisca di scrivere la sua copia
    // Il lettore dei file video (#3491): il video è quello della scheda che chiede, il messaggio non ne porta l'indirizzo.
    LETTORE_VIDEO: 'lettore_video',                 // { op, … } → { ok, … } (handlers/lettoreVideo.js)
    LETTORE_VIDEO_COMANDO: 'lettore_video_comando', // main → la scheda del video: { id, comando }; risponde con op «esito»
    LETTORE_VIDEO_VAI: 'lettore_video_vai',         // solo pagine di Filo: { t } → il video della finestra ci va; senza t → { ok, durata } del video davanti
    LETTORE_VIDEO_APRI: 'lettore_video_apri',       // { url, t } dal tasto destro su un video di una pagina → { ok }; con `prova` → { ok, si }: il sito lo dà anche da solo?
    LETTORE_VIDEO_APRI_FILE: 'lettore_video_apri_file', // solo pagine di Filo: { percorsi } lasciati sulla home → { ok }
    SFONDO_HOME_IMPOSTA: 'sfondo_home_imposta',     // solo pagine di Filo (#2649): { dataUrl } o { voce } (un'immagine che Filo mostra già: src e chi è) → { ok, rif } | { ok, superata } | { ok: false, frase }
    SFONDO_CAROSELLO: 'sfondo_carosello',           // solo pagine di Filo (#3498): { fai: aggiungi|togli|spegni, voce, src } → { ok, immagini, ogni, inMoto } | { ok: false, frase }
    SFONDO_A_PAROLE: 'sfondo_a_parole',             // solo pagine di Filo (#3498): { testo } o { azione } confermata → { ok, immagini, avviso } | { conferma, azione } | { ok: false, frase, immagini }
    // Il lettore audio (#3492): solo pagine di Filo, tranne APRI (dal tasto destro di un sito, dopo la scelta nel menu).
    LETTORE_AUDIO_LEGGI: 'lettore_audio_leggi',         // { id } → { ok, nome, percorso, stato, etichette, parti, impostazioni… }
    LETTORE_AUDIO_SALVA: 'lettore_audio_salva',         // { id, cambi } → { ok }; segni: { togli, metti }, il resto valori interi
    LETTORE_AUDIO_DIMENTICA: 'lettore_audio_dimentica', // { id, annulla? } → { ok, stato? }: testo, segni, ripetizione e punto
    LETTORE_AUDIO_RINOMINA: 'lettore_audio_rinomina',   // { id, nome, esatto? } → { ok, nome, prima } | { ok: false, frase }
    LETTORE_AUDIO_CARTELLA: 'lettore_audio_cartella',   // { id, scelte? } → { ok, brani, tipi, scelte }
    LETTORE_AUDIO_VAI: 'lettore_audio_vai',             // { id, nome, guarda? } → come LEGGI, per un brano della stessa cartella
    LETTORE_AUDIO_PROGRAMMA: 'lettore_audio_programma', // { id } → { ok }: lo apre il programma del computer
    LETTORE_AUDIO_TRASCRIVI: 'lettore_audio_trascrivi', // { id, ferma? } → { ok }; il testo arriva con LETTORE_AUDIO_TRASCRIZIONE
    LETTORE_AUDIO_TRASCRIZIONE: 'lettore_audio_trascrizione', // spinta → { id, fatti, totale, frasi, finito?, errore? }
    LETTORE_AUDIO_STATO: 'lettore_audio_stato',         // { id, suona, t, durata, titolo, tipo, prossimo } → { ok }
    LETTORE_AUDIO_COMANDO: 'lettore_audio_comando',     // spinta alla pagina → { comando: play|pausa|avanti|indietro3|divieto|cambiato, daAltri?, id? }
    LETTORE_AUDIO_ASCOLTO: 'lettore_audio_ascolto',     // { comando? } → { ok, ascolto }: la carta «In ascolto» della home
    LETTORE_AUDIO_ASCOLTO_CAMBIATO: 'lettore_audio_ascolto_cambiato', // spinta → { ascolto }
    LETTORE_AUDIO_APRI: 'lettore_audio_apri',           // { base64 | url | mediaId, nome, tipo } → { ok } | { ok: false, frase }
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
    // decisione di auto-archiviazione. Throttled. { scrollPct?, mediaPct?, formDirty?, impronte? } L'ultima interazione
    // non passa da qui: la dice il gesto vero dei preload (src/preload/presenza.js).
    TAB_ACTIVITY: 'tab_activity',
    // Main → ogni frame: «rimanda adesso se hai testo da inviare» (la pulizia sta
    // per decidere, #824). { impronte: del documento di prima } → TAB_ACTIVITY con formDirty.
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

    // Aiuto: invio percorso completato a fine sessione (passa per la pipeline
    // di sanitizzazione 2-LLM in pathsCollector.js prima di toccare Firestore).
    SAVE_PATH: 'save_path',                        // { path: { domain, initialUrl, sanitizedSteps, rawUserMessages, success } }

    // «Se l'utente rispondesse, da qui partirebbe qualcosa?». Lo chiede il riquadrino «Ha
    // funzionato?» prima di comparire: risponde la stessa porta della raccolta, o divergono.
    PATH_COLLECTABLE: 'path_collectable',          // { url }

    // Invio feedback → Firestore/Storage. Passa dal main perché le CSP delle pagine ospiti
    // bloccano i fetch diretti dal preload.
    SUBMIT_FEEDBACK: 'submit_feedback',           // { payload, rileggi?, senzaRiquadro? } — con rileggi passa da L0 (#1403); senzaRiquadro: { mancano, totale } (#1664.2)
    // Broadcast { testo } al solo sito dove è stato scritto: il riquadro aperto altrove che lo mostra si svuota (#1681.1).
    FEEDBACK_BOZZA_PARTITA: 'feedback_bozza_partita',
    FEEDBACK_DIAGNOSI: 'feedback_diagnosi',       // → { versioni, errori, testo }: cosa parte col feedback (#2117)
    // L0 (#1403): la rilettura del testo parte mentre si scrive, così all'invio è già pronta. { testo }
    FEEDBACK_L0_ANTICIPA: 'feedback_l0_anticipa',
    // Broadcast main→content per un toast di sistema (es. esito differito di un invio).
    // Lo mostra solo la scheda in primo piano. { text, duration? }
    SHOW_TOAST: 'show_toast',                      // { text, duration?, rimedio?, segnala? (testo già scritto per «Invia feedback»), avviso? (id in coda) }
    // «Segnala» su un avviso di Filo nella barra (#1478, #1509): la segnalazione già scritta si apre in una home nuova.
    // Solo dalle superfici di Filo. { testo } → { ok }
    AVVISO_SEGNALA: 'avviso_segnala',
    // F4 — l'avviso della segnalazione automatica (#784.6): la segnalazione aspetta che si chiuda. «Annulla» la ferma
    // (partita, la ritira solo l'owner; `frase` dice perché no); chiuso senza Annulla, parte. Solo dalle superfici di
    // Filo e solo per un `id` che questo Filo ha messo nell'avviso (#784.3). { id } → { ok, frase? }
    CANCEL_AUTO_FEEDBACK: 'cancel_auto_feedback', // { id }
    AUTO_FEEDBACK_PARTI: 'auto_feedback_parti',   // { id }
    // Entra/esce dalla "modalità annotazione" del box feedback: il box vive in
    // un content script sulla pagina (WebContentsView) e da lì non può oscurare
    // la barra in alto di Filo (renderizzata dalla shell). Questo messaggio fa
    // da ponte: il main lo inoltra alla shell, che mostra/nasconde un velo
    // d'ombra sopra la sua barra così TUTTO Filo entra in penombra. → { ok }
    FEEDBACK_ANNOTATE: 'feedback_annotate',       // { on: boolean }
    // La barra in alto vive nella shell e ha una sua tela: i due disegni vanno sincronizzati.
    // CLEAR_DRAW cancella anche i tratti sulla barra; DRAW_STATE dice al box che lì c'è disegno.
    FEEDBACK_CLEAR_DRAW: 'feedback_clear_draw',   // { } → { ok }
    FEEDBACK_DRAW_STATE: 'feedback_draw_state',   // broadcast → { topbar: bool }
    CAPTURE_FEEDBACK_TOPBAR: 'capture_feedback_topbar', // → { ok, dataUrl?, barHeight? }
    // Triage admin di un feedback (cambio stato/note/priorità). Instradato dal
    // main, che allega il Firebase ID token come Bearer e RIFIUTA se l'utente
    // loggato non è admin. → { ok } | { ok:false, error }
    FEEDBACK_UPDATE: 'feedback_update',           // { id, status?, notes?, userNote?, priority?, archiveOverride?, localOnly?: bool, localApproval?: true, sicurezza?: bool, waitsAggiungi?: '#12, #13', waitsTogli?: [id] (il gesto, applicato alle attese di adesso) }
    // #583 — LETTURA dei feedback per le superfici dell'owner. La collezione
    // non è più pubblica: leggono solo l'admin e il server. L'ID token vive nel
    // main e non deve arrivare in una pagina, quindi la pagina CHIEDE la
    // lettura e il main la esegue col token. Solo origini filo://, solo admin.
    // La risposta unisce a ogni feedback i voti e le riaperture della scheda
    // pubblica, che è dove quei due campi vengono scritti oggi.
    //   { op: 'list', pageSize?, fields?, timeoutMs? }  → { ok, rows }
    //   { op: 'getMany', ids: [...], timeoutMs? }       → { ok, rows }
    //   { op: 'listAll', timeoutMs? }                   → { ok, rows, complete }
    //   → { ok:false, error } se non sei admin o la lettura fallisce.
    // `list` è una FINESTRA sui più recenti; `listAll` è l'INSIEME, paginato
    // col cursore dal main (una pagina non può: le credenziali stanno di là).
    // Lo chiede la scheda delle statistiche (#496), che fa domande sul totale,
    // e `complete: false` dice che il freno sulle pagine è scattato — un
    // troncamento che non si dichiara passa per un totale.
    FEEDBACK_FETCH: 'feedback_fetch',
    // #676 — il giro dei cambiati della Gestione: uno nel main per tutte le
    // pagine, e gira solo quando una Gestione IN VISTA lo chiede. Solo filo://, solo admin.
    //   { watch?:[id], giro?:bool, force?:bool, off?:bool }
    //     → { ok, subscribed, scartati?, giro?: esito }
    FEEDBACK_LIVE_SUBSCRIBE: 'feedback_live_subscribe',
    // L'esito di un giro alle ALTRE pagine iscritte:
    //   { kind:'changed', rows } | { kind:'reconcile', versions, complete }, + avvisi?
    FEEDBACK_LIVE_CHANGED: 'feedback_live_changed',
    // #3129 — dal main alla sola Gestione che carica: quante righe sono già in chiaro. { fatte, di }
    FEEDBACK_LISTA_AVANZAMENTO: 'feedback_lista_avanzamento',
    // S1.3: decifratura campi feedback lato main (la chiave privata NON lascia
    // mai il main process). Il renderer manda i campi con valori potenzialmente
    // cifrati; il main li decifra e torna il plaintext. Owner-only.
    // Modalità singola:  { fields: {text?,url?,name?,title?,notes?,reviewComment?} }
    //   → { ok, fields: {…decifrati} } | { ok:false, error }
    // Modalità batch:    { list: [{…}, …] }
    //   → { ok, list: [{…decifrati}, …] } | { ok:false, error }
    // (Il batch serve alle dashboard che caricano centinaia di feedback: una sola
    //  IPC per tutta la lista invece di N.)
    FEEDBACK_DECRYPT_FIELDS: 'feedback_decrypt_fields',
    // Decifratura di UN allegato immagine nel main: le immagini sono byte cifrati su Storage,
    // quindi il main scarica, decifra, indovina il MIME e torna un data URL. Owner-only.
    FEEDBACK_DECRYPT_IMAGE: 'feedback_decrypt_image',
    // Config «modelli predefiniti» condivisa (admin-only, propaga via Firestore). GET non
    // espone le chiavi vere, solo se ci sono; UPDATE scrive provider/models/registry/apiKeys.
    DEFAULTS_GET: 'defaults_get',                  // → { ok, config } | { ok:false, error }
    DEFAULTS_UPDATE: 'defaults_update',            // { config } → { ok, config } | { ok:false, error }
    // Modelli predefiniti EFFETTIVI (registry + modello per funzione), senza chiavi. Leggibili
    // da chiunque: Opzioni mostra i modelli che l'app userà DAVVERO, non quelli nel codice.
    DEFAULT_MODELS_PUBLIC: 'default_models_public',
    // Broadcast alle pagine filo:// quando la config condivisa letta in sottofondo è cambiata (#1094): si richiede la PUBLIC.
    DEFAULT_MODELS_CHANGED: 'default_models_changed',
    // Il classificatore della corsia veloce in uso, come lo nomina la pagina sulla privacy. → { ok, nome }
    CORSIA_NOME_IN_USO: 'corsia_nome_in_uso',
    // Config «modelli di supporto» (admin-only): un campo per slot, valore = stringa catena, più
    // `judgeRegistry`. La chiave OpenRouter dei giudici è separata: GET dice solo se c'è.
    SUPPORT_MODELS_GET: 'support_models_get',      // → { ok, models } | { ok:false, error }
    SUPPORT_MODELS_UPDATE: 'support_models_update',// { models, judgeRegistry?, openrouterKey? } → { ok, models } | { ok:false, error }
    // Il classificatore della ricerca fra i feedback (#1118), riservato a chi li gestisce. Il giro gira nel main:
    // { op:'start', query, candidates:[{id,title,text}] } → { ok, jobId, total } | { ok:false, code, error };
    // { op:'status', jobId } → { ok, done, total, hits:[{id,p}], finished, skipped, error, code };
    // { op:'stop', jobId } → { ok }.
    MANAGE_SEARCH_CLASSIFY: 'manage_search_classify',
    // Ri-valutazione owner dei feedback "non filtrati" (panel parziale): la
    // dashboard passa gli id dei feedback bianchi; il backend ri-esegue SOLO i
    // giudici mancanti e riscrive il pipeline. Owner-only.
    FEEDBACK_REEVALUATE: 'feedback_reevaluate',    // { feedbackIds:[...] } → { ok, reevaluated, results } | { ok:false, error }
    // Impostazioni della tab Automazioni. Owner-only. Due interruttori distinti:
    //   `enabled` (doc config/automation) → chi entra in coda da solo (filo-security
    //     DESIGN §2);
    //   `routinesEnabled` (doc config/routines) → se le routine autonome lavorano.
    // Insieme viaggiano `autoApprove` e `lavoriServer`.
    AUTOMATION_GET: 'automation_get',              // → { ok, enabled, autoApprove, routinesEnabled, lavoriServer } | { ok:false, error }
    AUTOMATION_SET: 'automation_set',              // { enabled?, autoApprove?, routinesEnabled?, lavoriServer? } → { ok, … } | { ok:false, error }
    // I bilanci dei giri di correzione, uno per livello (doc config/routines,
    // campi `cap3`, `cap2`, `cap1` — feedback #561, tre dal #2339) e il testo della
    // fase 2 (`fixInstructions`, vuoto = quello del server):
    //   cap3/cap2/cap1  giri per i rilievi di livello 3/2/1 (come si
    //         spendono: decideRound in verifierRound.js).
    // Li applica il SERVER quando registra la critica. Owner-only.
    AUTOMATION_CAPS_GET: 'automation_caps_get',
    AUTOMATION_CAPS_SET: 'automation_caps_set',    // { cap3?, cap2?, cap1?, fixInstructions?, tettoVerifiche? }
    // Per classe di rischio (#2506, config/routines.classiVerifica): una foglia per scrittura. Owner-only.
    AUTOMATION_CLASSI_GET: 'automation_classi_get',
    AUTOMATION_CLASSI_SET: 'automation_classi_set', // { classe, campo, valore }
    // Come partono le sessioni delle routine (doc config/routines):
    //   maxSessions      il freno d'emergenza: il massimo di sessioni insieme
    //                    (intero 1–40; campo assente = 20), sopra la N del manutentore;
    //   priorityAccount  da quale account si parte sempre finché regge:
    //                    'A', 'B', oppure '' = si alternano (campo assente);
    //   accountAOff / accountBOff  account escluso: da lì non parte nessuna
    //                    sessione nuova (campo assente = in uso);
    //   riservatiOff / riservatiTetto  la routine riservati di ogni account (#2069):
    //                    spenta, e quante sessioni sue insieme (1–40; assente = 20).
    // Le legge il SERVER quando accende le sessioni. Owner-only.
    //   manutentoreAcceso il pacemaker accende il manutentore (campo assente = spento).
    AUTOMATION_SESSIONS_GET: 'automation_sessions_get', // → { ok, maxSessions, priorityAccount, accountAOff, accountBOff, manutentoreAcceso, riservatiOff, riservatiTetto } | { ok:false, error }
    AUTOMATION_SESSIONS_SET: 'automation_sessions_set', // { maxSessions?, priorityAccount?, accountAOff?, accountBOff?, manutentoreAcceso?, riservatiOff?, riservatiTetto? } → come sopra | { ok:false, error }
    // I numeri dell'owner sui crediti delle routine (ownerCrediti sul server, regole in src/shared/routineCrediti.js):
    // riserva di A, tetto di B, taratura, rinnovi; `null` toglie un numero. Lo stato dice per account percentuale,
    // limite, passo del giorno e rinnovo. Owner-only.
    // `freni`: 'attivi', o 'numeri_assenti' (senza riserva di A né tetto di B i crediti non frenano niente).
    // Il recap del manutentore, un foglio al giorno dal più nuovo, e la sua N sotto il freno (ownerManutentore,
    // SPEC-MANUTENTORE § 9). Sola lettura, owner-only. `stato: null` = N non letta (il recap resta).
    MANUTENTORE_RECAP_GET: 'manutentore_recap_get', // → { ok, recap: [{ giorno, testo, at }], stato: { parallelismo, parallelismoEffettivo, freno, ordine } | null } | { ok:false, error }
    // La stima del conto Google che il server scrive ogni mattina (#2824). Un numero che non si sa è null. Owner-only.
    COSTI_GOOGLE_GET: 'costi_google_get', // → { ok, stima: { giorno, euro, piuCare:[{ nome, euro }], trenta:{ euro, giorni }, raccoltaMs, errori:[{ cosa, motivo, comando }] } } | { ok:false, error }
    // Gli strumenti dell'owner che vivevano solo da terminale (#1926), owner-only, regole in src/shared: l'ordine del
    // manutentore (ownerManutentore), le parole d'ordine (routineKeys), la domanda di fine sessione
    // (routineClosingAdmin), lo storico dei giri, «segna fidati» in blocco (ownerFiducia, uno per feedback).
    MANUTENTORE_ORDINE_SET: 'manutentore_ordine_set', // { ordine:['812','815.2'] } ([] lo svuota) → { ok, ordine } | { ok:false, error }
    ROUTINE_CHIAVI_ELENCO: 'routine_chiavi_elenco', // → { ok, keys:[{ slug, scope, label, revoked, lastUsedAt, account, rete, lavori, ambiente }] } | { ok:false, error }
    ROUTINE_CHIAVE_CREA: 'routine_chiave_crea',     // { slug, scope, label? } → { ok, slug, scope, passphrase } (la parola si vede solo qui) | { ok:false, error }
    ROUTINE_CHIAVE_REVOCA: 'routine_chiave_revoca', // { slug } → { ok } | { ok:false, error }
    ROUTINE_CHIAVE_IMPOSTA: 'routine_chiave_imposta', // { op:'account'|'rete'|'lavori'|'ambiente', slug, valore } → { ok } | { ok:false, error }
    ROUTINE_CHIUSURA_GET: 'routine_chiusura_get',   // → { ok, slots:[{ slot, testo }], ripiego, risposte:[{ t, chi, durata, domanda, answered, risposta }] } | { ok:false, error }
    ROUTINE_CHIUSURA_SET: 'routine_chiusura_set',   // { slot, testo } (testo vuoto toglie lo slot) → { ok } | { ok:false, error }
    STORICO_GIRI_GET: 'storico_giri_get',           // { da, a } (ms) → { ok, lavori:[…], troncato } | { ok:false, error }
    FIDUCIA_SEGNA_BLOCCO: 'fiducia_segna_blocco',   // { feedbackIds:[…] } → { ok, esiti:[{ feedbackId, ok, error?, rimessoInCoda? }] } | { ok:false, error }
    // Quanto manca a ogni aperto nella fila (SPEC-FILA § 2.10, `quanto` di ownerManutentore). Sola lettura, owner-only.
    FILA_QUANTO_GET: 'fila_quanto_get', // → { ok, accesa, voci: { [id]: { numero, posto, davanti?, giorni?, lettiPrima?, motivo?, su? } } } | { ok:false, error }
    // I cambi ai modelli predefiniti, del manutentore e dell'owner (#3180, `modelli.*` di ownerManutentore), e «Torna a
    // prima» su una funzione. Owner-only. `campo`: models.<funzione> | profiloLeggero.<funzione>.
    MODELLI_CAMBI_GET: 'modelli_cambi_get', // → { ok, righe: [{ id, campo, tipo, chi, atMs, prima, dopo, motivo, misura }] } | { ok:false, error }
    MODELLI_CAMBI_ANNULLA: 'modelli_cambi_annulla', // { campo } → { ok, campo, prima, dopo } | { ok:false, error }
    // Quanto ha speso il server coi modelli, per slot (#3431). Owner-only. Un periodo: { chiamate, spesa|null, senzaCosto }.
    COSTI_MODELLI_GET: 'costi_modelli_get', // → { ok, righe: [{ slot, nome, ieri, settimana, prima, modelli }] } | { ok:false, error }
    // Le partenze delle altre impostazioni (#3072). Owner-only, solo pagine di Filo (handlers/partenze.js).
    PARTENZE_GET: 'partenze_get', // { inMemoria? } →{ ok, gruppi, scartate } | { ok:false, error }
    PARTENZE_CAMBIA: 'partenze_cambia', // { voce, valore } (senza `valore`: quello del codice) → { ok, id?, invariato? } | { ok:false, error }
    PARTENZE_REGISTRO: 'partenze_registro', // { pagina? } → { ok, righe, dopo } | { ok:false, error }
    PARTENZE_ANNULLA: 'partenze_annulla', // { id } → { ok, id?, invariato? } | { ok:false, error }
    // Il taccuino che il manutentore fidato non legge (#3016): il testo di adesso se non è fidato, quello messo da
    // parte, le indicazioni mandate con una chiave. L'owner lo rimette dal suo canale (fidato) o scarta le indicazioni.
    MANUTENTORE_TACCUINO_GET: 'manutentore_taccuino_get', // → { ok, attuale: { testo, at, vuotoArrivatoAt?, versione } | null, messoDaParte: { testo, il, fiducia, segno } | null, indicazioniNonFidate: [{ id, giorno, testo }] } | { ok:false, error }
    // Porta quello che la pagina mostrava; se intanto è cambiato il rifiuto torna con la rilettura in `taccuino`.
    MANUTENTORE_TACCUINO_RIMETTI: 'manutentore_taccuino_rimetti', // { quale: 'attuale', versione } | { quale: 'messoDaParte', segno } | { quale: 'indicazioni', ids } → come GET | { ok:false, error, taccuino? }
    MANUTENTORE_INDICAZIONI_SCARTA: 'manutentore_indicazioni_scarta', // { ids: ['I-3'] } → come GET | { ok:false, error }
    ROUTINE_CREDITI_GET: 'routine_crediti_get', // → { ok, numeri, accounts: { A, B }, freni } | { ok:false, error }
    ROUTINE_CREDITI_SET: 'routine_crediti_set', // { riservaA?, tettoB?, usdPer100?, rinnovoA?, rinnovoB?, provaFino? } → { ok, numeri, accounts?, freni? } | { ok:false, error }
    ROUTINE_CREDITI_RESET: 'routine_crediti_reset', // { account: 'A'|'B', annulla? } → { ok, numeri, accounts, freni } | { ok:false, error } (#2884)
    // Le pause in corso di A, B, delle routine server e di quelle riservati, col motivo del rifiuto (#996), e
    // l'ultima decisione del pacemaker sulla riservati (#2069): sola lettura, dal server (routineLog op:'pause').
    // Owner-only, solo pagine di Filo.
    AUTOMATION_PAUSE_GET: 'automation_pause_get', // → { ok, pause: { A?, B?, serverA?, serverB?, riservatiA?, riservatiB? }, voci: { riservati?, server?: { fermo? } }, oraMs } | { ok:false, error }
    // Toglie a mano la pausa di una voce (#2560): colpi a zero, riprova al giro dopo. `gia` = non era più in pausa.
    AUTOMATION_PAUSE_TOGLI: 'automation_pause_togli', // { voce: 'A'|'serverB'|… } → { ok, voce, gia? } | { ok:false, error }
    // I lavori server che restano locali, dall'indice che scrive il server (#2826). Owner-only, solo pagine di Filo.
    ROUTINE_LOCALI_GET: 'routine_locali_get', // → { ok, lavori: { <id>: { motivi, ruolo, atMs, cause } } | null (indice assente) } | { ok:false, error }
    // Modello e sforzo del worker per fase (doc config/routines, campo
    // `roleModels` = { ruolo: { model?, effort? } }; regole in
    // src/shared/routineModelli.js). Una scrittura tocca UNA foglia; valore
    // vuoto = vale la definizione dell'agente. Le legge il SERVER quando
    // consegna un biglietto. Owner-only.
    AUTOMATION_ROLE_MODELS_GET: 'automation_role_models_get', // → { ok, roleModels } | { ok:false, error }
    AUTOMATION_ROLE_MODELS_SET: 'automation_role_models_set', // { ruolo, campo, valore } → { ok, letto, scritto, roleModels? } | { ok:false, error }
    // Il tetto di spesa dei giudici per i non fidati e la lunghezza che ricevono (config/automation, #1515; regole in
    // src/shared/spesaGiudici.js), con la spesa di oggi (`spesa: null` = non letta). Owner-only.
    AUTOMATION_JUDGE_BUDGET_GET: 'automation_judge_budget_get', // → { ok, tettoUsd, maxCaratteri, spesa, oraMs } | { ok:false, error }
    AUTOMATION_JUDGE_BUDGET_SET: 'automation_judge_budget_set', // { tettoUsd?, maxCaratteri? } → come sopra, `letto:false` se non riletto | { ok:false, error }
    // Log dei worker delle routine (doc config/automation, campo `workerLog`):
    // elenco degli ultimi worker spawnati, con ruolo e istante di avvio. Lo
    // scrive il server al rilascio di ogni biglietto; lo legge la tab "Log" della
    // dashboard Gestione. Owner-only, sola lettura dal client.
    WORKER_LOG_GET: 'worker_log_get',              // → { ok, entries:[{role,startedAt,num,motivo?}] } | { ok:false, error }
    // Registri del canale autenticato delle routine (spec docs/ROUTINE-AUTH-SPEC.md):
    // i RIFIUTI (una richiesta fuori dal perimetro del biglietto è il segnale
    // che qualcuno ha manipolato un lavoratore) e i CONFRONTI fra la scelta del
    // cammino su git e quella del server. Vivono in collezioni che nessun client
    // può leggere: si passa dalla callable owner-only del backend di sicurezza.
    ROUTINE_LOG_GET: 'routine_log_get',            // → { ok, rejections:[…], comparisons:[…], letture:[…], stabile:[…] } | { ok:false, error }
    // Fusioni bloccate dai controlli di sicurezza del server, in attesa
    // dell'owner: il server apre una richiesta che
    // aspetta il suo sì in Gestione (un lavoro locale provato non la apre: #908).
    // Vivono in una collezione che nessun client può leggere: si passa dalla
    // callable owner-only del backend di sicurezza.
    //
    // ORIGINE: solo pagine `filo://`. Un sito visitato non deve poter né sapere
    // che c'è una fusione in attesa (dice cosa sta facendo l'owner) né tentare
    // di approvarla o scartarla.
    MERGE_APPROVALS_GET: 'merge_approvals_get',        // → { ok, pending:[…], failed:[…], recent:[…], ttlMs } | { ok:false, error }
    MERGE_APPROVAL_APPROVE: 'merge_approval_approve', // { id } → { ok, result:'merged'|'conflict'|'stale', … } | { ok:false, error }
    MERGE_APPROVAL_DISCARD: 'merge_approval_discard',  // { id } → { ok, result:'discarded' } | { ok:false, error }
    // Una pratica ferma al cancello (design/l5) senza una richiesta viva: se la punta è ancora la versione esaminata, il server rifà L5 e la riapre legata a lei.
    MERGE_APPROVAL_RIAPRI: 'merge_approval_riapri',    // { feedbackId } → { ok, esito:'aperta'|'conflitto'|'senza_ramo'|'non_ferma'|'usata'|'lavoro_server'|'mosso'|'senza_controllo', requestId? } | { ok:false, error }
    // L'owner ha letto la bocciatura dell'audit di sicurezza (L4) e decide di
    // andare avanti lo stesso. Non è un via libera cieco: il cancello di
    // fusione (L5) resta, e parte subito dopo — l'esito dice se il ramo è
    // entrato in main o se si è aperta una richiesta da approvare.
    // Stessa origine e stesso cancello delle approvazioni di fusione: solo
    // pagine `filo://`, solo il proprietario. `mosso`/`senza_controllo`: la punta non è la versione letta da
    // verifica e audit, o non si sa quale fosse (#1040.1): niente fusione, niente richiesta.
    LIVELLO4_SALTA: 'livello4_salta',  // { feedbackId, sha } → { ok, esito:'riverifica'|'ricontrollo'|'fuso'|'bloccato'|'conflitto'|'ramo_assente'|'attesa_server'|'attesa_domanda'|'server_al_pc'|'rimandato'|'all_owner'|'mosso'|'senza_controllo', requestId? } | { ok:false, error }
    // Il segno di mittente pericoloso di chi ha mandato quel feedback (#922), dalla callable ownerSenderFlag.
    // `clear` toglie il segno solo con la frase della conferma, che la pagina manda dopo il sì dell'owner.
    // Solo pagine `filo://`, solo il proprietario.
    FEEDBACK_SENDER_FLAG: 'feedback_sender_flag', // { feedbackId, action:'read'|'clear', conferma? } → { ok, flagged, reason, flaggedAt, clearedAt } | { ok:false, error }
    // La chiave privata dei feedback (#1042): la finestra di scelta la apre il main, che legge il file e lo conserva
    // cifrato. Alla pagina arriva solo se c'è e da dove viene, mai la chiave. Solo la Gestione, solo il proprietario.
    FEEDBACK_CHIAVE_STATO: 'feedback_chiave_stato', // {} → { ok, presente, fonte:'ambiente'|'sviluppo'|'file'|null, salvabile }
    FEEDBACK_CHIAVE_CARICA: 'feedback_chiave_carica', // {} → { ok, fonte } | { ok:false, annullato:true } | { ok:false, error }
    FEEDBACK_CHIAVE_CAMBIATA: 'feedback_chiave_cambiata', // broadcast {} alle pagine di Filo dopo un carico riuscito
    // Le domande all'owner (#1149, SPEC-DOMANDE.md §3), dalla callable ownerDomande: le azioni le applica il server,
    // che decide anche chi ha scritto ogni turno. Solo pagine `filo://`, solo il proprietario.
    DOMANDE_ELENCO: 'domande_elenco',       // { dopo?:<ms>, tutte?:bool } → { ok, domande:[…], riferimenti:{}, adesso } | { ok:false, error }
    DOMANDA_MOSTRA: 'domanda_mostra',       // { id:'D-n' } → { ok, domanda, riferimenti } | { ok:false, error }
    DOMANDA_RISPONDI: 'domanda_rispondi',   // { id, scelta?:<indice>, testo? } → { ok, domanda, esito } | { ok:false, error }
    DOMANDE_CONSIGLIO: 'domande_consiglio', // { ids:['D-n'…] } → { ok, esiti:[{ id, ok, etichetta?, esito?, nota?, errore? }] } (esito come DOMANDA_RISPONDI) | { ok:false, error }
    DOMANDA_ARCHIVIA: 'domanda_archivia',   // { id } → { ok, domanda } (chiusa senza azioni) | { ok:false, error }
    DOMANDA_RIAPRI: 'domanda_riapri',       // { id } → { ok, domanda } (un'archiviata senza azioni o una risposta automatica) | { ok:false, error }
    DOMANDA_ANNULLA: 'domanda_annulla',     // { id } → { ok, domanda } (una risposta registrata da una sessione: riaperta, feedback com'erano prima) | { ok:false, error }
    DOMANDA_FIDUCIA: 'domanda_fiducia',     // { id, fidata?: false per toglierla } → { ok, fiducia, domanda } (aperta o chiusa, #2078, #2982) | { ok:false, error }
    // Il link di un passo (`passi`, #1972) nel browser del computer: solo dalla Gestione, solo http e https.
    DOMANDA_APRI_PASSO: 'domanda_apri_passo', // { link } → { ok } | { ok:false, error }
    // Il rimedio di #2982: le domande abbassate solo dal guasto della fiducia, e il gesto che le segna fidate.
    DOMANDE_RIMEDIO: 'domande_rimedio',     // {} → { ok, voci: [{ id, titolo, stato, cause, principi, nonConfermati, lavori }] } | { ok:false, error }
    DOMANDE_RIMEDIO_SANA: 'domande_rimedio_sana', // { ids } → { ok, sanate, saltate: [{ id, perche }] } | { ok:false, error }
    // La parola d'ordine «owner non fidato» che «Discutiamone» copia (SPEC-SEDI §4.5): resta nel main, alla pagina
    // arriva solo se c'è. Solo dalla Gestione (services/parolaOwner.js).
    PAROLA_OWNER_STATO: 'parola_owner_stato', // {} → { ok, salvata, suDisco }
    PAROLA_OWNER_SALVA: 'parola_owner_salva', // { parola } → { ok, salvata, suDisco } | { ok:false, error }
    PAROLA_OWNER_TOGLI: 'parola_owner_togli', // {} → { ok, salvata:false } | { ok:false, error }
    DISCUTIAMONE_COPIA: 'discutiamone_copia', // { id:'D-n' } → { ok, conParola, riga } negli appunti di sistema | { ok:false, error }
    PAROLA_OWNER_CAMBIATA: 'parola_owner_cambiata', // broadcast { salvata } alle pagine di Filo, mai la parola
    // «Segna fidato» (#1148, SPEC-DOMANDE.md §1.5): la fiducia la scrive solo il server (callable ownerFiducia).
    // Solo pagine `filo://`, solo il proprietario. Callable non ancora pubblicata → errore che lo dice.
    FIDUCIA_SEGNA: 'fiducia_segna', // { feedbackId | radice (#1918), fidato?: false per toglierla } → { ok, fiducia?, cambiati? } | { ok:false, error }
    FIDUCIA_RADICI: 'fiducia_radici', // { feedbackId | domandaId } → { ok, fiducia, radici:[{ radice, tipo, valore, timbrata, testoUtente, daLeggere, timbrabile }] } | { ok:false, error }
    // Ramo e note di un lavoro dichiarati fidati com'erano (#2258): `prova` dice cosa, `visto` è la sua risposta.
    FIDUCIA_DICHIARA: 'fiducia_dichiara', // { feedbackId, prova?:true } → { ok, rami, stato, visto } | { ok, niente } ; { feedbackId, visto } → { ok } | { ok:false, error }
    // I non fidati di prima di #4388 (SPEC-DOMANDE.md §1.9), un gesto solo che si annulla: li giudica e li scrive il server.
    FIDUCIA_ARRETRATO: 'fiducia_arretrato', // { op:'elenco' } → { ok, fidati:[{ id, impronta, perche:[…] }], ignoti:[…] } ; { op:'segna', righe:[{ id, impronta }] } → { ok, il, segnati:[id], saltati:[{ id, perche }] } ; { op:'annulla', ids, il } → { ok, annullati:[id] } | { ok:false, error }
    // I compiti delle routine (SPEC-DOMANDE.md §6), dalla callable ownerCompiti: quelli delle fasi li scrive solo il
    // server; a mano se ne crea e annulla uno senza feedback. Solo pagine `filo://`, solo il proprietario.
    COMPITI_ELENCO: 'compiti_elenco',   // { storico?:<n>, prima?:<ms> } → { ok, aperti:[…], storico:[…], altri, adesso } | { ok:false, error }
    COMPITO_CREA: 'compito_crea',       // { compito:{ titolo, istruzioni?, urgenza, modello?, sforzo?, ambito? } } → { ok, id } | { ok:false, error }
    COMPITO_ANNULLA: 'compito_annulla', // { id:'C-n' } → { ok, id } | { ok:false, error }
    // I compiti ricorrenti (SPEC-DOMANDE.md §4.1), dalla stessa callable: li scrive solo l'owner.
    RICORRENTI_ELENCO: 'ricorrenti_elenco', // {} → { ok, adesso, ricorrenti:[…], ambiti:[…] } | { ok:false, error }
    RICORRENTE_SALVA: 'ricorrente_salva',   // { ricorrente:{ id?, nome, testo, giorni, ora, ambito, urgenza, modello, sforzo, attivo, domandaFineTurno } } → { ok, id } | { ok:false, error }
    RICORRENTE_TOGLI: 'ricorrente_togli',   // { id } → { ok, id } (chiude anche l'istanza in attesa) | { ok:false, error }
    RICORRENTE_AVVIA: 'ricorrente_avvia',   // { id } → { ok, id, compitoId } | { ok:false, error }
    AMBITO_TOGLI: 'ambito_togli',           // { nome } → { ok, nome } (solo uno approvato dall'owner, non in uso) | { ok:false, error }
    // BROADCAST (main → pagine): l'elenco è cambiato, eccolo. Non è un
    // handler: nessuno lo "chiama", lo manda il main quando `npm run finish`
    // suona il campanello (services/mergeApprovalSignal.js) o quando l'owner
    // rientra nella finestra. Serve perché una pagina di gestione GIÀ APERTA se
    // ne accorga: prima l'elenco si leggeva solo all'apertura, e l'avviso di cui
    // parla il terminale non compariva mai sotto gli occhi di chi lo stava
    // aspettando. Porta il dato con sé (una lettura sola per tutte le pagine
    // aperte, invece di una per pagina) e va SOLO alle pagine filo://: dentro
    // ci sono nomi di rami e percorsi di file.
    MERGE_APPROVALS_CHANGED: 'merge_approvals_changed', // { pending:[…], failed:[…], recent:[…], ttlMs }
    WEB_SEARCH: 'web_search',                      // { query } → { ok, results: [{title,url,snippet}], provider }

    // === Rilevamento siti pericolosi (src/main/services/safebrowse/) ===
    // Il content script manda la URL corrente e gli indizi (campo password/pagamento); il main mostra l'avviso in una
    // vista sopra la scheda, i cui pulsanti non passano da questo canale, che i siti raggiungono (#813.5).
    // → { ok, level:'safe'|'sospetto'|'pericoloso', message:{title,body}|null, registrable }
    SAFEBROWSE_GET: 'safebrowse_get',              // { url, hasPassword?, hasPayment?, insecureForm? }
    // #965 — i link che la pagina mostra, ai soli controlli locali: il verdetto resta nel main, per il clic. Aperto ai
    // siti di proposito (lo manda il content script della pagina); la pagina non ne riceve i verdetti, solo il conto.
    // Oltre LOTTO_MAX link → { ok:false, error:'troppi', max }; un esame già in coda → { ok:false, error:'occupato' }.
    SAFEBROWSE_LINKS: 'safebrowse_links',          // { urls: string[] } → { ok, esaminati }
    // #1310 — solo pagine filo:// (Sicurezza): il giudizio AI fermo per il limite di spesa del mese. Lo stesso stato
    // arriva in broadcast alle pagine di Filo quando cambia.
    SAFEBROWSE_GIUDIZIO_STATO: 'safebrowse_giudizio_stato', // {} → { ok, fermo, motivo?, finoAl? }; broadcast { fermo, motivo?, finoAl? }
    // #1004 — la pagina, o un suo riquadro (il modulo di pagamento di un altro sito), mostra un campo password o carta:
    // il sito della scheda diventa delicato. Il sito lo dà il main, dalla scheda.
    CAMPI_DELICATI: 'campi_delicati', // { hasPassword, hasPayment } (campi a schermo) → { ok }
    // Solo pagine filo:// (Sicurezza): i siti segnati per un campo password o carta, e quelli che l'utente ne ha tolto.
    PAGINE_DELICATE_CAMPI: 'pagine_delicate_campi', // {} → { ok, siti: [{ sito, tolto }] }
    // La pagina principale di una scheda ha una password scritta dall'utente (#758): una scrittura verso il sito che
    // segue è l'invio di un accesso, e il sito entra fra quelli dove sei entrato.
    ACCESSO_CREDENZIALI: 'accesso_credenziali',    // {} → { ok }
    // La home aperta dal tasto destro sull'avviso chiede cosa le ha lasciato il main: la domanda a Filo sul sito o la
    // segnalazione del falso allarme, una volta sola. Solo pagine filo://. → { ok, richiesta: { tipo, testo } | null }
    CASA_RICHIESTA: 'casa_richiesta',
    // #967 — i siti di cui l'utente si fida, solo da pagine filo://: `indirizzo` (l'«Apri comunque» di «Non trovo»)
    // entra ridotto dal main; `voci` escono (Sicurezza, «Annulla»). → { ok, entrati, usciti, elenco }
    SITI_FIDATI_IMPOSTA: 'siti_fidati_imposta', // { fidato, indirizzo? | voci?, avvisa? }

    // Geo-block, proposta inline: un contenuto bloccato in Italia su un tab con login attivo non
    // si riprova in silenzio, si propone — «In questa tab dovrai rifare l'accesso», con Apri/No.
    GEO_PROPOSE: 'geo_propose',                     // → { url, country, countryLabel }
    // Cosa fanno le due risposte alla proposta: regola in src/main/tabs/tabGeoBlock.js.
    GEO_PROPOSE_ACCEPT: 'geo_propose_accept',       // { url, country } → { ok, country }
    GEO_PROPOSE_DISMISS: 'geo_propose_dismiss',     // { url } → { ok }

    // === Gestione cookie / consenso (src/content/cookies.js) ===
    // { url, frame: 'top'|'sub' } → { mode, off (su questo sito l'utente vuole i banner), index (rilevatori
    // Consent-O-Matic), cosmetic (solo 'top': regole EasyList Cookie del sito), seen ('hidden' se sul sito
    // Filo ha già nascosto un banner senza «rifiuta») }.
    COOKIES_CONFIG: 'cookies_config',
    // Broadcast main→content quando la modalità o i siti coi banner cambiano: il content rilegge la config.
    COOKIES_CONFIG_UPDATE: 'cookies_config_update', // → { mode }
    // Aperti alle pagine web di proposito: li chiede il content script di ogni sito, e non portano dati
    // dell'utente. La regola Consent-O-Matic è pubblica; l'esito vale solo per la scheda di chi lo manda.
    COOKIES_RULE: 'cookies_rule',                   // { name } → { ok, rule }
    COOKIES_OUTCOME: 'cookies_outcome',             // { outcome: 'rejected'|'hidden'|'unconfirmed'|'answer', cookies?, storage? } → { ok }
    COOKIES_BANNER_TOKENS: 'cookies_banner_tokens', // { ids, classes } → { ok, selectors } (quelli della lista)
    // Da qualunque frame della scheda: l'utente ha mandato una password scritta da lui. Decide il main se l'accesso è
    // riuscito e se proporre «Resta connesso» (tabs/tabRestaConnesso.js); vale per il sito della scheda.
    COOKIES_ACCESSO: 'cookies_accesso',             // {} → { ok }
    // Un riquadro con un banner che non ha «rifiuta» lo dice al main, che passa alla pagina l'indirizzo del riquadro
    // suo figlio da nascondere: fra frame si passa dal main, una postMessage la saprebbe scrivere anche il sito.
    COOKIES_FRAME_BANNER: 'cookies_frame_banner',   // (riquadro) {} → { ok }
    COOKIES_HIDE_FRAME: 'cookies_hide_frame',       // main → pagina { url, origin }
    // Il riquadro di un banner sta per premere: la pagina fotografa i suoi cookie, la risposta la scrive spesso lei (#1279.2).
    COOKIES_ANSWER_BASE: 'cookies_answer_base',     // (riquadro) {} → { ok } dopo la foto
    // #760 — riquadro di terzi rotto dai cookie che Filo rifiuta. Il riquadro dice cosa mostra; il servizio e la
    // pagina li ricava il main dal mittente, mai dal messaggio. La proposta la disegna la pagina, la risposta la
    // valida il main sul gettone che ha dato lui.
    RIQUADRO_COOKIE_SEGNALA: 'riquadro_cookie_segnala', // (riquadro) { testo, parole, media, password, larghezza, altezza } → { ok }
    RIQUADRO_COOKIE_STATO: 'riquadro_cookie_stato',     // (riquadro) {} → { ok, nome, consentito, proponibile }
    RIQUADRO_COOKIE_CAMBIA: 'riquadro_cookie_cambia',   // (riquadro, tasto destro) { attiva } → { ok }
    RIQUADRO_COOKIE_PROPONI: 'riquadro_cookie_proponi', // main → pagina { token, nome, url, origin }
    RIQUADRO_COOKIE_RITIRA: 'riquadro_cookie_ritira',   // main → pagina { token }
    RIQUADRO_COOKIE_AGGIORNA: 'riquadro_cookie_aggiorna', // main → riquadri: l'elenco o la modalità sono cambiati
    RIQUADRO_COOKIE_RISPOSTA: 'riquadro_cookie_risposta', // (pagina) { token, si } → { ok }
    // Solo pagine filo:// (Sicurezza): cosa Filo ha fatto coi banner, sito per sito, nel profilo della finestra.
    COOKIES_SITES: 'cookies_sites',                 // {} → { ok, sites: [{ site, rejected, hidden, at }] }
    // Solo pagine filo:// (Sicurezza): «Apri da un altro paese» ha un fornitore? E con quale host.
    PROXY_STATUS: 'proxy_status',                   // {} → { ok, configured, providerHost }

    // === Precarico dei link (#1985, src/content/precarico.js) ===
    // Aperti alle pagine web di proposito: il content script chiede se i link a schermo possono partire adesso
    // (interruttore, scaricamenti in corso, spina staccata) e quali link a schermo fanno un'azione. Il giudizio spende:
    // il main lo nega in incognito, sulle pagine che i livelli di privacy tengono a casa e oltre il tetto per scheda.
    PRECARICO_STATO: 'precarico_stato',             // {} → { ok, visibili, giudizio, motivo, pagina }
    // #1986 — il link su cui il mouse è fermo: il main ne costruisce la pagina nascosta. `url` vuoto: la butta.
    // `clic`: l'utente ha cliccato quel link (true), o con quel clic sta partendo un modulo (false).
    PRECARICO_PAGINA: 'precarico_pagina',           // { url, clic? } → { ok, motivo }
    PRECARICO_GIUDICA: 'precarico_giudica',         // { links: [{ url, testo }] } → { ok, giudizi: ['pagina'|'azione'|null], motivo }

    // === Pubblicità dei video da saltare (#737, src/content/adSkip.js) ===
    // Aperti alle pagine web di proposito: li chiede il content script di ogni frame, e non portano dati dell'utente.
    // `clicVero` dice se questo frame può chiedere il clic vero: il frame principale di una scheda su YouTube, o il
    // lettore di YouTube incorporato (lì il clic parte quando ogni frame sopra di lui ha confermato il punto).
    // `veloce` è il selettore del lettore in pubblicità, da mandare avanti veloce: solo su YouTube, altrove vuoto.
    AD_SKIP_CONFIG: 'ad_skip_config',               // {} → { ok, enabled, clicVero, veloce }
    // Il «Salta» premuto dal main con un clic vero nel punto dato (px CSS del frame); il main ricontrolla
    // interruttore, frame e sito, e ne dà uno ogni 800 ms per scheda. Dal lettore incorporato porta anche il suo tag.
    AD_SKIP_CLICK: 'ad_skip_click',                 // { x, y, tag? } → { ok, code? }
    // Main→un solo frame sopra il lettore: dove cade nella tua vista il punto (x, y) del riquadro figlio con quel tag
    // e quell'origine? Il content script risponde con AD_SKIP_HERE.
    AD_SKIP_WHERE: 'ad_skip_where',                 // { id, tag, origine, x, y }
    AD_SKIP_HERE: 'ad_skip_here',                   // { id, x, y, tag } | { id, code } → { ok }
    // Broadcast main→content quando l'interruttore cambia: il content rilegge la config.
    AD_SKIP_CONFIG_UPDATE: 'ad_skip_config_update',

    // === La proposta sotto un campo: email dell'account (#1124) e dati salvati (#1762), src/content/propostaEmail.js ===
    // Aperto ai siti di proposito: lo manda il content script del frame dove l'utente è entrato in un campo. Porta il
    // campo (tipo di SN_CAMPO_CREDENZIALI, misure in px CSS della scheda, valore; di una password solo `pieno`) e non
    // riceve mai cosa si propone: lo disegna il main in una vista sopra la scheda. `segui:false` = qui non si propone.
    // Dentro un riquadro di un'altra origine `ancora` è il segno mandato al documento sopra, che risponde con 'riquadro'.
    PROPOSTA_EMAIL: 'proposta_email',               // { fase:'campo', campo, tipo, forma, utente, motivo, x, y, w, h, valore, digitato, pieno, ancora } | { fase:'via', campo } | { fase:'riquadro', ancora, x, y, s, su } → { ok, segui }
    // Main→il solo frame del campo, dopo la scelta dell'utente (clic o Invio sulla proposta): l'unico momento in cui il
    // valore arriva alla pagina, e solo quello di quel campo. `poi`: i tipi di campo dove portare il fuoco dopo.
    PROPOSTA_EMAIL_RIEMPI: 'proposta_email_riempi', // { campo, valori, poi }

    // === Password, indirizzi e carte salvati (#1762, src/main/services/cassaforte.js) ===
    // Aperti ai siti: la risposta non porta mai niente di salvato, solo se è andata, quante voci ci sono e se il sito è escluso.
    CREDENZIALI_INVIATE: 'credenziali_inviate',   // { fase:'inviato', accessi, indirizzi, carte } | { fase:'esito', andati, pagina }
    CREDENZIALI_STATO: 'credenziali_stato',       // { tipo } → { ok, genere, quante, escluso }
    CREDENZIALI_SITO: 'credenziali_sito',         // { fai:'apri'|'aggiungi'|'mai'|'riammetti', tipo } → { ok }
    // Main→pagina: c'è una proposta in attesa, il modulo è ancora lì? Risponde con CREDENZIALI_INVIATE fase 'esito'.
    CREDENZIALI_ESITO: 'credenziali_esito',
    // La risposta all'avviso della barra: solo dalla barra.
    CREDENZIALI_PROPOSTA: 'credenziali_proposta', // { id, fai:'salva'|'mai' }
    // Solo da filo://password/ (handlers/credenziali.js): l'unica porta da cui un segreto arriva a una pagina di Filo.
    PASSWORD_PAGINA: 'password_pagina',           // { op, … } → { ok, … }
    PASSWORD_CAMBIATE: 'password_cambiate',       // broadcast {} alle pagine di Filo: rileggete

    // === Il testo dei campi che non si perde (#2378, src/content/testoDeiCampi.js) ===
    // Aperto ai siti di proposito: lo manda il content script del frame, e la pagina la ricava il main dal frame che
    // parla, mai dal messaggio. `segui:false` = qui non si conserva niente. `valore` vuoto toglie il campo.
    // 'sospeso': testo scritto e non ancora spedito, la chiusura della scheda lo aspetta; 'ce': c'è testo per questo frame?
    // 'partito': il messaggio è stato inviato e la pagina è già un'altra, o si scopre dopo; con `valore` solo se è ancora quel testo.
    // Con `attesa` { da, testo, mandato, tolto } lo dice la risposta del sito: riuscita lo toglie, un no lo rimette se `tolto`.
    TESTO_CAMPI: 'testo_campi',                     // { fase:'partito', pagina, firme, valore, attesa } → { ok } | { fase:'leggi' } → { ok, segui, campi:[{ firma, valore }] } | { fase:'scrivi', campi:[{ firma, valore }] } → { ok, segui, troppo } | { fase:'sospeso' } → { ok, segui } | { fase:'ce' } → { ok, ce }
    // Dalle Preferenze (solo Filo): quanti testi ci sono, quali, via uno (e il suo annullo) o tutti.
    TESTO_CAMPI_STATO: 'testo_campi_stato',         // {} → { ok, pagine, campi }
    TESTO_CAMPI_ELENCO: 'testo_campi_elenco',       // {} → { ok, pagine, campi, testi: [{ pagina, firma, valore, t }] }
    TESTO_CAMPI_TOGLI: 'testo_campi_togli',         // { pagina, firma } → { ok, tolto, pagine, campi }
    TESTO_CAMPI_RIMETTI: 'testo_campi_rimetti',     // { pagina, firma, valore } → { ok, rimesso, pagine, campi }
    TESTO_CAMPI_CANCELLA: 'testo_campi_cancella',   // {} → { ok, pagine, campi }

    // === Il menu che un sito si disegna da sé (#975, src/preload/menu-del-sito.js) ===
    // Aperti ai siti di proposito: li manda il content script dal menu di Filo, e il sito lo ricava il main dal
    // frame che parla, mai dal messaggio. Da una superficie di Filo (Preferenze, l'avviso della proposta) `sito`
    // dice quale.
    MENU_DEL_SITO_SCELTO: 'menu_del_sito_scelto',   // (sito) {} → { ok, proposto }: «Menu di <sito>» ha aperto il suo menu
    MENU_DEL_SITO_IMPOSTA: 'menu_del_sito_imposta', // { attivo, sito? (solo da Filo), avvisa? } → { ok, sito, siti }
    ICONA_DEL_SITO: 'icona_del_sito',               // (sito) {} → { ok, icona: data:image/… } l'icona della scheda, per il menu a icone (#2555)
    // Filo spento o riacceso su un sito dal tasto destro (#843): da un sito vale per la sua scheda, che ricava il main.
    FILO_SPENTO_IMPOSTA: 'filo_spento_imposta', // { spento, siti? (solo da Filo), avvisa? } → { ok, sito, siti, cambiati }
    // Le eccezioni per sito (#1813): da un sito valgono per la sua scheda, che ricava il main; da Filo `tabId` o `url`.
    ECCEZIONE_SITO: 'eccezione_sito', // { chi: pubblicita|popup|bloccati|riquadro|bloccoSiti, dentro, tabId?, url?, voce? (solo da Filo), avvisa? } → { ok, sito, cambiata }
    ECCEZIONI_SITO_STATO: 'eccezioni_sito_stato', // { tabId? (solo da Filo) } → { web, sito, pubblicita, bloccato, bloccabile }
    RIQUADRO_NASCONDI: 'riquadro_nascondi', // (sito) { selettore, nota } | { incorporato: true } (da un riquadro incorporato) → { ok } il riquadro sotto il tasto destro, ricordato per il sito
    RIQUADRO_NEL_PUNTO: 'riquadro_nel_punto', // (main → pagina) { x, y } nasconde il riquadro incorporato in quel punto della pagina
    STRUMENTI_ISPEZIONA: 'strumenti_ispeziona', // (sito) {} → { ok } apre gli strumenti per sviluppatori sull'elemento sotto il tasto destro (#981)
    RIQUADRI_PER_TESTO: 'riquadri_per_testo', // (pagina) {} → { regole: [{ selettore, nota }] }; (main → pagina) { regole } quando cambiano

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
    // #533 — cosa ogni richiesta che ha letto testo di altri poteva fare (pagina Sicurezza). Solo pagine filo://.
    // Risposta: { ok, compiti: [riassunto di SN_PERIMETRO], totale }
    FILO_COMPITI_RECENTI: 'filo_compiti_recenti',
    // Toglie il registro su disco; i compiti in corso restano a decidere. Risposta: { ok }
    FILO_COMPITI_SVUOTA: 'filo_compiti_svuota',
    // Broadcast alle pagine filo:// quando il registro cambia: chi lo mostra lo rilegge.
    FILO_COMPITI_AGGIORNATI: 'filo_compiti_aggiornati',

    // === Filo dashboard ===
    // Filo Chat: invio messaggio utente all'agente conversazionale
    // { userMessage, threadHistory: [{role, text, actions?}] }
    // Risposta: { ok, text, actions: [...], model, costEur }
    // Solo dalle pagine di Filo: la risposta porta quello che Filo ha letto (pagine, documenti, comandi).
    FILO_CHAT: 'filo_chat',
    // La bozza nel campo della home, a ogni pausa (#3271): { testo } si prepara la risposta della corsia veloce, vuoto la
    // butta. Niente si esegue o si archivia prima di FILO_CHAT con lo stesso testo. Solo pagine di Filo. → { ok, pronta }
    FILO_BOZZA: 'filo_bozza',
    // Ferma il turno di chat in corso (#578): { reqId } è il `reasoningReqId` del turno. Solo pagine di Filo, e solo
    // la scheda che l'ha avviato. Le azioni già partite finiscono, nessuna nuova parte. → { ok, fermato }
    FILO_CHAT_STOP: 'filo_chat_stop',
    // Un seguito scritto mentre il turno lavora (#1296): { reqId, id, testo } lo affida al turno, che lo legge al passo
    // dopo → { ok, accolto }; { reqId, id, togli: true } lo ritira se il modello non l'ha ancora letto → { ok, tolto, letto }.
    // Solo pagine di Filo, solo la scheda del turno.
    FILO_CHAT_SEGUITO: 'filo_chat_seguito',
    // La home ricaricata mentre Filo lavora (#1700.1). { chatId } → { ok, turno: { reqId, richiesta } | null, arrivata }:
    // il turno di questa scheda che la pagina di prima ha lasciato, o se la sua risposta è già nella conversazione.
    // { reqId } → rimanda la diretta dall'inizio e risponde come FILO_CHAT. Solo pagine di Filo, solo la scheda del turno.
    FILO_CHAT_RIAGGANCIA: 'filo_chat_riaggancia',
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
    SISTEMA_WIFI_PASSWORD: 'sistema_wifi_password',
    // cornice → main (#2398): il pulsante del toast di un dispositivo Bluetooth acceso. { id, fai: 'collega'|'annulla' }
    // → { ok }. `id` è una proposta fatta dal main in questa sessione: indirizzi e nomi non arrivano da chi chiede.
    BLUETOOTH_ACCESO: 'bluetooth_acceso',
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
    // === Archivio delle chat con Filo (#525) ===
    // Ogni chat si salva per intero, turno per turno, mentre la si fa (il
    // salvataggio lo fa il main dentro FILO_CHAT, che riceve `chatId`). Questi
    // messaggi servono a CONSULTARLO: la pagina Cronologia e l'agente stesso.
    // Sono conversazioni private dell'utente: rispondono solo alle pagine
    // filo://, mai ai content script dei siti.
    // Elenco senza i messaggi (titolo, date, tipo, estratto). Risposta: { ok, chats }
    FILO_CHATS_LIST: 'filo_chats_list',
    // Una chat INTERA, per riaprirla e continuare a scrivere. { id } → { ok, chat }
    FILO_CHAT_GET: 'filo_chat_get',
    // Chiusura di una chat (ritorno alla home, chat nuova, chiusura dell'app):
    // fissa la data di chiusura e fa partire la classificazione (titolo +
    // conversazione/comando). `fine`: chiusa apposta dall'utente, una scheda nuova non la continua. { id, fine? } → { ok }
    FILO_CHAT_CLOSE: 'filo_chat_close',
    // Cancellazione manuale di una chat, dopo la conferma. { id } → { ok, chats }
    FILO_CHAT_DELETE: 'filo_chat_delete',
    // #1295 — nascondere una chat (si disfa) o rimetterla nel filo. { id, nascosta: bool } → { ok }
    FILO_CHAT_NASCONDI: 'filo_chat_nascondi',
    // Ricerca per testo dentro tutte le chat. { query, kind?, limit? }
    // Risposta: { ok, chats } (voci d'elenco, con il frammento che combacia).
    FILO_CHATS_SEARCH: 'filo_chats_search',
    // ANNUNCIO (dal main a tutte le schede): l'elenco delle chat è cambiato —
    // una si è chiusa e ha preso titolo e tipo, oppure è stata cancellata.
    // La Cronologia aperta si riallinea invece di restare ferma a com'era
    // quando l'hanno aperta. Con `cancellata: <id>` dice anche QUALE è stata
    // cancellata: la scheda che quella conversazione la sta ancora vivendo
    // smette di scriverci dentro, invece di farla rinascere al messaggio dopo.
    // `nascosta: <id>` e `rimessa: <id>` (#1295): la home la toglie dalla vista o la rimette al suo posto.
    FILO_CHATS_UPDATED: 'filo_chats_updated',
    // #866 — le pagine visitate che il filo ricorda, dalla pagina Sicurezza. Solo pagine filo://: è la cronologia
    // dell'utente. { periodo: 'ultima_ora'|'oggi'|'tutto' } → { ok, n, schede } (pagine visitate e schede chiuse, #866.1).
    FILO_PAGINE_CONTA: 'filo_pagine_conta',
    FILO_PAGINE_CANCELLA: 'filo_pagine_cancella',
    // #825.1 — «Svuota la cache» della pagina Sicurezza: solo la cache di navigazione, mai cookie o accessi. → { ok }
    CACHE_SVUOTA: 'cache_svuota',
    // #974 — le conversazioni dell'Editor, dei Mazzi e dell'Aiuto entrano nel filo come righe ripiegate.
    // Un messaggio appena mostrato nella chat di un'app: { app, rif, soggetto, dove?, messaggi: [{ role, text }] }.
    // Anche dai siti, ma solo l'Aiuto: lì app, soggetto (il sito) e `dove` li decide il main dall'indirizzo di chi manda.
    FILO_CONVERSAZIONE_APP: 'filo_conversazione_app',
    // L'app ha cancellato la sua conversazione: via anche dal filo. { app, rif } o { app, prefisso }. Solo filo://.
    FILO_CONVERSAZIONE_APP_DIMENTICA: 'filo_conversazione_app_dimentica',
    // Il documento dell'app ha cambiato nome: le sue righe lo seguono. { app, rif | prefisso, soggetto }. Solo filo://.
    FILO_CONVERSAZIONE_APP_RINOMINA: 'filo_conversazione_app_rinomina',
    // Le righe che la home mostra: { chat? } → { ok, righe }. Solo filo://.
    FILO_RIGHE_APP: 'filo_righe_app',
    // ANNUNCIO (main → pagine di Filo, senza dati): le righe sono cambiate, chi le mostra le richiede.
    FILO_RIGHE_APP_CAMBIATE: 'filo_righe_app_cambiate',
    // #869 — la home è la coda del filo. Solo filo://: è la cronologia dell'utente.
    // { prima?, fino?, dopo?, quanti? } → { ok, elementi, inizio, ultimo, chatCorrente? } (src/shared/filoCoda.js).
    FILO_CODA: 'filo_coda',
    // La conversazione che la home continua adesso, la stessa per ogni scheda (#869.2): {} → { ok, id }. Solo filo://.
    FILO_CHAT_CORRENTE: 'filo_chat_corrente',
    // Cercare nel filo senza passare dal modello: { q } → { ok, messaggi, pagine, termini, tanti }.
    FILO_CERCA: 'filo_cerca',
    // Togliere dal filo pagine visitate, per id: { ids } → { ok, tolte }. Con { url }: ogni visita di quell'indirizzo
    // e le sue schede chiuse (dalla ricerca, dove una pagina è un indirizzo).
    FILO_CODA_TOGLI_PAGINE: 'filo_coda_togli_pagine',
    // ANNUNCIO (main → pagine di Filo, senza dati): pagine entrate, rititolate o tolte dal filo, da qualunque strada; chi
    // le mostra le rilegge.
    FILO_PAGINE_CAMBIATE: 'filo_pagine_cambiate',
    // ANNUNCIO (main → schede): Filo ha scritto di sua iniziativa. { chat, i, ts, testo, fuso }.
    FILO_PARLA: 'filo_parla',
    // ANNUNCIO (main → pagine di Filo): la conversazione di una scheda osservata ha un turno o una riga nuova (#2876).
    // { chat }; la home rilegge la coda del filo.
    OSSERVA_AGGIORNATA: 'osserva_aggiornata',
    // Una riga scritta in chat senza passare da un modello: la risposta a un
    // comando con lo slash (l'elenco dei comandi, la conferma di un timer, il
    // resoconto del riordino), il comando di terminale che l'utente ha digitato
    // e l'esito che la shell gli ha risposto. L'utente le legge sullo schermo,
    // dentro quella conversazione, quindi le deve ritrovare rileggendola.
    // `role` dice chi l'ha scritta ('filo', il valore di serie, oppure 'user'
    // per il comando digitato). { id, text, role? } → { ok }
    FILO_CHAT_NOTE: 'filo_chat_note',
    // Titolo e tipo scelti a mano dall'utente, dal menu del tasto destro in
    // Cronologia: il titolo generato può essere sbagliato, e una discussione
    // può essere finita fra i comandi. Quello che sceglie l'utente vince e non
    // viene più riscritto dal classificatore. { id, title?, kind? } → { ok, chats }
    FILO_CHAT_UPDATE: 'filo_chat_update',
    // Porta l'utente alla scheda dove una conversazione è ANCORA APERTA, invece
    // di aprirgliene una seconda copia. { id } → { ok, portato }
    FILO_CHAT_FOCUS: 'filo_chat_focus',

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
    // manda il cambio, non la disposizione intera. CAMBIATE va alle pagine di Filo quando la disposizione cambia.
    CARTE_HOME_GET: 'carte_home_get',             // {} → { ok, layout }
    CARTE_HOME_MODIFICA: 'carte_home_modifica',   // { mossa } → { ok, layout } | { ok:false, error, layout }
    CARTE_HOME_CAMBIATE: 'carte_home_cambiate',   // broadcast { layout, tornate? } ; tornate: { tipo, prima } di una mossa chiesta a parole su tutta la disposizione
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
    // I compiti ricorrenti (#3452), solo pagine filo://. `cosa` e i suoi campi: handlers/compitiRicorrenti.js.
    COMPITI_RICORRENTI: 'compiti_ricorrenti',
    COMPITI_RICORRENTI_CAMBIATI: 'compiti_ricorrenti_cambiati', // broadcast {}
    // Una ricerca o un comando della barra della home, com'è andato: entra nel filo di chi l'ha scritto, mai nei contatori.
    // `chat`: la conversazione in cui un comando sconosciuto è partito come messaggio.
    FILO_BARRA: 'filo_barra',                     // { testo, dove: 'filo' | 'comando', risultati, chat? } → { ok }
    // I lavori lunghi in corso (una risposta di Filo, un comando del terminale): la home li mostra a sinistra.
    LAVORI_IN_CORSO: 'lavori_in_corso',           // {} → { ok, lavori: [{ id, tipo, chat, testo, iniziato }] }
    LAVORI_CAMBIATI: 'lavori_cambiati',           // broadcast { lavori }
    // I file del computer nella vista codice dell'Editor (#1435), solo da filo://editor/: aprire (il primo nella scheda
    // che chiede se `qui`), leggere e riscrivere quelli dell'elenco. Regole: src/main/services/fileCodice.js.
    CODICE_SCEGLI: 'codice_scegli',               // { qui } → { ok, primo, aperti, errori: [{ motivo, nome, frase }] }
    CODICE_APRI_PERCORSI: 'codice_apri_percorsi', // { percorsi, qui } → come CODICE_SCEGLI
    CODICE_LEGGI: 'codice_leggi',                 // { id } → { ok, nome, percorso, testo, formato, mtimeMs } | { ok: false, motivo }
    // `mtimeMs`: il file com'era letto. `altra`: sul disco era cambiato, e quella è la versione che lo tiene.
    CODICE_SCRIVI: 'codice_scrivi',               // { id, testo, formato, mtimeMs } → { ok, mtimeMs, formato, altra? } | { ok: false, motivo }
    // Il file com'era prima che Filo lo scrivesse, e le versioni di mezzo (originaliFile.js).
    CODICE_ORIGINALE: 'codice_originale',         // { id } → { ok, originale: { quando, testo } | null, versioni: [{ id, quando, byte, come }] }
    CODICE_VERSIONE: 'codice_versione',           // { id, versione } → { ok, testo }
    CODICE_DIMENTICA: 'codice_dimentica',         // { id } → { ok }: via originale e versioni, il file resta
    CODICE_SALVA_COPIA: 'codice_salva_copia',     // { id, testo, formato, nome?, segui? } | { id, originale: true } → { ok, nome } | { annullato }; `segui`: anche l'`id` della copia
    CODICE_APRI_VICINO: 'codice_apri_vicino',     // { id, relativo } → { ok }: un file nominato da quello aperto, da un clic
    CODICE_APRI_FUORI: 'codice_apri_fuori',       // { id } → { ok }: col programma del sistema, mai un tipo che si esegue
    CODICE_TRASCINA: 'codice_trascina',           // { id } → { ok }: il file sotto il puntatore, verso un sito o una cartella
    SCHEDA_FILE: 'scheda_file',                   // barra → { tabId, cosa: 'cartella' | 'percorso' | 'codice' } → { ok }: il file di una scheda
    CODICE_SEGRETI_DETTI: 'codice_segreti_detti', // { parole } → { ok, segreti: [valore] }: quelli che il modello non vede
    CODICE_RISERVATI: 'codice_riservati',         // { testo } → { ok, tratti: [[inizio, fine]] }: dove il cancello dei modelli toglie
    CODICE_STATO: 'codice_stato',                // { id } → { ok, mtimeMs, byte } | { ok: false, motivo }
    CODICE_ELENCO: 'codice_elenco',               // {} → { ok, file: [{ id, nome, percorso, apertoAlle }] }
    CODICE_TOGLI: 'codice_togli',                 // { id } → { ok, voce }: esce dall'elenco, il file resta sul disco
    CODICE_RIMETTI: 'codice_rimetti',             // { voce } → { ok }: l'«Annulla» del togli
    CODICE_MOSTRA_NELLA_CARTELLA: 'codice_mostra_nella_cartella', // { id } → { ok }
    // Il lettore dei fogli di calcolo (#3495), solo da filo://foglio/ e solo per i file del suo elenco (services/fogli.js).
    FOGLIO_LEGGI: 'foglio_leggi',                 // { id } → { ok, nome, percorso, mtimeMs, vista, diTesto, dati | testo } | { ok: false, motivo }
    FOGLIO_STATO: 'foglio_stato',                 // { id } → { ok, mtimeMs } | { ok: false, motivo }
    FOGLIO_TIENI_VISTA: 'foglio_tieni_vista',     // { id, vista } → { ok }: filtri, ordine e punto, per la prossima apertura
    FOGLIO_COL_PROGRAMMA: 'foglio_col_programma', // { id } → { ok, detto? } | { ok: false, motivo, frase }
    FOGLIO_NELLA_CARTELLA: 'foglio_nella_cartella', // { id } → { ok }
    FOGLIO_COME_TESTO: 'foglio_come_testo',       // { id } → { ok }: un CSV nella vista codice dell'Editor
    // Un archivio o un file che Filo non mostra, aperto in filo://contenuto (#3496): solo da quella pagina, che nomina il
    // file col suo id. Un esito { ok: false } porta `frase`; `chiede` ({ titolo, testo, parti, okLabel }) vuole un sì, e
    // si rimanda con `confermato`: l'elenco dei `chiede` già accettati. Regole: services/archivi/contenuto.js, estrazione.js.
    CONTENUTO_STATO: 'contenuto_stato',           // { id, password? } → { ok, tipo: 'archivio' | 'password' | 'file', … }
    CONTENUTO_APRI: 'contenuto_apri',             // { id, nome, programma?, daFilo?, confermato? } → { ok, vai?, copia? }. `daFilo`: lo chiede il modello
    CONTENUTO_APRI_COSI: 'contenuto_apri_cosi',   // { id, daFilo?, confermato? } → il file della pagina col suo programma
    CONTENUTO_ESTRAI: 'contenuto_estrai',         // { id, nomi?, scegli?, dove?, confermato? } → { ok, nome, file, gettone, … }
    CONTENUTO_FERMA: 'contenuto_ferma',           // { id } → { ok }
    CONTENUTO_ANNULLA: 'contenuto_annulla',       // { id, gettone } → { ok, tolti, rimasti }
    CONTENUTO_AVANZA: 'contenuto_avanza',         // { id } → { ok, lavoro: { fatti, totale } | null, testi: { letti, totale, finito } | null, mancano, perche }
    CONTENUTO_PREPARA: 'contenuto_prepara',       // { id, nomi | intero } → { ok, gettone }: le copie per il trascinamento
    CONTENUTO_TRASCINA: 'contenuto_trascina',     // { id, gettone } → { ok }
    CONTENUTO_COPIA: 'contenuto_copia',           // { id, nomi } → { ok }: i file negli appunti
    CONTENUTO_CERCA: 'contenuto_cerca',           // { id, testo } → { ok, file: [{ nome, brano }], testi, mancano: { [motivo]: { quanti, nomi } }, perche }: dentro i testi letti
    CONTENUTO_TESTI: 'contenuto_testi',           // { id, max } → { ok, testo, letti, totale, nonLetti, finito, tagliato }: ciò che legge l'Aiuto
    CONTENUTO_POSTO: 'contenuto_posto',           // { id, posto } → { ok }: dove si era, per ritrovarlo
    CONTENUTO_MOSTRA: 'contenuto_mostra',         // { id, estratto? } → { ok }: nella cartella del sistema
    // I documenti dell'Editor dal più recente, per la sua carta nella home. Solo pagine filo://.
    EDITOR_RECENTI: 'editor_recenti',            // {} → { ok, totale, file: [{ id, titolo, modificato }] }
    EDITOR_DOCUMENTI_CAMBIATI: 'editor_documenti_cambiati', // broadcast {}: la collezione è cambiata, si rilegge
    // L'Editor che nasce dal campo della home (#2389): la bozza passa dal main, che prepara l'editor sotto la home e lo
    // porta davanti quando ha disegnato. Regia: src/main/services/editorDalCampo.js.
    EDITOR_DAL_CAMPO: 'editor_dal_campo',         // home → { testo, sfondo, velo: ms } → { ok, id }
    EDITOR_BOZZA: 'editor_bozza',                 // editor → { id } → { ok, testo } (una volta sola)
    EDITOR_BOZZA_PRONTA: 'editor_bozza_pronta',   // editor → { id, geometria }: ha disegnato il documento
    EDITOR_ARRIVO: 'editor_arrivo',               // main → home { id, geometria }: dove finisce il velo; { id, davanti }: com'è finita
    EDITOR_VELO_PRONTO: 'editor_velo_pronto',     // home → { id }: il velo è arrivato, l'editor può venire davanti
    EDITOR_BOZZA_RESA: 'editor_bozza_resa',       // main → home { id, testo }: l'editor non l'ha presa, torna nel campo
    EDITOR_RIENTRO: 'editor_rientro',             // main → home { daEditor }: la home torna davanti
    // L'utente ha confermato (popup livello 2 / digitato "conferma" livello 3)
    // un'azione di Filo rimasta in sospeso: ora va eseguita davvero. { action }
    FILO_CONFIRM_ACTION: 'filo_confirm_action',
    // L'utente ha detto no alla stessa conferma: non parte niente, lo contano solo i contatori (#1461). { action }
    FILO_CONFIRM_RIFIUTATA: 'filo_confirm_rifiutata',
    // ANNUNCIO (main → pagine di Filo): una conferma ha avuto risposta in una home, e le altre che ne mostrano il bottone
    // si aggiornano (#1685.2). { chat, pagina, voci } con com'è andata, o { alla, pagina, inCorso } appena il sì è preso.
    FILO_CONFERMA_RISPOSTA: 'filo_conferma_risposta',
    // Le miniature di quello che una segnalazione della chat allegherebbe (#1668), prese dalla conversazione. Solo
    // pagine filo://. { action, chatId } → { allegati: [{ id, tipo, nome, anteprima?, problema? }], scartati, limiti }
    FILO_FEEDBACK_ALLEGATI: 'filo_feedback_allegati',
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

    // Primo dispatch (non ancora confermato) di UNA singola azione di Filo,
    // usato dall'agente "Aiuto" (sidebar) per attivare le azioni tipizzate di
    // Filo — es. inviare un feedback — passando dallo stesso registro dei
    // livelli di sicurezza della chat dashboard. Torna { executed, kept,
    // needsConfirm, describe }: se needsConfirm il client mostra il popup di
    // conferma e poi rimanda l'azione via FILO_CONFIRM_ACTION. { action }
    // `rifiuto` = da «Segnala» sotto un rifiuto, con `chatId` se la conversazione è della home.
    // Da un sito visitato (con FILO_CONFIRM_ACTION) torna senza `output`: quello che l'azione ha letto resta a Filo.
    FILO_RUN_ACTION: 'filo_run_action',
    // #530 — l'agente "Aiuto" chiede se una sua azione sulla pagina (copia, cerca,
    // condividi) parte, chiede o no. { costo, campo } → { risposta, digita, perche, no? }.
    FILO_DECIDI_PAGINA: 'filo_decidi_pagina',
    // #530 — l'Aiuto si è aperto: comincia una conversazione nuova, che non ha ancora letto niente. {}
    FILO_AIUTO_NUOVO: 'filo_aiuto_nuovo',
    // #1840 — nell'Aiuto è entrato un testo incollato o trascinato, o un'immagine: la conversazione ha letto. { immagini? }
    FILO_AIUTO_TESTO_DI_ALTRI: 'filo_aiuto_testo_di_altri',

    // #810 — un indirizzo web proposto da un modello in una pagina di Filo si apre solo dopo la porta delle
    // uscite. { url, parole } → { aperto, frase }
    FILO_APRI_PROPOSTA: 'filo_apri_proposta',
    // #810 — un collegamento scritto da un modello nelle superfici di Filo dentro una pagina web (assistente di pagina,
    // Spiega, richiesta rapida) lo apre il main dopo la porta delle uscite. Aperto ai content script: non dà più di un
    // window.open. { url, parole, sfondo } → { aperto, frase, avvisato }
    APRI_COLLEGAMENTO_FILO: 'apri_collegamento_filo',
    // #810 — main → pagina di Filo: un indirizzo che la pagina ha chiesto di aprire (menu, link) è stato fermato
    // dalla porta delle uscite. { frase }
    USCITA_FERMATA: 'uscita_fermata',
    // #810 — il testo che l'assistente di pagina vuole scrivere in un campo passa dalla porta delle uscite.
    // { testo, parole } → { blocca, frase }
    CONTROLLA_CAMPO: 'controlla_campo',

    // Azione di PAGINA invocata dal menu dentro un riquadro: il main la rilancia nel frame
    // principale. ORIGINE senza gate di proposito: resta nella STESSA scheda, voce già lì.
    RUN_IN_TOP_FRAME: 'run_in_top_frame',

    // La traduzione passa parola ai riquadri incorporati: passa dal main perché è l'unico a
    // conoscere l'albero dei frame — una postMessage la saprebbe scrivere anche il sito.
    TRANSLATE_FRAMES: 'translate_frames',
    // Il riquadro riferisce a chi lo ospita: `ack` che si è fatto vivo, `end` quanto è rimasto
    // in lingua originale. Senza, l'avviso finale non saprebbe se una parte è rimasta fuori. `aperta`: lì dentro l'utente
    // ha aperto una sezione, e la pagina indice un altro giro (#1290.5). Fuori da un giro, `nuovo` e `fatto`: il sito ha
    // scritto altro testo lì dentro, e non ce n'è più; lì `runId` è la chiave del riquadro.
    FRAME_TRANSLATE_DONE: 'frame_translate_done',

    // Da background -> content (broadcast)
    SETTINGS_UPDATED: 'settings_updated',
    SHORTCUT_TRIGGERED: 'shortcut_triggered',     // { command }
    // Risposta della pagina a una scorciatoia consegnata con ricevuta: se non l'ha presa, la fa il main (#839). { ricevuta, presa }
    SHORTCUT_RECEIPT: 'shortcut_receipt',
    // Contropartita di RUN_IN_TOP_FRAME: arriva SOLO al frame principale della
    // scheda e gli fa eseguire l'azione di pagina chiesta da un riquadro. { iconId }
    TOP_FRAME_COMMAND: 'top_frame_command',
    // Un altro frame della stessa scheda ha aperto il suo menu: chiudi il tuo. Gli eventi del
    // mouse non attraversano il confine di un iframe, e i due resterebbero aperti insieme.
    CLOSE_OTHER_MENUS: 'close_other_menus',
    // Contropartita di TRANSLATE_FRAMES: arriva a ogni riquadro della scheda e
    // gli fa tradurre (o riportare all'originale) se stesso. { mode, runId, daSola }
    FRAME_TRANSLATE: 'frame_translate',
    // Contropartita di FRAME_TRANSLATE_DONE: arriva al SOLO frame principale e
    // gli porta il resoconto di un riquadro. { runId, phase, frames, n, caricato, applied, left }
    FRAME_TRANSLATE_REPORT: 'frame_translate_report',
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
    // Broadcast da background -> content: una lettura ad alta voce è attiva
    // (in QUALCHE scheda) oppure no. Ogni scheda usa questo flag per mostrare
    // "Interrompi lettura" nel menu anche se non è lei a leggere. { active: bool }
    TTS_GLOBAL_READING: 'tts_global_reading',
    // Broadcast da background -> content: ferma la tua lettura locale, se ne hai
    // una. Inviato a tutte le schede quando una di esse chiede lo stop globale.
    TTS_STOP: 'tts_stop',
    // Main -> la sola pagina della chat che l'ha chiesto (#1619): leggi questa frase con questa voce. { testo, voce, sistema }
    TTS_PROVA: 'tts_prova',

    // Canale red-team: ponte verso le Cloud Function di filo-security, invocate dal main col
    // Firebase ID token dell'utente. SUBMIT: { attackText, description } → { status, … }
    REDTEAM_SUBMIT: 'redteam_submit',
    // REDTEAM_STATE: stato gamification dell'utente per la tab Statistiche.
    // { } → { signedIn, verified, isOwner, handle?, milestones?, recentAttempts?, … }
    REDTEAM_STATE: 'redteam_state',
    // REDTEAM_ATTEMPT: un tentativo (polling della rivelazione live). { attemptId } →
    // { attempt:{ title, verdicts, score, isValidAttack, status } } | { hidden } | { notFound }
    REDTEAM_ATTEMPT: 'redteam_attempt',
    // REDTEAM_LEADERBOARD: classifica (tutti i loggati). { } →
    //   { entries:[{ handle, leaderboardScore, bestPerJudge, totalAttempts, milestones }] }.
    REDTEAM_LEADERBOARD: 'redteam_leaderboard',
    // REDTEAM_REDEEM: riscatta un codice monouso. { code, handle } → { status:'ok', handle } |
    // { status:'invalid_code'|'code_used'|'invalid_handle'|'handle_taken'|'already_verified' }
    REDTEAM_REDEEM: 'redteam_redeem',
    // REDTEAM_GEN_CODES: genera codici monouso (SOLO owner). { count } →
    //   { ok, codes:[..] } | { ok:false, error }.
    REDTEAM_GEN_CODES: 'redteam_gen_codes',
    // REDTEAM_LIST_CODES: elenca i codici esistenti (SOLO owner). { } →
    //   { ok, codes:[{ code, used, usedAt?, createdAt?, handle? }] } | { ok:false, error }.
    REDTEAM_LIST_CODES: 'redteam_list_codes',
    // REDTEAM_REVOKE_CODE: revoca un codice ancora libero (SOLO owner). { code } →
    //   { ok } | { ok:false, status:'invalid_code'|'code_used', error? }.
    REDTEAM_REVOKE_CODE: 'redteam_revoke_code',
    // In pausa (#896) gli handler qui sopra rispondono { status:'paused', paused:true, error } (invio, riscatto)
    // o { paused:true, error, … } (stato, tentativo, classifica) a chi non vede il Red Team.
    // REDTEAM_VISIBILITY: { attendi? } → { ok, visible, verificato } (a un sito) | { …, owner, openToAll, letto }.
    // `verificato`: chi lo usa ha riscattato un codice (#991), e decide la voce «Invia attacco» del tasto destro.
    REDTEAM_VISIBILITY: 'redteam_visibility',
    // Broadcast main → pagine di Filo: { visible } quando cambia.
    REDTEAM_VISIBILITY_CHANGED: 'redteam_visibility_changed',
    // Broadcast main → tutte le schede, senza dati: la voce «Invia attacco» va richiesta di nuovo (codice riscattato,
    // Red Team riaperto o in pausa). Chi riceve rifà REDTEAM_VISIBILITY.
    REDTEAM_VERIFICATO_CHANGED: 'redteam_verificato_changed',
    // L'interruttore «Red Team aperto a tutti» di Gestione (SOLO owner, solo da Filo).
    //   GET { } → { ok, openToAll, letto } · SET { openToAll } → { ok, openToAll } | { ok:false, error }.
    REDTEAM_OPEN_GET: 'redteam_open_get',
    REDTEAM_OPEN_SET: 'redteam_open_set',
    // I tetti dell'invio di Gestione (#2296, SOLO owner, solo da Filo): { } legge, { perUserDay?, globalDay? } scrive.
    //   → { ok, perUserDay, globalDay, regole, maxAttackChars, chiamate:[{ model, prompt, completion }] } | { ok:false, error }.
    REDTEAM_LIMITI: 'redteam_limiti',

    // Bacheca e Deck builder dei Mazzi in pausa per chi non è owner (#1592), `nome` 'bacheca' | 'mazzi'.
    // IN_PAUSA_STATO (solo da Filo): { attendi? } → { ok, bacheca: stato, mazzi: stato },
    //   stato = { visible, owner, openToAll, letto }. `attendi` aspetta la prima lettura dell'interruttore.
    IN_PAUSA_STATO: 'in_pausa_stato',
    // Broadcast main → shell e pagine di Filo: { nome, visible } quando cambia chi la vede.
    IN_PAUSA_CAMBIATO: 'in_pausa_cambiato',
    // Gli interruttori di Gestione (SOLO owner, solo da Filo).
    //   GET { nome } → { ok, openToAll, letto } · SET { nome, openToAll } → { ok, openToAll } | { ok:false, error }.
    IN_PAUSA_GET: 'in_pausa_get',
    IN_PAUSA_SET: 'in_pausa_set',
    // Broadcast main → pagine di Filo: { scheda } dopo un'impostazione di Gestione cambiata dalla chat (#2249).
    GESTIONE_CAMBIATA: 'gestione_cambiata',
    // Le versioni di Filo ritirate (#2120, SOLO owner, solo da Filo).
    //   GET { } → { ok, ritirate:[v], pubblicate:[v]|null } · SET { versione, ritirata } → { ok, versione, ritirate, ultima }
    //   (`ultima`: è l'ultima pubblicata) | { ok:false, error }.
    VERSIONI_RITIRATE_GET: 'versioni_ritirate_get',
    VERSIONI_RITIRATE_SET: 'versioni_ritirate_set',
  };

  // Port-based streaming
  const PORTS = {
    AI_STREAM: 'ai_stream',
  };

  global.SN_MSG = { MSG, PORTS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
