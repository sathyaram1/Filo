// Più domande all'Aiuto in volo insieme (#1449.1): ognuna vede e scrive la sua parte della cronologia, qualunque risposta
// arrivi prima. Una domanda è una voce `kind: 'real'`; `aspetta` finché non ha risposta. Prove: tests/unit/domandeInsieme.test.mjs.

(function (global) {
  'use strict';

  // Dove finisce la parte di `domanda`: alla domanda dopo, o in fondo. Senza domanda, tutta la cronologia.
  function fine(storia, domanda) {
    const i = domanda ? storia.indexOf(domanda) : -1;
    if (i < 0) return storia.length;
    const j = storia.findIndex((h, k) => k > i && h && h.kind === 'real');
    return j < 0 ? storia.length : j;
  }

  // Quello che il modello legge per rispondere a `domanda`: niente di ciò che viene dopo, e nessuna domanda di prima
  // ancora senza risposta, o risponderebbe a quella.
  function finoA(storia, domanda) {
    return storia.slice(0, fine(storia, domanda)).filter((h) => h === domanda || !(h && h.aspetta));
  }

  function metti(storia, domanda, voce) {
    storia.splice(fine(storia, domanda), 0, voce);
  }

  // Quante voci ha la parte di `domanda`: cambia solo se succede qualcosa lì.
  function lunga(storia, domanda) {
    const i = domanda ? storia.indexOf(domanda) : -1;
    return i < 0 ? storia.length : fine(storia, domanda) - i;
  }

  global.SN_DOMANDE_INSIEME = { finoA, metti, lunga };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_DOMANDE_INSIEME;
})(typeof globalThis !== 'undefined' ? globalThis : self);
