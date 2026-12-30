// Come si confrontano le parole cercate in un archivio, e come si nomina un file che sta in un archivio dentro l'altro
// (#3496): la pagina cerca nei nomi, il main nei testi, e devono trovare le stesse cose.

(function (global) {
  'use strict';

  const DENTRO = ' › ';

  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const parole = (frase) => norma(frase).split(/\s+/).filter(Boolean);

  /** Se `testo` ha tutte le `parole` (già passate da `parole`). */
  function leHa(testo, cercate) {
    const n = norma(testo);
    return cercate.every((p) => n.includes(p));
  }

  global.SN_CERCA_ARCHIVIO = Object.freeze({ DENTRO, norma, parole, leHa });
})(typeof globalThis !== 'undefined' ? globalThis : self);
