// Il testo VISIBILE di una selezione, con gli a capo che la pagina mostra (<br>, confini di blocco): mai parole attaccate.
// Non decide cosa farne: lo usano il menu del tasto destro e le azioni sulla selezione (extractContext.js).
// Prova: tests/selezione-con-a-capo.spec.mjs (#2633).

(function (global) {
  'use strict';

  function nodoVisibile(node) {
    let el = node.parentElement;
    while (el) {
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return false;
      if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none') return false;
      if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      // Pattern sr-only: elemento clippato di 1×1px con overflow hidden
      const r = el.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1 && (cs.overflow === 'hidden' || cs.clip !== 'auto')) return false;
      el = el.parentElement;
    }
    return true;
  }

  // Va a capo da sé tutto ciò che non scorre nella riga: blocchi, voci di elenco, celle, righe, flex e grid.
  function vaACapo(el, memo) {
    if (memo.has(el)) return memo.get(el);
    const d = window.getComputedStyle(el).display || 'inline';
    const si = !(d.startsWith('inline') || d.startsWith('ruby') || d === 'contents');
    memo.set(el, si);
    return si;
  }

  function bloccoDi(node, memo) {
    let el = node.parentElement;
    while (el && !vaACapo(el, memo)) el = el.parentElement;
    return el;
  }

  function testoReso(sel) {
    sel = sel || window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return '';
    const range = sel.getRangeAt(0);
    const cac = range.commonAncestorContainer;
    const root = cac.nodeType === Node.ELEMENT_NODE ? cac : cac.parentElement;
    if (!root) return '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === Node.TEXT_NODE || n.nodeName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    const memo = new Map();
    let out = '';
    let bloccoPrima;
    let node;
    while ((node = walker.nextNode())) {
      const nr = document.createRange();
      nr.selectNode(node);
      if (range.compareBoundaryPoints(Range.END_TO_START, nr) >= 0) continue;
      if (range.compareBoundaryPoints(Range.START_TO_END, nr) <= 0) continue;
      if (!nodoVisibile(node)) continue;
      if (node.nodeType !== Node.TEXT_NODE) {
        if (out) out += '\n';
        continue;
      }
      let t = node.nodeValue;
      if (node === range.startContainer && node === range.endContainer) {
        t = t.slice(range.startOffset, range.endOffset);
      } else if (node === range.startContainer) {
        t = t.slice(range.startOffset);
      } else if (node === range.endContainer) {
        t = t.slice(0, range.endOffset);
      }
      const blocco = bloccoDi(node, memo);
      if (out && blocco !== bloccoPrima && !out.endsWith('\n')) out += '\n';
      bloccoPrima = blocco;
      out += t;
    }
    return out;
  }

  global.SN_TESTO_SELEZIONE = { testoReso, nodoVisibile };
})(typeof globalThis !== 'undefined' ? globalThis : self);
