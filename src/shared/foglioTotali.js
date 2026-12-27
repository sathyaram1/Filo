// Le righe di totale già scritte in un foglio, ovunque stiano: fuori dai conti, dai filtri e dall'ordine. L'etichetta
// propone e i numeri decidono: una parola che può essere altro («TOTAL» è anche un distributore) vale solo se tornano.

(function (global) {
  'use strict';

  const SPECIE = 'generali|generale|gen|compl|complessiv[oi]|parzial[ei]|final[ei]|imponibile|nett[oi]|lord[oi]|ivat[oi]|iva|i\\.v\\.a\\.?'
    + '|incl(?:us[ao])?\\.?|escl(?:us[ao])?\\.?|compres[ao]|documento|fattura|preventivo|ordine|da pagare|a pagare|euro?|€|\\d{4}|\\d{1,2} ?%|due|net|gross|vat|tax';
  // «Totale», «Subtotale», «TOT. GENERALE», «Totale IVA inclusa»: nient'altro che un totale.
  const SOLO = new RegExp(`^(?:gran |grand )?(?:(?:sub[- ]?)?tot(?:al[ei]?|\\.)?|totals|somma)(?:[ :.=()+*]+(?:${SPECIE}))*[ :.=()+*]*$`);
  // «Totale edilizia», «Tot. impianti»: il totale di qualcosa.
  const CON_NOME = /^(?:sub[- ]?)?tot(?:al[ei]\b|\.|\b)/;
  // «Total», «Total revenue», ma anche il nome di un distributore.
  const NEGOZIO = /^total$/;
  const FORSE = /^(?:sub[- ]?)?totals?\b/;
  // «Rossi Totale», come li scrive Excel raggruppando.
  const DOPO_IL_NOME = /\btot(?:al[ei]?|\.)?$/;
  // Righe che riassumono quelle sopra senza dire «totale»; altrove le stesse parole sono una voce («Riporto» in cima).
  const RIASSUNTO = /^(?:imponibile|netto|lordo|complessivo|saldo|(?:a )?riport(?:o|are)|importo (?:totale|complessivo)|da pagare)\b/;
  // Sotto l'ultimo totale: ciò che si calcola da lui, non un'altra voce.
  const CALCOLATE = /^(?:di cui )?(?:iva|i\.v\.a|imponibile|imposta|vat|tax|sconto|acconto|anticipo|saldo|residuo|ritenuta|bollo|marca da bollo|cassa previdenziale|arrotondamento|netto|lordo|(?:importo )?(?:da|a) pagare|media)(?![\p{L}\p{N}])/u;

  const pieno = (x) => !!x && x.v.some((v) => v != null && v !== '');
  const eNumero = (x) => typeof x === 'number' || (typeof x === 'string' && /^[\d(+\-−€$£.,\s/]*\d/.test(x));
  const eScritta = (x) => typeof x === 'string' && !!x && !eNumero(x);
  const pulita = (x) => (x.length < 80 ? x.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+(?=\p{L})/u, '') : '');

  // Cosa propone l'etichetta di una riga, che è la sua prima scritta: '' se niente.
  function proposta(v) {
    const scritte = v.filter(eScritta);
    if (!scritte.length) return null;
    const t = pulita(scritte[0]);
    if (/tot|^somma|^gran/.test(t)) {
      const come = NEGOZIO.test(t) ? 'negozio' : SOLO.test(t) ? 'solo' : FORSE.test(t) ? 'forse' : CON_NOME.test(t) ? 'nome' : DOPO_IL_NOME.test(t) ? 'dopo' : '';
      if (come) return { t, come };
    }
    // «Spese casa, Totale, 35»: la parola sta in un'altra colonna.
    if (RIASSUNTO.test(t) || scritte.some((x, i) => i > 0 && x.length < 40 && /tot/i.test(x) && SOLO.test(pulita(x)))) return { t, come: 'riassunto' };
    return null;
  }

  // L'ultima riga con dei numeri, se è l'unica cosa che le manca è il nome: il totale scritto senza dirlo.
  function senzaNome(righe, primo) {
    for (let r = righe.length - 1; r >= primo; r--) {
      if (!pieno(righe[r]) || !righe[r].v.some(eNumero)) continue;
      return righe[r].v.some(eScritta) ? -1 : r;
    }
    return -1;
  }

  /**
   * Le righe da `primo` in poi che sono totali: un Set. `numeriche`: le colonne coi numeri; `valore(r, c)`: il numero di
   * una cella, o NaN; `conData(r)`: vero se la riga porta una data, come un movimento.
   */
  function trova(righe, primo, { numeriche, valore, conData }) {
    const fuori = new Set();
    const nomi = new Map();
    let piene = 0;
    let scritte = 0;
    let dette = 0;
    for (let r = primo; r < righe.length; r++) {
      if (!pieno(righe[r])) continue;
      piene++;
      if (righe[r].v.some(eScritta)) scritte++;
      const p = proposta(righe[r].v);
      if (!p) continue;
      nomi.set(r, p);
      if (p.come !== 'riassunto') dette++;
    }
    // Una colonna che dice «Totale» o «Parziale» a ogni riga parla d'altro.
    if (dette > Math.max(4, piene / 2)) return fuori;
    const muta = scritte >= piene / 2 ? senzaNome(righe, primo) : -1;
    if (muta >= 0 && !conData(muta)) nomi.set(muta, { t: '', come: 'muta' });
    if (!nomi.size) return fuori;

    const cols = numeriche();
    const zeri = () => cols.map(() => 0);
    const numeri = (r) => cols.map((c) => { const n = valore(r, c); return Number.isFinite(n) ? n : 0; });
    const pari = (a, b) => Math.abs(a - b) <= 0.011 + Math.abs(a) * 1e-9;
    const tornano = (val, somme) => val.some((n) => n) && val.every((n, i) => !n || pari(n, somme[i]));

    // I conti progressivi fino a ogni proposta: un totale può stare anche in cima a ciò che somma, e la differenza fra due
    // punti dice quanto c'è in mezzo.
    const fino = new Map();
    let conta = { n: 0, somme: zeri(), poi: null };
    let ultimaConNumeri = -1;
    for (let r = primo; r < righe.length; r++) {
      if (!pieno(righe[r])) continue;
      const val = numeri(r);
      if (val.some((n) => n)) ultimaConNumeri = r;
      if (nomi.has(r)) {
        fino.set(r, conta);
        conta.poi = { n: conta.n, somme: conta.somme.slice(), poi: null };
        conta = conta.poi;
        continue;
      }
      conta.n++;
      for (let i = 0; i < val.length; i++) conta.somme[i] += val[i];
    }
    const infondo = conta;
    const sommaSotto = (r, val, almeno) => {
      const qui = fino.get(r);
      return [qui.poi, infondo].some((a) => a.n - qui.n >= almeno && tornano(val, a.somme.map((s, i) => s - qui.somme[i])));
    };

    const tutto = zeri();
    let blocco = zeri();
    let nTutto = 0;
    let nBlocco = 0;
    let ultimo = null;
    const visti = new Set();
    for (let r = primo; r < righe.length; r++) {
      if (!pieno(righe[r])) continue;
      const nome = nomi.get(r);
      const val = numeri(r);
      const eTotale = !!nome && eIlTotale(nome.come, r, val);
      if (!eTotale) {
        for (let i = 0; i < val.length; i++) { tutto[i] += val[i]; blocco[i] += val[i]; }
        nTutto++;
        nBlocco++;
        if (ultimo) ultimo.dopo.push(r);
        continue;
      }
      fuori.add(r);
      ultimo = { dopo: [], finale: nome.come !== 'nome' && nome.come !== 'dopo' && !visti.has(nome.t) };
      visti.add(nome.t);
      blocco = zeri();
      nBlocco = 0;
    }

    function eIlTotale(come, r, val) {
      if (come === 'solo') return true;
      if (come === 'nome' && !conData(r)) return true;
      const almeno = come === 'dopo' ? 1 : 2;
      if ((nBlocco >= almeno && tornano(val, blocco)) || (nTutto >= 2 && tornano(val, tutto))) return true;
      if (come === 'riassunto' || come === 'muta') return false;
      return sommaSotto(r, val, almeno) || (come === 'negozio' && r === ultimaConNumeri && !conData(r));
    }

    // Sotto l'ultimo totale stanno anche righe vere, aggiunte dopo: resta fuori solo ciò che si calcola da lui, e le note
    // senza numeri quando di voci non ce n'è. Lo stesso «Totale» a ogni capitolo non chiude il foglio.
    if (ultimo) {
      const conNumeri = (r) => cols.some((c) => Number.isFinite(valore(r, c)));
      const altre = [];
      for (const r of ultimo.dopo) {
        const prima = righe[r].v.find(eScritta);
        if (prima && CALCOLATE.test(pulita(prima))) fuori.add(r);
        else altre.push(r);
      }
      if (ultimo.finale && !altre.some(conNumeri)) for (const r of altre) fuori.add(r);
    }
    return fuori;
  }

  global.SN_FOGLIO_TOTALI = Object.freeze({ trova });
})(typeof globalThis !== 'undefined' ? globalThis : self);
