// I siti più visitati (src/vendor/siti-piu-visitati, #1304): un sito in elenco non imita i marchi che nomina. Si carica
// alla prima domanda, non all'avvio; resta sul computer, nessun nome esce. Prove: tests/unit/sitiPiuVisitati.test.mjs.

'use strict';

let testo = null;

function elenco() {
  if (testo === null) {
    try { testo = require('../../../vendor/siti-piu-visitati/elenco.js').domini; } catch (e) {
      console.error('[safebrowse] elenco dei siti più visitati non caricato', e);
      testo = '';
    }
  }
  return testo;
}

// Ricerca binaria sulle righe in ordine: niente insieme da costruire, il testo basta.
function piuVisitato(dominio) {
  const t = elenco();
  if (!dominio || !t) return false;
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mezzo = (lo + hi) >> 1;
    const inizio = t.lastIndexOf('\n', mezzo) + 1;
    let fine = t.indexOf('\n', inizio);
    if (fine < 0) fine = t.length;
    const riga = t.slice(inizio, fine);
    if (riga === dominio) return true;
    if (!riga || riga < dominio) lo = fine + 1;
    else hi = inizio;
  }
  return false;
}

module.exports = { piuVisitato };
