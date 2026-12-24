// La sola lettura vista dai client (#2825): dice se `config/manutenzione` è acceso e dà a tutti lo stesso errore.
// Non scrive e non decide cosa fare di ciò che l'utente ha scritto: lo tengono feedbackOutbox.js e rispostePendenti.js.
// Le regole pure (documento, frase, cosa vuol dire acceso) stanno in manutenzioneRegole.js, che ha anche il server.

(function (global) {
  'use strict';

  if (!global.SN_MANUTENZIONE_REGOLE && typeof require === 'function') require('./manutenzioneRegole.js');
  const { DOCUMENTO, MOTIVO, FRASE, senzaDatabase, statoDi } = global.SN_MANUTENZIONE_REGOLE;
  const ATTESA_MS = 5000;

  // Nell'app l'indirizzo lo dà main/services/firestoreDoc.js, che rispetta quello di prova; uno script che manda un
  // feedback fuori da Electron usa quello di feedback.js.
  let rest = null;
  function usa(r) { rest = r && r.base && r.chiave ? r : null; }
  function indirizzo() {
    const F = (global.SN_FEEDBACK && global.SN_FEEDBACK.rest) || {};
    const r = rest || { base: F.FIRESTORE_BASE, chiave: F.API_KEY };
    return r.base && r.chiave ? `${r.base}/${DOCUMENTO}?key=${r.chiave}` : '';
  }

  // Nel dubbio «no»: una lettura fallita è la rete, e la rete che manca ha già la sua strada.
  async function attiva() {
    const url = indirizzo();
    if (!url) return false;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (_) {} }, ATTESA_MS);
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
      if (res.ok) return statoDi(await res.json()).attivo;
      return senzaDatabase(res.status, await res.text().catch(() => ''));
    } catch (_) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  function errore() {
    return Object.assign(new Error(FRASE), { manutenzione: true, reason: MOTIVO });
  }

  // Vale per l'errore di qui e per quello delle callable, che porta il motivo o almeno la frase del server.
  function eManutenzione(e) {
    if (!e) return false;
    return e.manutenzione === true || e.reason === MOTIVO || String(e.message || '').includes(FRASE);
  }

  // Dopo una scrittura rifiutata: lancia se la colpa è della manutenzione. Le regole la dicono con lo stesso 403 di un
  // permesso che manca, e senza questa domanda all'utente arriverebbe la spiegazione sbagliata.
  async function fermaSe(status) {
    if ((status === 403 || status === 404) && await attiva()) throw errore();
  }

  global.SN_MANUTENZIONE = { FRASE, usa, attiva, errore, eManutenzione, fermaSe };
})(typeof globalThis !== 'undefined' ? globalThis : self);
