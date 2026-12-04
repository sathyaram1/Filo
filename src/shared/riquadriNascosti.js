// I riquadri nascosti col tasto destro, ricordati per sito (#576.2): una stringa per voce, «sito\tselettore\tnota», così
// l'elenco passa per le strade di tutti gli elenchi (chat, registro dei cambi, Sicurezza). Niente DOM, niente Electron.
// Regole: tests/unit/riquadriNascosti.test.mjs.

(function (global) {
  'use strict';

  const SEP = '\t';
  const MAX_SELETTORE = 1000;
  const MAX_NOTA = 80;
  // Solo i pezzi che il content script scrive (tag, #id, .classe, :nth-of-type(n), « > »): un selettore arriva da una
  // pagina e finisce in un foglio di stile, dove una graffa aprirebbe regole sue.
  const SELETTORE_BUONO = /^[A-Za-z0-9_#.:()> -]+$/;

  function stessoSito() {
    return global.SN_STESSO_SITO || (typeof require === 'function' ? require('./stessoSito.js') : null);
  }
  function nomiSito() {
    return global.SN_NOMI_SITO || (typeof require === 'function' ? require('./nomiSito.js') : null);
  }

  function selettoreBuono(s) {
    const t = String(s == null ? '' : s).trim();
    return !!t && t.length <= MAX_SELETTORE && SELETTORE_BUONO.test(t) && !/^[>]|[>]\s*$/.test(t);
  }

  function pulisciNota(n) {
    const t = Array.from(String(n == null ? '' : n).replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim());
    return t.length > MAX_NOTA ? `${t.slice(0, MAX_NOTA - 1).join('')}…` : t.join('');
  }

  // La voce da salvare per il riquadro `selettore` della pagina `url`, o '' se non si può (pagina non web, selettore strano).
  function voce(url, selettore, nota) {
    const S = stessoSito();
    const sito = S ? S.sitoDi(url) : '';
    if (!sito || !/^https?:/i.test(String(url || '')) || !selettoreBuono(selettore)) return '';
    return [sito, String(selettore).trim(), pulisciNota(nota)].join(SEP);
  }

  function leggi(v) {
    if (typeof v !== 'string') return null;
    const [sito, selettore, nota = ''] = v.split(SEP);
    if (!sito || !selettoreBuono(selettore)) return null;
    return { sito, selettore, nota };
  }

  // I selettori da nascondere sulla pagina `url`.
  function selettoriPer(voci, url) {
    const S = stessoSito();
    if (!S || !Array.isArray(voci)) return [];
    const out = [];
    for (const x of voci) {
      const r = leggi(x);
      if (r && S.voceSalvata(url, [r.sito]) && !out.includes(r.selettore)) out.push(r.selettore);
    }
    return out;
  }

  // Una regola per selettore: un selettore che il motore non capisce non spegne gli altri. `cancello`: un attributo che,
  // messo sulla radice, spegne il foglio (un foglio inserito non si toglie in modo affidabile, come per la pubblicità).
  function css(selettori, cancello = '') {
    const g = /^data-filo-[a-z0-9-]+$/.test(String(cancello)) ? `html:not([${cancello}]) ` : '';
    return (Array.isArray(selettori) ? selettori : []).filter(selettoreBuono)
      .map((s) => `${g}${s} { display: none !important; }`).join('\n');
  }

  // Come la legge una persona: «sito.it: Offerte del giorno».
  function leggibile(v) {
    const r = leggi(v);
    if (!r) return String(v || '');
    const N = nomiSito();
    const sito = N && N.leggibile ? N.leggibile(r.sito) : r.sito;
    return r.nota ? `${sito}: «${r.nota}»` : `${sito}: un riquadro`;
  }

  // L'elenco senza le voci dei siti `siti` (togliere dalla chat è per sito).
  function senzaSiti(voci, siti) {
    const S = stessoSito();
    const via = (Array.isArray(siti) ? siti : []).filter(Boolean);
    return (Array.isArray(voci) ? voci : []).filter((x) => {
      const r = leggi(x);
      if (!r) return false;
      return !via.some((s) => r.sito === s || (S && S.voceSalvata(`https://${r.sito}/`, [s])));
    });
  }

  const api = { voce, leggi, selettoriPer, css, leggibile, senzaSiti, selettoreBuono };
  global.SN_RIQUADRI_NASCOSTI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
