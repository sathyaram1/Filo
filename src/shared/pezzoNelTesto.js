// Un pezzo di testo dentro un campo che intanto cambia: ritrovarlo, seguirlo, e dire dal testo se una correzione di
// «Valuta» c'è o no (#1449.1). Testo e basta, niente pagina. Prove: tests/unit/pezzoNelTesto.test.mjs.

(function (global) {
  'use strict';

  // Un modello riscrive apostrofi, virgolette, lineette e spazi: se il pezzo esatto non c'è, si cerca con quei segni
  // resi uguali. `da[k]` è la posizione nel testo vero del carattere k del testo piegato.
  const PIEGA = {
    '‘': "'", '’': "'", '‚': "'", 'ʼ': "'", '′': "'",
    '“': '"', '”': '"', '„': '"', '«': '"', '»': '"',
    '–': '-', '—': '-', '…': '...',
  };
  const INVISIBILE = /[\u00ad\u200b-\u200f\u2060\ufeff]/;
  function piega(s) {
    let out = '';
    const da = [];
    let spazio = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (INVISIBILE.test(c)) continue;
      if (/\s/.test(c)) {
        if (!spazio) { out += ' '; da.push(i); }
        spazio = true;
        continue;
      }
      spazio = false;
      for (const ch of PIEGA[c] || c) { out += ch; da.push(i); }
    }
    return { out, da };
  }

  const tutte = (h, n) => {
    const r = [];
    for (let i = n ? h.indexOf(n) : -1; i >= 0; i = h.indexOf(n, i + 1)) r.push(i);
    return r;
  };
  const esatte = (testo, pezzo) => tutte(testo, pezzo).map((i) => ({ start: i, end: i + pezzo.length, esatta: true }));
  function piegate(testo, pezzo) {
    const t = piega(testo);
    const p = piega(pezzo).out;
    return tutte(t.out, p).map((j) => ({ start: t.da[j], end: t.da[j + p.length - 1] + 1, esatta: false }));
  }
  const vicina = (lista, a) => lista.reduce((m, r) => (!m || Math.abs(r.start - a) < Math.abs(m.start - a) ? r : m), null);

  // Fra due pezzi uguali vince quello più vicino a `vicinoA`: lì l'aveva visto il modello, o lì era stato scritto.
  function cerca(testo, pezzo, vicinoA) {
    const e = esatte(testo, pezzo);
    const r = vicina(e.length ? e : piegate(testo, pezzo), vicinoA);
    return r ? { start: r.start, end: r.end } : null;
  }

  // Il punto fra `sx` e `dx` più vicino a `vicinoA`, dove rimettere un pezzo tolto (#1449.3); -1 se non c'è più.
  function postoFra(testo, sx, dx, vicinoA) {
    if (!(sx + dx)) return testo ? -1 : 0;
    const r = vicina(tutte(testo, sx + dx).map((i) => ({ start: i + sx.length })), vicinoA);
    return r ? r.start : -1;
  }

  // Dove finisce il tratto [start, end) quando il testo passa da `prima` a `ora`, e se la modifica l'ha toccato. `largo`
  // comprende anche quello che si è scritto attaccato.
  function segui(prima, ora, { start, end }) {
    if (prima === ora) return { start, end, toccato: false, largo: { start, end } };
    const minimo = Math.min(prima.length, ora.length);
    let k = 0;
    while (k < minimo && prima[k] === ora[k]) k++;
    let vecchia = prima.length;
    let nuova = ora.length;
    while (vecchia > k && nuova > k && prima[vecchia - 1] === ora[nuova - 1]) { vecchia--; nuova--; }
    // Togliere o rimettere un pezzo si legge in più punti («sono |sono »): vale quello più vicino al tratto.
    const indietro = vecchia === k ? () => ora[k - 1] === ora[nuova - 1] : nuova === k ? () => prima[k - 1] === prima[vecchia - 1] : () => false;
    while (k > start && indietro()) { k--; vecchia--; nuova--; }
    const d = nuova - vecchia;
    const s = start <= k ? start : start >= vecchia ? start + d : k;
    const e = end <= k ? end : end >= vecchia ? end + d : nuova;
    return { start: s, end: e, toccato: k <= end && vecchia >= start, largo: { start: Math.min(s, k), end: Math.max(e, nuova) } };
  }

  // Lo stato di una correzione { prima, dopo } si legge dal testo, mai da un ricordo del clic: Ctrl+Z, una mano sul
  // campo e il sito che lo riscrive lo cambiano quanto il bottone. `posto` null: il pezzo non si è mai trovato.
  function nasce(c, testo, vicinoA = 0) {
    const r = cerca(testo, c.prima, vicinoA);
    return { testo, posto: r, scritta: false };
  }
  // Dopo una scrittura riuscita: il pezzo comincia in `dove`.
  function messa(c, testo, dove, scritta) {
    return { testo, posto: { start: dove, end: dove + (scritta ? c.dopo : c.prima).length }, scritta };
  }
  function aggiorna(c, stato, testo) {
    if (testo === stato.testo) return stato;
    if (!stato.posto) return nasce(c, testo);
    const { toccato, largo, ...posto } = segui(stato.testo, testo, stato.posto);
    if (!toccato) return { testo, posto, scritta: stato.scritta };
    const qui = (pezzo) => {
      if (!pezzo) return [];
      const vede = (l) => l.filter((r) => r.start <= posto.end && r.end >= posto.start);
      const e = vede(esatte(testo, pezzo));
      return e.length ? e : vede(piegate(testo, pezzo));
    };
    const vecchi = qui(c.prima);
    const nuovi = qui(c.dopo);
    // «andato» dentro «proprio andato» è il testo di prima, non la correzione; e il contrario.
    const coperto = (r, altri) => altri.some((a) => a.start <= r.start && a.end >= r.end
      && (a.end - a.start > r.end - r.start || (a.esatta && !r.esatta)));
    const v = vicina(vecchi.filter((r) => !coperto(r, nuovi)), posto.start);
    const n = vicina(nuovi.filter((r) => !coperto(r, vecchi)), posto.start);
    const netto = (r) => ({ start: r.start, end: r.end });
    if (n && (!v || Math.abs(n.start - posto.start) < Math.abs(v.start - posto.start))) return { testo, posto: netto(n), scritta: true };
    if (v) return { testo, posto: netto(v), scritta: false };
    // Né l'uno né l'altro: si sta scrivendo proprio lì, una lettera per volta. Un pezzo tolto resta tolto.
    return { testo, posto: largo, scritta: !c.dopo && (stato.scritta || !testo.slice(largo.start, largo.end).trim()) };
  }

  // In un editor a blocchi una correzione su più righe tocca più campi: si divide in una per riga, se le righe si
  // corrispondono. Le righe vuote non contano: il modello le toglie e le aggiunge.
  function perRiga(c) {
    const righe = (s) => String(s || '').split('\n').filter((r) => r.trim());
    const da = righe(c.prima);
    const a = righe(c.dopo);
    if (da.length < 2 || da.length !== a.length) return [c];
    return da.map((prima, i) => ({ ...c, prima, dopo: a[i] })).filter((r) => r.prima !== r.dopo);
  }

  global.SN_PEZZO_NEL_TESTO = { cerca, postoFra, segui, nasce, messa, aggiorna, perRiga };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_PEZZO_NEL_TESTO;
})(typeof globalThis !== 'undefined' ? globalThis : self);
