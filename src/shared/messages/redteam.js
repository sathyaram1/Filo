// I messaggi del Red Team. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.redteam = {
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
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
