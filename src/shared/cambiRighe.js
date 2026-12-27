// Cosa è cambiato fra due testi, riga per riga (#3493): i pezzi diversi, e come rimetterne uno com'era.
// Logica pura. Sentinella: tests/unit/lettoreFile.test.mjs.

(function (global) {
  'use strict';

  // Oltre queste differenze il confronto fine non serve a chi legge e costerebbe secondi: il tratto esce intero.
  const PASSI_MAX = 3000;

  // Myers sul tratto diverso: le coppie di righe uguali, in ordine.
  function comuni(a, b) {
    const n = a.length;
    const m = b.length;
    const max = Math.min(n + m, PASSI_MAX);
    const v = new Map([[1, 0]]);
    const tracce = [];
    let fatto = false;
    for (let d = 0; d <= max && !fatto; d++) {
      tracce.push(new Map(v));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? v.get(k + 1) ?? 0 : (v.get(k - 1) ?? 0) + 1;
        while (x < n && x - k < m && a[x] === b[x - k]) x++;
        v.set(k, x);
        if (x >= n && x - k >= m) { fatto = true; break; }
      }
    }
    if (!fatto) return [];
    const coppie = [];
    let x = n;
    let y = m;
    for (let d = tracce.length - 1; d >= 0; d--) {
      const w = tracce[d];
      const k = x - y;
      const pk = k === -d || (k !== d && (w.get(k - 1) ?? -1) < (w.get(k + 1) ?? -1)) ? k + 1 : k - 1;
      const px = d ? w.get(pk) ?? 0 : 0;
      const py = d ? px - pk : 0;
      while (x > px && y > py) { x--; y--; coppie.push([x, y]); }
      if (!d) break;
      x = px;
      y = py;
    }
    return coppie.reverse();
  }

  // [{ riga, prima: [righe], dopo: [righe], daPrima, daDopo }]: `riga` è quella del testo di adesso, da 1.
  function cambi(prima, dopo) {
    if (prima === dopo) return [];
    const a = String(prima).split('\n');
    const b = String(dopo).split('\n');
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let q = 0;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const am = a.slice(p, a.length - q);
    const bm = b.slice(p, b.length - q);
    const out = [];
    let i = 0;
    let j = 0;
    const chiudi = (x, y) => {
      if (x > i || y > j) out.push({ riga: p + j + 1, daPrima: p + i, daDopo: p + j, prima: am.slice(i, x), dopo: bm.slice(j, y) });
      i = x + 1;
      j = y + 1;
    };
    for (const [x, y] of am.length && bm.length ? comuni(am, bm) : []) chiudi(x, y);
    chiudi(am.length, bm.length);
    return out;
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
