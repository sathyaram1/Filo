// La porta delle domande dell'Aiuto che leggono la scheda o il computer: risponde solo al documento principale di una
// scheda. Un riquadro incorporato ha lo stesso webContents della pagina che lo ospita, ma è un altro sito.
// Prove: tests/unit/portaScheda.test.mjs, tests/commenti-accessi.spec.mjs, tests/aiuto-cerca-documenti.spec.mjs.

'use strict';

function daScheda(fn) {
  return async (msg, sender) => {
    const wc = sender && sender.wc;
    let principale = false;
    try { principale = !!wc && !wc.isDestroyed() && (!sender.frame || !sender.frame.parent); } catch (_) { principale = false; }
    if (!principale) return { ok: false, code: 'forbidden', error: 'forbidden' };
    return fn(msg || {}, sender, wc);
  };
}

module.exports = { daScheda };
