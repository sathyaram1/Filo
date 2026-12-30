// Cosa è cambiato fra due testi, riga per riga (#3493): i pezzi diversi, e come rimetterne uno com'era.
// Logica pura; il confronto è quello di elenchiFusione.js, da caricare prima. Sentinella: tests/unit/lettoreFile.test.mjs.

(function (global) {
  'use strict';

  if (!global.SN_ELENCHI_FUSIONE && typeof require !== 'undefined') require('./elenchiFusione.js');

  // Troppo diversi per il confronto fine: a chi legge il tratto esce intero, dal primo punto diverso all'ultimo.
  function trattoIntero(a, b) {
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let q = 0;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    return [{ da: p, a: a.length - q, righe: b.slice(p, b.length - q) }];
  }

  // [{ riga, prima: [righe], dopo: [righe], daPrima, daDopo }]: `riga` è quella del testo di adesso, da 1.
  function cambi(prima, dopo) {
    if (prima === dopo) return [];
    const a = String(prima).split('\n');
    const b = String(dopo).split('\n');
    let spostate = 0;
    return (global.SN_ELENCHI_FUSIONE.modifiche(a, b) || trattoIntero(a, b)).map((m) => {
      const daDopo = m.da + spostate;
      spostate += m.righe.length - (m.a - m.da);
      return { riga: daDopo + 1, daPrima: m.da, daDopo, prima: a.slice(m.da, m.a), dopo: m.righe };
    });
  }

  // Il testo di adesso con quel solo pezzo com'era.
  function rimetti(dopo, c) {
    const b = String(dopo).split('\n');
    b.splice(c.daDopo, c.dopo.length, ...c.prima);
    return b.join('\n');
  }

  global.SN_CAMBI_RIGHE = Object.freeze({ cambi, rimetti });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CAMBI_RIGHE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
