// Le righe di totale già scritte in un foglio, ovunque stiano: fuori dai conti, dai filtri e dall'ordine. Una parola non
// basta («TOTAL ENERGIES» è un distributore): dove l'etichetta è dubbia decidono i numeri, che devono tornare.

(function (global) {
  'use strict';

  const SPECIE = 'generali|generale|complessiv[oi]|parzial[ei]|final[ei]|imponibile|nett[oi]|lord[oi]|ivat[oi]|iva|i\\.v\\.a\\.?|incl(?:us[ao])?\\.?'
    + '|escl(?:us[ao])?\\.?|compres[ao]|documento|fattura|preventivo|ordine|da pagare|a pagare|euro?|€|\\d{4}|\\d{1,2} ?%|due|net|gross|vat|tax';
  // «Totale», «Subtotale», «Totale IVA inclusa»: nient'altro che un totale.
  const SOLO = new RegExp(`^(?:(?:sub[- ]?)?total[ei]?|totals|grand total|somma)(?:[ :.=()+*]+(?:${SPECIE}))*[ :.=()+*]*$`);
  // «Totale edilizia»: il totale di qualcosa.
  const CON_NOME = /^(?:sub[- ]?)?total[ei]\b/;
  // «Total revenue», ma anche il nome di un negozio.
  const FORSE = /^(?:sub[- ]?)?totals?\b/;
  // «Rossi Totale», come li scrive Excel raggruppando.
  const DOPO_IL_NOME = /\btotal[ei]?$/;
  const DIVERSE = 10;

  const pieno = (x) => !!x && x.v.some((v) => v != null && v !== '');
  // L'etichetta di una riga è la sua prima scritta che non è un numero né una data.
  function etichetta(v) {
    for (const x of v) if (typeof x === 'string' && x && !/^[\d(+\-−€$£.,\s/]*\d/.test(x)) return x.length < 80 ? x.trim().toLowerCase() : '';
    return '';
  }

  /**
   * Le righe da `primo` in poi che sono totali: un Set. `numeriche`: le colonne coi numeri; `valore(r, c)`: il numero di
   * una cella, o NaN; `conData(r)`: vero se la riga porta una data, come un movimento.
   */
  function trova(righe, primo, { numeriche, valore, conData }) {
    const fuori = new Set();
    const nomi = new Map();
    let piene = 0;
    for (let r = primo; r < righe.length; r++) {
      if (!pieno(righe[r])) continue;
      piene++;
      const t = etichetta(righe[r].v);
      if (!/total|^somma/.test(t)) continue;
      const come = SOLO.test(t) ? 'solo' : CON_NOME.test(t) ? 'nome' : FORSE.test(t) ? 'forse' : DOPO_IL_NOME.test(t) ? 'dopo' : '';
      if (come) nomi.set(r, { t, come });
    }
    // Una colonna che dice «Totale» o «Parziale» a ogni riga parla d'altro.
    if (!nomi.size || nomi.size > Math.max(4, piene / 2)) return fuori;

    const cols = numeriche();
    const zeri = () => cols.map(() => 0);
    const pari = (a, b) => Math.abs(a - b) <= 0.011 + Math.abs(a) * 1e-9;
    const scritti = (val) => val.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
    // I numeri di una riga sono la somma di quelli sopra: tutti, o almeno uno (accanto può esserci una media).
    const tornano = (val, atteso) => { const s = scritti(val); return s.length > 0 && s.every((i) => pari(val[i], atteso(i))); };
    const torna = (val, atteso) => scritti(val).some((i) => pari(val[i], atteso(i)));

    let tutto = zeri();
    let blocco = zeri();
    let nTutto = 0;
    let nBlocco = 0;
    let ultimo = null;
    const visti = new Set();
    for (let r = primo; r < righe.length; r++) {
      if (!pieno(righe[r])) continue;
      const nome = nomi.get(r);
      const val = cols.map((c) => { const n = valore(r, c); return Number.isFinite(n) ? n : 0; });
      const somma = (almeno) => (nBlocco >= almeno && tornano(val, (i) => blocco[i])) || (nTutto >= 2 && tornano(val, (i) => tutto[i]));
      const eTotale = !!nome && (nome.come === 'solo' || (nome.come === 'nome' && !conData(r)) || somma(nome.come === 'dopo' ? 1 : 2));
      if (!eTotale) {
        for (let i = 0; i < val.length; i++) { tutto[i] += val[i]; blocco[i] += val[i]; }
        nTutto++;
        nBlocco++;
        if (ultimo && ultimo.dopo.length <= DIVERSE) ultimo.dopo.push(r);
        continue;
      }
      // Fra «Imponibile 1.000» e «Totale 1.220» c'è l'IVA: una rettifica del totale, non un'altra voce.
      const prima = ultimo;
      if (prima && prima.intero && prima.dopo.length && prima.dopo.length <= DIVERSE && torna(val, (i) => prima.val[i] + blocco[i])) {
        for (const q of prima.dopo) fuori.add(q);
        tutto = tutto.map((n, i) => n - blocco[i]);
        nTutto -= prima.dopo.length;
      }
      fuori.add(r);
      const solo = nome.come === 'solo';
      ultimo = { val, dopo: [], finale: solo && !visti.has(nome.t), intero: solo && torna(val, (i) => tutto[i]) };
      visti.add(nome.t);
      blocco = zeri();
      nBlocco = 0;
    }
    // Le note e l'IVA scritte sotto il totale del foglio non sono voci. Lo stesso «Totale» a ogni capitolo non è quello.
    if (ultimo && ultimo.finale && ultimo.dopo.length <= 3) for (const q of ultimo.dopo) fuori.add(q);
    return fuori;
  }

  global.SN_FOGLIO_TOTALI = Object.freeze({ trova });
})(typeof globalThis !== 'undefined' ? globalThis : self);
