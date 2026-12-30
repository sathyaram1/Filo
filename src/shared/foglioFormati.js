// Come si legge un numero di un foglio: il formato che il file gli ha dato («#,##0.00 €», «dd/mm/yyyy»), scritto in
// italiano come il resto di Filo. Le date dei fogli sono giorni contati dal 1900 (o dal 1904), con l'ora nei decimali.

(function (global) {
  'use strict';

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

  // I formati che un file nomina col solo numero (ECMA-376 § 18.8.30), nella forma italiana.
  const DI_SERIE = Object.freeze({
    0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '#,##0 €', 6: '#,##0 €', 7: '#,##0.00 €', 8: '#,##0.00 €',
    9: '0%', 10: '0.00%', 11: '0.00E+00', 12: 'General', 13: 'General', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
    18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0', 38: '#,##0',
    39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '#,##0 €', 43: '#,##0.00', 44: '#,##0.00 €', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0',
    48: '0.0E+0', 49: '@',
  });

  const intl = new Map();
  function scrivi(n, min, max, gruppi, interi = 1) {
    const k = `${min}:${max}:${gruppi ? 1 : 0}:${interi}`;
    let f = intl.get(k);
    if (!f) {
      f = new Intl.NumberFormat('it-IT', {
        minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: gruppi ? 'always' : false, minimumIntegerDigits: interi,
      });
      intl.set(k, f);
    }
    return f.format(n);
  }

  function generale(n) {
    const a = Math.abs(n);
    if (a !== 0 && (a >= 1e15 || a < 1e-9)) return String(Number(n.toPrecision(6))).replace('.', ',').replace('e', 'E');
    return scrivi(Number(n.toPrecision(15)), 0, 10, false);
  }

  // Il formato diviso nei suoi casi (positivo; negativo; zero), letto una volta sola.
  const letti = new Map();
  function leggi(nf) {
    let v = letti.get(nf);
    if (v) return v;
    const casi = [[]];
    const s = String(nf || 'General');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const qui = casi[casi.length - 1];
      if (c === ';') casi.push([]);
      else if (c === '"') { const j = s.indexOf('"', i + 1); qui.push({ l: s.slice(i + 1, j < 0 ? s.length : j) }); i = j < 0 ? s.length : j; }
      else if (c === '\\') { i++; qui.push({ l: s[i] || '' }); }
      else if (c === '_') { i++; qui.push({ l: ' ' }); }
      else if (c === '*') i++;
      else if (c === '[') {
        const j = s.indexOf(']', i);
        const dentro = s.slice(i + 1, j < 0 ? s.length : j);
        if (/^(h+|m+|s+)$/i.test(dentro)) qui.push({ p: dentro.toLowerCase() });
        else if (dentro[0] === '$') qui.push({ l: dentro.slice(1).split('-')[0] });
        else if (/^[<>=]/.test(dentro)) qui.condizione = true;
        i = j < 0 ? s.length : j;
      } else qui.push({ c });
    }
    v = casi.map((parti) => {
      const nudo = parti.map((x) => (x.c != null ? x.c : ' ')).join('');
      const data = parti.some((x) => x.p) || (!/general/i.test(nudo) && /[ymdhs]/i.test(nudo) && !/[#0?]\s*[#0?]*\s*$/.test(nudo.replace(/s\.0+/gi, 's')));
      return { parti, nudo, data, generale: /general|standard/i.test(nudo), testo: nudo.includes('@') };
    });
    v.condizione = casi.some((x) => x.condizione);
    letti.set(nf, v);
    return v;
  }

  const eData = (nf) => leggi(nf)[0].data;

  // Da giorni a data: il 29 febbraio 1900 dei fogli non è mai esistito, e i numeri fino a 60 ne tengono conto.
  function aData(n, dal1904) {
    const giorni = dal1904 ? n + 1462 : n;
    return new Date(Math.round((giorni - 25569 + (giorni < 60 ? 1 : 0)) * 86400000));
  }
  const daData = (a, m, g, h = 0, mi = 0, s = 0) => {
    const ms = Date.UTC(a, m - 1, g, h, mi, s);
    const d = new Date(ms);
    if (d.getUTCMonth() !== m - 1 || d.getUTCDate() !== g || h > 23 || mi > 59 || s > 59) return NaN;
    const n = ms / 86400000 + 25569;
    return n < 60 ? n - 1 : n;
  };

  const due = (n) => String(n).padStart(2, '0');

  function scriviData(n, caso, dal1904) {
    const d = aData(n, dal1904);
    if (Number.isNaN(d.getTime())) return '—';
    const pezzi = [];
    for (const x of caso.parti) {
      if (x.l != null) { pezzi.push({ l: x.l }); continue; }
      if (x.p) { pezzi.push({ durata: x.p }); continue; }
      const u = pezzi[pezzi.length - 1];
      const c = x.c.toLowerCase();
      if (/[ymdhs]/.test(c) && u && u.t && u.t[0] === c) u.t += c;
      else if (/[ymdhs]/.test(c)) pezzi.push({ t: c });
      else pezzi.push({ l: x.c });
    }
    const intero = pezzi.map((x) => x.t || x.l || '').join('');
    const am = /am\/pm|a\/p/i.test(intero.replace(/m+/gi, 'm'));
    const tempi = pezzi.filter((x) => x.t || x.durata);
    let out = '';
    const secondi = Math.round(n * 86400);
    for (const x of pezzi) {
      if (x.l != null) { out += x.l; continue; }
      if (x.durata) { out += x.durata[0] === 'h' ? String(Math.floor(secondi / 3600)) : x.durata[0] === 'm' ? String(Math.floor(secondi / 60)) : String(secondi); continue; }
      const l = x.t.length;
      if (x.t[0] === 'y') out += l > 2 ? String(d.getUTCFullYear()) : due(d.getUTCFullYear() % 100);
      else if (x.t[0] === 'd') out += l === 1 ? d.getUTCDate() : l === 2 ? due(d.getUTCDate()) : l === 3 ? GIORNI[d.getUTCDay()].slice(0, 3) : GIORNI[d.getUTCDay()];
      else if (x.t[0] === 'h') { const h = am ? (d.getUTCHours() % 12) || 12 : d.getUTCHours(); out += l > 1 ? due(h) : h; }
      else if (x.t[0] === 's') out += l > 1 ? due(d.getUTCSeconds()) : d.getUTCSeconds();
      else {
        // «m» sono i minuti accanto a ore e secondi, i mesi altrove.
        const i = tempi.indexOf(x);
        const prima = tempi[i - 1];
        const dopo = tempi[i + 1];
        const minuti = l < 3 && ((prima && (prima.t || prima.durata)[0] === 'h') || (dopo && (dopo.t || dopo.durata)[0] === 's'));
        if (minuti) out += l > 1 ? due(d.getUTCMinutes()) : d.getUTCMinutes();
        else out += l === 1 ? d.getUTCMonth() + 1 : l === 2 ? due(d.getUTCMonth() + 1) : l === 3 ? MESI[d.getUTCMonth()].slice(0, 3) : MESI[d.getUTCMonth()];
      }
    }
    if (am) out = out.replace(/a\d*\/p\d*/i, d.getUTCHours() < 12 ? 'AM' : 'PM').replace(/(AM|PM)\d*/, '$1');
    return out.trim();
  }

  function scriviNumero(n, caso, conSegno) {
    const nudo = caso.nudo;
    const m = /[#0?][#0?,. ]*[#0?]|[#0?]/.exec(nudo);
    if (!m || nudo.includes('/')) return m ? generale(n) : null;
    // Come i fogli: prima le 15 cifre che contano, poi i decimali. Dal valore grezzo un mezzo centesimo calcolato
    // (37658.034999999996) si arrotonderebbe in giù.
    const quindici = (v) => Number(v.toPrecision(15));
    let x = quindici(Math.abs(n));
    if (nudo.includes('%')) x = quindici(x * 100);
    const schema = m[0].replace(/ /g, '');
    const dopo = nudo.slice(m.index + m[0].length);
    const mila = /^,+/.exec(dopo);
    if (mila) x = quindici(x / 1000 ** mila[0].length);
    const [intera, dec = ''] = schema.split('.');
    const esp = /^E[+-]?0+/i.exec(dopo);
    let cifre;
    if (esp) {
      const e = x === 0 ? 0 : Math.floor(Math.log10(x));
      cifre = `${scrivi(quindici(x / 10 ** e),dec.length, dec.length, false)}E${e < 0 ? '-' : '+'}${due(Math.abs(e))}`;
    } else {
      const min = (dec.match(/0/g) || []).length;
      cifre = scrivi(x, min, dec.length, intera.includes(','), Math.max(1, Math.min(21, (intera.match(/0/g) || []).length)));
    }
    let out = '';
    let messo = false;
    let pos = 0;
    for (const p of caso.parti) {
      const k = pos++;
      if (k >= m.index && k < m.index + m[0].length) { if (!messo) { out += cifre; messo = true; } continue; }
      if (p.l != null) { out += p.l; continue; }
      if (esp && k < m.index + m[0].length + esp[0].length) continue;
      if (mila && k < m.index + m[0].length + mila[0].length) continue;
      out += p.c;
    }
    out = out.trim();
    const zero = !/[1-9]/.test(cifre);
    return conSegno && n < 0 && !zero ? `-${out}` : out;
  }

  /** Il testo di un numero col suo formato. */
  function formatta(n, nf = 'General', dal1904 = false) {
    if (!Number.isFinite(n)) return '—';
    const casi = leggi(nf);
    if (casi.condizione) return generale(n);
    const i = n < 0 && casi.length > 1 ? 1 : n === 0 && casi.length > 2 ? 2 : 0;
    const caso = casi[i];
    if (caso.data) return scriviData(n, caso, dal1904);
    if (caso.generale || caso.testo) return generale(n);
    const s = scriviNumero(n, caso, i === 0);
    // Un caso di sole parole («zero», o vuoto per nascondere) è ciò che il foglio mostra.
    return s == null ? caso.parti.map((x) => x.l ?? x.c).join('').trim() : s;
  }

  global.SN_FOGLIO_FORMATI = Object.freeze({ DI_SERIE, MESI, formatta, eData, aData, daData });
})(typeof globalThis !== 'undefined' ? globalThis : self);
