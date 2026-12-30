// Cosa c'è in una colonna di un foglio: numeri, date o testo, e come sono scritti. Si decide sulla colonna intera, mai
// su una cella: «03/04» e «1.234» da soli si leggono in due modi. Nel dubbio resta testo, e il dubbio si dice.

(function (global) {
  'use strict';

  const F = () => global.SN_FOGLIO_FORMATI;

  // Sotto questa quota di valori leggibili come numeri (o date) una colonna è testo con qualche numero dentro.
  const QUOTA = 0.8;
  // Ciò che chi compila scrive dove il valore manca: non è né un numero né una parola, e non decide che cos'è la colonna.
  const VUOTO = /^(?:[€$£]\s*)?[-–—_./\s]+(?:\s*[€$£])?$|^(?:n\.?\s?[dacp]\.?|n\/[dacp]|#n\/[da]|null|none|nan|\?+|vuoto|assente|mancante|non (?:disponibile|pervenuto|applicabile|rilevato))$/i;
  const vuoto = (s) => VUOTO.test(s);
  const VALUTA = /^(?:€|\$|£|¥|EUR|USD|GBP|CHF)\s*|\s*(?:€|\$|£|¥|EUR|USD|GBP|CHF|%)$/gi;

  // Le cifre nude di un numero scritto, col segno; null se non è un numero. «(12,50)» e «12,50-» sono negativi.
  function nudo(s) {
    let t = s.trim();
    let segno = 1;
    if (/^\(.*\)$/.test(t)) { segno = -1; t = t.slice(1, -1).trim(); }
    t = t.replace(/^[-−–]\s*/, () => { segno = -segno; return ''; }).replace(/^\+\s*/, '');
    t = t.replace(VALUTA, '').trim();
    t = t.replace(/^[-−]\s*/, () => { segno = -segno; return ''; }).replace(/\s*[-−]$/, () => { segno = -segno; return ''; });
    if (!/^\d[\d.,'’\s\u00a0\u202f]*$/.test(t) && !/^[.,]\d+$/.test(t)) return null;
    return { segno, t: t.replace(/['’\s\u00a0\u202f]/g, '') };
  }

  // Chi è il segno dei decimali secondo questo valore: ',' o '.', '?' se si legge in due modi, '' se non ce n'è.
  function indizio(t) {
    const v = t.lastIndexOf(',');
    const p = t.lastIndexOf('.');
    if (v < 0 && p < 0) return '';
    if (v >= 0 && p >= 0) return v > p ? ',' : '.';
    const c = v >= 0 ? ',' : '.';
    const altro = c === ',' ? '.' : ',';
    if (t.indexOf(c) !== t.lastIndexOf(c)) return altro;
    const dopo = t.length - t.lastIndexOf(c) - 1;
    if (dopo !== 3 || /^0?[.,]/.test(t) || t.lastIndexOf(c) > 3) return c;
    return '?';
  }

  function numero(s, dec) {
    const x = nudo(s);
    if (!x) return NaN;
    const mila = dec === ',' ? '.' : ',';
    const t = x.t.split(mila).join('');
    if (!/^\d*(?:[.,]\d*)?$/.test(t)) return NaN;
    return x.segno * Number(t.replace(',', '.'));
  }

  // Un codice, un telefono, una partita IVA: cifre che non si sommano, e a cui lo zero davanti serve.
  const codice = (s) => /^0\d/.test(s) || /^\+\s?\d[\d\s]{8,}$/.test(s) || /^\d{12,}$/.test(s);

  const BREVI = { jan: 1, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, dec: 12, gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };
  const DATA = /^(\d{1,4})\s?[/.\- ]\s?(\d{1,2}|[a-zà-ú]{3,10}\.?)\s?[/.\- ]\s?(\d{1,4})(?:[T,\s]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:[.,]\d+)?)?\s?(am|pm)?(?:Z|[+-]\d\d:?\d\d)?)?$/i;

  function pezziData(s) {
    const m = DATA.exec(s.trim());
    if (!m) return null;
    const parola = /^[a-z]/i.test(m[2]);
    const mese = parola ? BREVI[m[2].slice(0, 3).toLowerCase()] : 0;
    if (parola && !mese) return null;
    // Tre numeri divisi da spazi sono un numero o un telefono, non una data.
    if (!parola && !/[/.-]/.test(s.slice(0, 11))) return null;
    let h = +(m[4] || 0);
    if (m[7]) h = (h % 12) + (/pm/i.test(m[7]) ? 12 : 0);
    return { a: m[1], b: parola ? mese : m[2], c: m[3], parola, h, mi: +(m[5] || 0), s: +(m[6] || 0) };
  }

  const anno = (s) => (s.length > 2 ? Number(s) : Number(s) + (Number(s) < 70 ? 2000 : 1900));

  function data(s, ordine) {
    const x = pezziData(s);
    if (!x) return NaN;
    if (x.a.length === 4) return F().daData(+x.a, +x.b, +x.c, x.h, x.mi, x.s);
    if (x.a.length === 3 || x.c.length === 3 || x.c.length === 1) return NaN;
    const [g, m] = ordine === 'mga' && !x.parola ? [x.b, x.a] : [x.a, x.b];
    return F().daData(anno(x.c), +m, +g, x.h, x.mi, x.s);
  }

  /**
   * La lettura di una colonna dai suoi valori: { tipo: 'numero' | 'data' | 'testo', dec?, ordine?, dubbio? }.
   * `forzata`: il tipo che ha scelto l'utente; allora il dubbio si scioglie all'italiana invece di fermarsi.
   */
  function analizza(valori, { decimale = '', eData = () => false, forzata = '' } = {}) {
    let pieni = 0;
    let nativi = 0;
    let dateNative = 0;
    let numeri = 0;
    let codici = 0;
    let date = 0;
    const segni = { ',': 0, '.': 0, '?': 0 };
    let primoGrande = 0;
    let secondoGrande = 0;
    let incerte = 0;
    for (const v of valori) {
      if (v == null || v === '' || (typeof v === 'string' && vuoto(v))) continue;
      pieni++;
      if (typeof v === 'number' || (typeof v === 'object' && v.n != null)) {
        nativi++;
        if (eData(v)) dateNative++;
        continue;
      }
      if (typeof v !== 'string') continue;
      const s = v.trim();
      const n = nudo(s);
      if (n) {
        numeri++;
        if (codice(s)) codici++;
        const i = indizio(n.t);
        if (i) segni[i]++;
      }
      const d = pezziData(s);
      if (d && Number.isFinite(Math.max(data(s, 'gma') || -Infinity, data(s, 'mga') || -Infinity))) {
        date++;
        if (d.a.length < 4 && !d.parola) {
          if (+d.a > 12) primoGrande++;
          else if (+d.b > 12) secondoGrande++;
          else if (+d.a !== +d.b) incerte++;
        }
      }
    }
    if (!pieni) return { tipo: forzata || 'testo' };
    const dec = segni[','] && !segni['.'] ? ',' : segni['.'] && !segni[','] ? '.' : (!segni[','] && !segni['.'] ? decimale : '') || '';
    const ordine = primoGrande && !secondoGrande ? 'gma' : secondoGrande && !primoGrande ? 'mga' : '';
    if (forzata === 'testo') return { tipo: 'testo' };
    if (forzata === 'numero') return { tipo: 'numero', dec: dec || ',' };
    if (forzata === 'data') return { tipo: 'data', ordine: ordine || 'gma' };
    if (nativi >= pieni * 0.5) {
      return dateNative > nativi / 2 ? { tipo: 'data', ordine: ordine || 'gma' } : { tipo: 'numero', dec: dec || decimale || ',' };
    }
    if (date + dateNative >= pieni * QUOTA) {
      if (ordine || !incerte) return { tipo: 'data', ordine: ordine || 'gma' };
      return {
        tipo: 'testo',
        dubbio: primoGrande ? 'Queste date sono scritte in due modi diversi: Filo le lascia come testo.'
          : 'In queste date non si capisce se prima viene il giorno o il mese: Filo le lascia come testo.',
      };
    }
    if (numeri + nativi >= pieni * QUOTA) {
      if (codici) return { tipo: 'testo' };
      if (dec || (!segni['?'] && !segni[','] && !segni['.'])) return { tipo: 'numero', dec: dec || ',' };
      return {
        tipo: 'testo',
        dubbio: segni[','] ? 'In questi numeri i decimali sono scritti in due modi diversi: Filo li lascia come testo.'
          : 'In questi numeri non si capisce se il segno divide le migliaia o i decimali: Filo li lascia come testo.',
      };
    }
    // Chi guarda una colonna quasi tutta di numeri si aspetta la somma: se non c'è, deve sapere perché.
    if (!codici && numeri + nativi >= pieni * 0.5) return { tipo: 'testo', dubbio: 'Fra questi numeri ci sono anche delle parole: Filo li lascia come testo.' };
    if (date + dateNative >= pieni * 0.5) return { tipo: 'testo', dubbio: 'Fra queste date ci sono anche delle parole: Filo le lascia come testo.' };
    return { tipo: 'testo' };
  }

  // Il valore di una cella per i conti e per l'ordine: un numero (le date in giorni), o NaN se la lettura non lo trova.
  function valore(v, lettura) {
    if (typeof v === 'number') return v;
    if (v && typeof v === 'object') return v.n != null ? v.n : NaN;
    if (typeof v !== 'string' || !lettura || lettura.tipo === 'testo') return NaN;
    return lettura.tipo === 'data' ? data(v, lettura.ordine) : numero(v, lettura.dec);
  }

  /**
   * Un numero cercato si trova comunque siano scritti il segno delle migliaia e quello dei decimali: «1621,17» trova
   * «1.621,17», e «1,621.17» anche. → le espressioni che lo riconoscono, nessuna se `p` non è un numero.
   */
  function comeNumero(p, esatte = false) {
    const m = /^([-−+]?)[€$£]?(\d[\d.,'’]*)[€%]?$/.exec(p);
    if (!m) return [];
    const t = m[2].replace(/['’]/g, '').replace(/[.,]+$/, '');
    const i = indizio(t);
    const letture = i === '?' ? [',', '.'] : [i || ','];
    return letture.map((dec) => {
      const [intere, decimali = '', resto] = t.split(dec === ',' ? '.' : ',').join('').split(dec);
      if (resto !== undefined || (!decimali && intere.length < 4)) return null;
      const nudi = decimali.replace(/0+$/, '');
      // «1.621,5» e «1621,50» sono lo stesso importo; «1621,5» invece si può essere fermato a metà di «1621,57».
      const coda = !decimali ? '' : !nudi ? '(?:[.,]0{1,2})?(?![.,]?\\d)' : `[.,]${nudi}${nudi === decimali ? '' : '0*(?!\\d)'}`;
      const segno = /[-−]/.test(m[1]) ? '[-−–(] ?(?:[€$£] ?)?' : '';
      return new RegExp((esatte ? '(?<![\\p{L}\\p{N}]|\\d[.,\'’])' : '') + segno
        + intere.split('').join('(?:[.,\'’ \\u00a0\\u202f](?=\\d{3}(?!\\d)))?') + coda + (esatte ? '(?![\\p{L}\\p{N}]|[.,\'’]\\d)' : ''), 'u');
    }).filter(Boolean);
  }

  global.SN_FOGLIO_TIPI = Object.freeze({ analizza, valore, numero, data, nudo, vuoto, comeNumero });
})(typeof globalThis !== 'undefined' ? globalThis : self);
