// I messaggi delle conversazioni: chat pura, chat con Filo, il loro archivio e la coda del filo, conferme e azioni.
// Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.chat = {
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
    // La home davanti all'utente prende anche il turno di una home chiusa (#4313); a una dietro torna { lasciato: true }.
    FILO_CHAT_RIAGGANCIA: 'filo_chat_riaggancia',
    // ANNUNCIO (main → pagine di Filo): la home di un turno è stata chiusa e il lavoro continua. { chat }; chi mostra
    // quella conversazione lo chiede con FILO_CHAT_RIAGGANCIA.
    FILO_TURNO_LASCIATO: 'filo_turno_lasciato',
    // === Archivio delle chat con Filo (#525) ===
    // Ogni chat si salva per intero, turno per turno, mentre la si fa (il
    // salvataggio lo fa il main dentro FILO_CHAT, che riceve `chatId`). Questi
    // messaggi servono a CONSULTARLO: la pagina Cronologia e l'agente stesso.
    // Sono conversazioni private dell'utente: rispondono solo alle pagine
    // filo://, mai ai content script dei siti.
    // Elenco senza i messaggi (titolo, date, tipo, estratto). Risposta: { ok, chats }
    FILO_CHATS_LIST: 'filo_chats_list',
    // Una chat INTERA, per riaprirla e continuare a scrivere. { id, riaperta? } → { ok, chat }. `riaperta`: la si continua
    // da questa home, e la sua scheda ne prende il titolo.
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

    // L'utente ha confermato (popup livello 2 / digitato "conferma" livello 3)
    // un'azione di Filo rimasta in sospeso: ora va eseguita davvero. { action }
    FILO_CONFIRM_ACTION: 'filo_confirm_action',
    // L'utente ha detto no alla stessa conferma: non parte niente, lo contano solo i contatori (#1461). { action }
    FILO_CONFIRM_RIFIUTATA: 'filo_confirm_rifiutata',
    // ANNUNCIO (main → pagine di Filo): una conferma ha avuto risposta in una home, e le altre che ne mostrano il bottone
    // si aggiornano (#1685.2). { chat, pagina, voci } con com'è andata, o { alla, pagina, inCorso } appena il sì è preso,
    // o { alla, lasciata } se la home del sì è stata chiusa mentre l'azione gira (#4313).
    FILO_CONFERMA_RISPOSTA: 'filo_conferma_risposta',
    // Le azioni confermate che girano adesso: {} → { ok, inCorso: [{ alla, lasciata }] }. { alla, pagina, reqId }: questa home,
    // se è davanti, prende il posto di quella chiusa → { ok, presa, esito? } ad azione finita, l'esito come FILO_CONFIRM_ACTION. Solo filo://.
    FILO_CONFERMA_RIPRENDI: 'filo_conferma_riprendi',
    // Le miniature di quello che una segnalazione della chat allegherebbe (#1668), prese dalla conversazione. Solo
    // pagine filo://. { action, chatId } → { allegati: [{ id, tipo, nome, anteprima?, problema? }], scartati, limiti }
    FILO_FEEDBACK_ALLEGATI: 'filo_feedback_allegati',

    // Primo dispatch (non ancora confermato) di UNA singola azione di Filo,
    // usato dall'agente "Aiuto" (sidebar) per attivare le azioni tipizzate di
    // Filo — es. inviare un feedback — passando dallo stesso registro dei
    // livelli di sicurezza della chat dashboard. Torna { executed, kept,
    // needsConfirm, describe }: se needsConfirm il client mostra il popup di
    // conferma e poi rimanda l'azione via FILO_CONFIRM_ACTION. { action }
    // `rifiuto` = da «Segnala» sotto un rifiuto, con `chatId` se la conversazione è della home.
    // Da un sito visitato (con FILO_CONFIRM_ACTION) torna senza `output`: quello che l'azione ha letto resta a Filo.
    FILO_RUN_ACTION: 'filo_run_action',
    // #530 — l'Aiuto si è aperto: comincia una conversazione nuova, che non ha ancora letto niente. {}
    FILO_AIUTO_NUOVO: 'filo_aiuto_nuovo',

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
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
