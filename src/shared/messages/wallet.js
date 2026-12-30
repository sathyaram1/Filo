// I messaggi di costi, limite settimanale e chiave personale, inviti e manopole dell'owner compresi.
// Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.wallet = {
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
    // WALLET_OWNER_INVITES: genera codici d'invito dell'owner. { count } → { ok, codes }
    WALLET_OWNER_INVITES: 'wallet_owner_invites',
    // WALLET_OWNER_KNOBS_SET (#3148 § 8): scrive le manopole in config/credits (nomi e limiti in
    //   src/shared/manopoleLimite.js; un valore fuori regola si rifiuta col motivo PRIMA di scrivere), poi le applica.
    //   { patch } → { ok, knobs, applicate: { ok, at, somma, errori } | { ok:false } } | { ok:false, error }
    WALLET_OWNER_KNOBS_SET: 'wallet_owner_knobs_set',
    // WALLET_OWNER_USER_DETAIL: la riga di UNA persona, come in WALLET_OWNER_OVERVIEW.
    //   { pseudonym } → { ok, detail } (detail.found false se lo pseudonimo non ha più un posto).
    WALLET_OWNER_USER_DETAIL: 'wallet_owner_user_detail',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
