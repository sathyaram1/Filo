// Il testo che l'utente scrive in un campo, confrontato con quello che la pagina mostra e con quello che una richiesta
// porta, in un posto solo: quali caratteri non si vedono, e quando un testo è arrivato al sito. Logica pura; prove in
// tests/unit/testoScritto.test.mjs.

(function (global) {
  'use strict';

  // Gli editor ricchi li lasciano nel testo, anche quando sono vuoti.
  const INVISIBILI = '\\u200b-\\u200d\\u2060\\ufeff';
  const SPAZI = new RegExp(`[\\s${INVISIBILI}]+`, 'g');
  // I due che uniscono (le faccine composte, il persiano) restano fra due caratteri che si vedono.
  const VIA = new RegExp(`[\\u200b\\u2060\\ufeff]|(?<![^\\s${INVISIBILI}])[\\u200c\\u200d]|[\\u200c\\u200d](?![^\\s${INVISIBILI}])`, 'g');

  const senzaInvisibili = (s) => String(s == null ? '' : s).replace(VIA, '');
  const compatto = (s) => String(s == null ? '' : s).replace(SPAZI, '');

  // Dove cade, in `grezzo`, il carattere `k` di senzaInvisibili(grezzo).
  function postoGrezzo(grezzo, k) {
    let posto = k;
    for (const m of grezzo.matchAll(VIA)) {
      if (m.index >= posto) break;
      posto++;
    }
    return Math.min(posto, grezzo.length);
  }

  // Solo lettere e cifre minuscole: il sito può averlo mandato in Markdown, in HTML o con le maiuscole sue.
  const essenziale = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

  // `inviato` (il testo di una richiesta, già ridotto) porta `testo`: intero, o riga per riga.
  function porta(inviato, testo, righe = String(testo).split(/\r\n|\r|\n/)) {
    const tutto = essenziale(testo);
    if (tutto && inviato.includes(tutto)) return true;
    const r = righe.map(essenziale).filter(Boolean);
    return r.length > 0 && r.every((x) => inviato.includes(x));
  }

  // Lo stesso testo ha la stessa impronta nella pagina e nel main: il testo non viaggia per essere confrontato.
  function impronta(s) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  }

  global.SN_TESTO_SCRITTO = { senzaInvisibili, compatto, postoGrezzo, essenziale, porta, impronta };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_TESTO_SCRITTO;
})(typeof globalThis !== 'undefined' ? globalThis : self);
