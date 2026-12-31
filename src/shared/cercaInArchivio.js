// Come si confrontano le parole cercate in un archivio, e come si nomina un file che sta in un archivio dentro l'altro
// (#3496): la pagina cerca nei nomi, il main nei testi, e devono trovare le stesse cose.

(function (global) {
  'use strict';

  const DENTRO = ' › ';
  // Quanto se ne legge: una pratica ha decine di documenti, mille coprono un archivio di anni e si leggono in pochi minuti.
  const DOCUMENTI_MAX = 1000;
  const GB_MAX = 1;

  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const parole = (frase) => norma(frase).split(/\s+/).filter(Boolean);

  /** Se `testo` ha tutte le `parole` (già passate da `parole`). */
  function leHa(testo, cercate) {
    const n = norma(testo);
    return cercate.every((p) => n.includes(p));
  }

  global.SN_CERCA_ARCHIVIO = Object.freeze({ DENTRO, DOCUMENTI_MAX, GB_MAX, norma, parole, leHa });
})(typeof globalThis !== 'undefined' ? globalThis : self);
