// Le etichette dei codici con le maiuscole («Codice Abbonamento», «Event code:», #1834): dalla forma non si distinguono
// dal nome di un servizio («Telegram code»). Le usa pavimento.js, che ne ha le regole; le parole comuni arrivano dal
// dizionario di Filo (nomiComuni.js), e senza restano coperte. Prove: tests/unit/pavimentoEtichetteMaiuscole.test.mjs.

(function (global) {
  'use strict';

  const nomiComuni = new Set();
  // Le parole maiuscole attaccate prima del nome sono dello stesso nome: «Steam Guard code».
  const MAIUSCOLE_PRIMA = /(?<![\p{L}\p{N}.&'’-])(?:\p{Lu}[\p{L}\p{N}&'’-]*(?:\.[\p{L}\p{N}]+)*[ \t]+)+$/u;
  // In «Crypto.com code» e «6-Digit code» la parola prima di «code» è un pezzo di un'altra.
  const PEZZO_DI_PAROLA = /[\p{L}\p{N}.'’&_@/-]$/u;
  // «Il codice di Anna» in mezzo alla frase è di una persona, anche se il nome sta nel dizionario.
  const DI_UNA_PERSONA = /^(?:codic[ei]\s+di|[Cc]odes?\s+of)\s+\p{Lu}\p{Ll}/u;
  // Davanti a «code» in testa alla riga non dicono di che cosa è il codice: «Enter code: 482913», «Valid code», «Ton code».
  const NON_E_UN_NOME = new RegExp('^(?:use|enter|insert|type|input|get|got|send|sent|resend|copy|paste|scan|show|submit|apply|add|give|provide'
    + '|request|need|have|here|and|with|see|read|dial|tap|press|say|tell|text|ask|not|any|some|each|every|correct|wrong|right|valid|invalid'
    + '|last|first|next|current|old|other|another|final|full|short|long|only|generated|received|requested|expired'
    + '|corrett[oi]|sbagliat[oi]|valid[oi]|generat[oi]|richiest[oi]|inserit[oi]|digitat[oi]|complet[oi]|attuale|corrente|ultimo|primo'
    + '|der|die|das|den|dem|des|une?|les|per|con|che|non|qui)$');

  /**
   * Il lettore delle etichette con le maiuscole: `forme` sono quelle minuscole del pavimento (il nome nel gruppo 1 o 2),
   * `esclusa(parola)` dice una parola che qui non è il nome di niente. → prima => il match, o null.
   */
  function lettore(forme, esclusa) {
    const larghe = forme.map((re) => new RegExp(re.source, 'i'));
    return (prima) => {
      if (!nomiComuni.size) return null;
      let m = null;
      for (const re of larghe) { m = re.exec(prima); if (m) break; }
      const nome = m && (m[1] || m[2]);
      if (!nome || DI_UNA_PERSONA.test(m[0])) return null;
      const testa = prima.slice(0, m.index);
      const basso = nome.toLowerCase();
      if (PEZZO_DI_PAROLA.test(testa) || NON_E_UN_NOME.test(basso) || esclusa(basso)) return null;
      const davanti = /^codic/i.test(m[0]) ? null : MAIUSCOLE_PRIMA.exec(testa);
      const tutte = [basso, ...(davanti ? davanti[0].toLowerCase().trim().split(/\s+/) : [])];
      return tutte.every((w) => nomiComuni.has(w)) ? m : null;
    };
  }

  // Le parole da chiedere al dizionario prima di oscurare: quelle vicine a «codice» e «code», comprese quelle che non
  // servono. L'etichetta la decide il lettore.
  const VICINO_A_CODICE = /(?:codic[ei]|codes?)(?![\p{L}\p{N}])/giu;
  function paroleDaRiconoscere(s) {
    const out = new Set();
    for (const m of s.matchAll(VICINO_A_CODICE)) {
      const vicino = s.slice(Math.max(0, m.index - 80), m.index + m[0].length + 60);
      if (!/\p{Lu}/u.test(vicino)) continue;
      for (const w of vicino.match(/\p{L}[\p{L}\p{N}&'’.-]*/gu) || []) {
        const p = w.toLowerCase().replace(/^(?:l|dell)['’]/, '').replace(/[.'’-]+$/, '');
        if (p.length > 1 && p.length <= 40) out.add(p);
      }
    }
    return [...out];
  }

  // → true se c'era una parola nuova.
  function impara(parole) {
    const prima = nomiComuni.size;
    for (const p of parole || []) nomiComuni.add(String(p));
    return nomiComuni.size !== prima;
  }

  global.SN_ETICHETTE_MAIUSCOLE = { lettore, paroleDaRiconoscere, impara };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_ETICHETTE_MAIUSCOLE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
