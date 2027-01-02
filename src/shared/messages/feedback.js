// I messaggi delle segnalazioni: invio, bacheca, le mie, e la lettura che ne fa la Gestione. Impostazioni e strumenti
// dell'owner stanno in gestione.js. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.feedback = {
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
    // (#953). { id, text } → { ok, feedbackId } | { ok, inAttesa:true } (server in manutenzione, #2825: parte da sola)
    // | { ok:false, code?, error }.
    BOARD_REOPEN: 'board_reopen',
    // Gli «Ancora rotto?» che aspettano la fine della manutenzione. { ritira?:id } → { ok, voci:[{ id, testo }], ritirata? }
    BOARD_REOPEN_IN_ATTESA: 'board_reopen_in_attesa',
    // Broadcast alle pagine di Filo: { id, ok, testo, code?, errore? } | { id, ritirata:true }
    BOARD_REOPEN_FINITA: 'board_reopen_finita',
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

    // Invio feedback → Firestore/Storage. Passa dal main perché le CSP delle pagine ospiti
    // bloccano i fetch diretti dal preload.
    SUBMIT_FEEDBACK: 'submit_feedback',           // { payload, rileggi?, senzaRiquadro? } — con rileggi passa da L0 (#1403); senzaRiquadro: { mancano, totale } (#1664.2)
    // Broadcast { testo } al solo sito dove è stato scritto: il riquadro aperto altrove che lo mostra si svuota (#1681.1).
    FEEDBACK_BOZZA_PARTITA: 'feedback_bozza_partita',
    FEEDBACK_DIAGNOSI: 'feedback_diagnosi',       // → { versioni, errori, testo }: cosa parte col feedback (#2117)
    // L0 (#1403): la rilettura del testo parte mentre si scrive, così all'invio è già pronta. { testo }
    FEEDBACK_L0_ANTICIPA: 'feedback_l0_anticipa',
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
    // Il classificatore della ricerca fra i feedback (#1118), riservato a chi li gestisce. Il giro gira nel main:
    // { op:'start', query, candidates:[{id,title,text}] } → { ok, jobId, total } | { ok:false, code, error };
    // { op:'status', jobId } → { ok, done, total, hits:[{id,p}], finished, skipped, error, code };
    // { op:'stop', jobId } → { ok }.
    MANAGE_SEARCH_CLASSIFY: 'manage_search_classify',
    // Ri-valutazione owner dei feedback "non filtrati" (panel parziale): la
    // dashboard passa gli id dei feedback bianchi; il backend ri-esegue SOLO i
    // giudici mancanti e riscrive il pipeline. Owner-only.
    FEEDBACK_REEVALUATE: 'feedback_reevaluate',    // { feedbackIds:[...] } → { ok, reevaluated, results } | { ok:false, error }
    // Il segno di mittente pericoloso di chi ha mandato quel feedback (#922), dalla callable ownerSenderFlag.
    // `clear` toglie il segno solo con la frase della conferma, che la pagina manda dopo il sì dell'owner.
    // Solo pagine `filo://`, solo il proprietario.
    FEEDBACK_SENDER_FLAG: 'feedback_sender_flag', // { feedbackId, action:'read'|'clear', conferma? } → { ok, flagged, reason, flaggedAt, clearedAt } | { ok:false, error }
    // La chiave privata dei feedback (#1042): la finestra di scelta la apre il main, che legge il file e lo conserva
    // cifrato. Alla pagina arriva solo se c'è e da dove viene, mai la chiave. Solo la Gestione, solo il proprietario.
    FEEDBACK_CHIAVE_STATO: 'feedback_chiave_stato', // {} → { ok, presente, fonte:'ambiente'|'sviluppo'|'file'|null, salvabile }
    FEEDBACK_CHIAVE_CARICA: 'feedback_chiave_carica', // {} → { ok, fonte } | { ok:false, annullato:true } | { ok:false, error }
    FEEDBACK_CHIAVE_CAMBIATA: 'feedback_chiave_cambiata', // broadcast {} alle pagine di Filo dopo un carico riuscito
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
