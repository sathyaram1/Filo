// I messaggi dei mazzi di Magic (con Scryfall) e di Scacchissimi. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.giochi = {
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
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
