// La sola lettura vista dai client (#2825): dice se `config/manutenzione` è acceso e dà a tutti lo stesso errore.
// Non scrive e non decide cosa fare di ciò che l'utente ha scritto: lo tengono feedbackOutbox.js e rispostePendenti.js.
// Lo stesso documento chiude le scritture in firestore.rules (`aperto()`).

(function (global) {
  'use strict';

  if (!global.SN_FIRESTORE_VALORI && typeof require === 'function') {
    try { require('./firestoreValori.js'); } catch (_) { /* fuori da Node la pagina non spedisce feedback */ }
  }

  const PROJECT_ID = 'filo-8b9cb';
  const API_KEY = 'AIzaSyDN_fpshLW_K78QLV0MMiX1gd-OfO7x-CY';
  const DOCUMENTO = 'config/manutenzione';
  const MOTIVO = 'manutenzione';
  const FRASE = 'Il server di Filo è in manutenzione: riprova fra poco.';
  const ATTESA_MS = 5000;

  function indirizzo() {
    const V = global.SN_FIRESTORE_VALORI;
    return V ? `${V.base(PROJECT_ID)}/${DOCUMENTO}?key=${API_KEY}` : '';
  }

  // Il database che non c'è (la metà della migrazione in cui il vecchio è cancellato) risponde 404 come un documento
  // che manca: li distingue solo il testo.
  function senzaDatabase(status, testo) {
    return status === 404 && /database[\s\S]{0,120}does not exist/i.test(String(testo || ''));
  }

  // Nel dubbio «no»: una lettura fallita è la rete, e la rete che manca ha già la sua strada.
  async function attiva() {
    const url = indirizzo();
    if (!url) return false;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (_) {} }, ATTESA_MS);
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
      if (res.ok) {
        const doc = await res.json();
        const v = doc && doc.fields && doc.fields.attivo;
        return !!v && v.booleanValue === true;
      }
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

  global.SN_MANUTENZIONE = { DOCUMENTO, MOTIVO, FRASE, attiva, errore, eManutenzione, fermaSe, senzaDatabase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
