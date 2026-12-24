// Le regole dell'interruttore della sola lettura (#2825), una volta sola per app, strumenti da riga di comando e server
// (filo-security le incorpora al deploy). Logica pura: chi legge il documento e chi lo scrive sta altrove.
// Prove: tests/unit/manutenzione.test.mjs e tests/unit/traslocoDatabase.test.mjs.

(function (global) {
  'use strict';

  const DOCUMENTO = 'config/manutenzione';
  const MOTIVO = 'manutenzione';
  const FRASE = 'Il server di Filo è in manutenzione: riprova fra poco.';
  // Una scrittura accettata un attimo prima dell'accensione fa scattare i suoi trigger dopo: per questi minuti lavorano ancora.
  const CODA_TRIGGER_MIN = 10;
  // La coda, più una funzione partita al suo ultimo istante (dura al più nove minuti): da qui non scrive più niente.
  const FERMO_MIN = CODA_TRIGGER_MIN + 10;

  // Il database che non c'è (la metà della migrazione in cui il vecchio è cancellato) risponde 404 come un documento
  // che manca: li distingue solo il testo di Google.
  function senzaDatabase(status, testo) {
    return status === 404 && /database[\s\S]{0,120}does not exist/i.test(String(testo || ''));
  }

  /** Il documento come lo dà Firestore per REST → { attivo, dal }. */
  function statoDi(doc) {
    const f = (doc && doc.fields) || {};
    return { attivo: !!(f.attivo && f.attivo.booleanValue === true), dal: (f.dal && f.dal.timestampValue) || null };
  }

  global.SN_MANUTENZIONE_REGOLE = Object.freeze({
    DOCUMENTO, MOTIVO, FRASE, CODA_TRIGGER_MIN, FERMO_MIN, senzaDatabase, statoDi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
