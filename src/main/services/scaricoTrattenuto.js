// Un file che arriva mentre la sua scheda è ancora in giudizio (#3254): si tiene fermo, non si butta per richiederlo. Un
// indirizzo che vale una volta sola, o la risposta a un modulo, la seconda volta darebbe altro.
// Prove: tests/unit/scaricoTrattenuto.test.mjs, tests/schede-pubblicitarie.spec.mjs.

'use strict';

const fs = require('node:fs');

/** Va chiamata dentro `will-download`: `percorso` è dove il file aspetta. */
function trattieni(item, percorso) {
  let finito = null;
  const alla = (_e, stato) => { finito = stato; };
  // Il posto si prende subito, o due file con lo stesso nome fermi insieme si scriverebbero addosso.
  try { fs.writeFileSync(percorso, '', { flag: 'wx' }); } catch (_) {}
  item.setSavePath(percorso);
  item.on('done', alla);
  try { item.pause(); } catch (_) {}
  return {
    percorso,
    // Un file piccolo può essere arrivato tutto prima della pausa: chi lo segue adesso deve saperlo lo stesso.
    riprendi() {
      item.removeListener('done', alla);
      if (finito) { item.emit('done', {}, finito); return; }
      try { if (item.isPaused()) item.resume(); } catch (_) {}
    },
    butta() {
      item.removeListener('done', alla);
      try { if (!finito) item.cancel(); } catch (_) {}
      try { fs.unlinkSync(percorso); } catch (_) {}
    },
  };
}

module.exports = { trattieni };
