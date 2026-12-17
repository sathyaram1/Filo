// I siti più visitati (src/vendor/siti-piu-visitati, #1304): un sito in elenco non imita i marchi che nomina. Si carica
// alla prima domanda, non all'avvio, e per guardarlo non si contatta nessuno. Prove: tests/unit/sitiPiuVisitati.test.mjs.

'use strict';

let righe = null;

// Le righe in ordine, tenute nel testo del file: l'indice degli inizi basta alla ricerca binaria.
function elenco() {
  if (righe === null) {
    let testo = '';
    try { testo = require('../../../vendor/siti-piu-visitati/elenco.js').domini; } catch (e) {
      console.error('[safebrowse] elenco dei siti più visitati non caricato', e);
    }
    const inizi = [];
    for (let i = 0; i < testo.length; i = testo.indexOf('\n', i) + 1 || testo.length) {
      if (testo[i] !== '\n') inizi.push(i);
    }
    righe = { testo, inizi: Int32Array.from(inizi) };
  }
  return righe;
}

function riga({ testo, inizi }, k) {
  const fine = testo.indexOf('\n', inizi[k]);
  return testo.slice(inizi[k], fine < 0 ? testo.length : fine);
}

function piuVisitato(dominio) {
  if (!dominio) return false;
  const e = elenco();
  let lo = 0;
  let hi = e.inizi.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const r = riga(e, m);
    if (r === dominio) return true;
    if (r < dominio) lo = m + 1;
    else hi = m - 1;
  }
  return false;
}

// Un sito in elenco perde l'avviso del marchio nel nome, ma non una pagina ospitata (blog, pagine GitHub): il nome lo
// sceglie chi ci pubblica, e un blog «paypal-assistenza» con abbastanza visite entrerebbe nell'elenco.
function esente(norm) {
  return !!norm && !norm.ospitato && piuVisitato(norm.registrable);
}

module.exports = { piuVisitato, esente };
