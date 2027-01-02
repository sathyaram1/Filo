// Le righe della lista di Domande nel DOM: l'aggiornamento al loro posto e le parole cercate messe in evidenza.
// Che righe ci sono lo decide manageDomande.js. Prove: tests/manage-domande.spec.mjs, tests/manage-search.spec.mjs.

(function () {
  'use strict';

  // La lista si aggiorna al suo posto (#1331): una riga che c'era resta lo stesso nodo, così un clic a metà (giù sulla
  // riga di prima, su sulla rifatta), il fuoco e il puntatore sopra non si perdono a una rilettura.
  function morfa(v, n) {
    if (v.nodeType !== n.nodeType || v.nodeName !== n.nodeName) { v.replaceWith(n); return n; }
    if (v.nodeType === 3) { if (v.nodeValue !== n.nodeValue) v.nodeValue = n.nodeValue; return v; }
    if (v.nodeType !== 1) return v;
    for (const a of Array.from(v.attributes)) if (!n.hasAttribute(a.name)) v.removeAttribute(a.name);
    for (const a of Array.from(n.attributes)) if (v.getAttribute(a.name) !== a.value) v.setAttribute(a.name, a.value);
    if (v.nodeName === 'INPUT') { v.checked = n.checked; v.indeterminate = n.indeterminate; }
    const vf = Array.from(v.childNodes);
    const nf = Array.from(n.childNodes);
    nf.forEach((x, i) => { if (vf[i]) morfa(vf[i], x); else v.appendChild(x); });
    for (const x of vf.slice(nf.length)) x.remove();
    return v;
  }
  function chiaveNodo(n) {
    if (n.dataset.id) return `d:${n.dataset.id}`;
    if (n.dataset.gruppo) return `g:${n.dataset.gruppo}`;
    return `p:${n.textContent}`;
  }
  function rimetti(lista, nuove) {
    const prima = Array.from(lista.children);
    const att = document.activeElement;
    const conFuoco = att && att !== lista && lista.contains(att) ? prima.findIndex((n) => n.contains(att)) : -1;
    const voluti = new Set(nuove.map(chiaveNodo));
    const vecchie = new Map();
    for (const n of prima) {
      const k = chiaveNodo(n);
      if (voluti.has(k) && !vecchie.has(k)) vecchie.set(k, n); else n.remove();
    }
    let cursore = lista.firstElementChild;
    for (const n of nuove) {
      const v = vecchie.get(chiaveNodo(n));
      const nodo = v && v.nodeName === n.nodeName ? morfa(v, n) : n;
      if (nodo === cursore) cursore = cursore.nextElementSibling;
      else lista.insertBefore(nodo, cursore);
    }
    // Chiusa la riga che aveva il fuoco, lo prende quella venuta al suo posto: la tastiera non riparte dall'inizio.
    if (conFuoco >= 0 && !lista.contains(document.activeElement)) {
      const ora = Array.from(lista.children);
      const da = Math.min(conFuoco, ora.length - 1);
      const vicina = ora.slice(da).concat(ora.slice(0, da).reverse()).find((n) => n.tabIndex >= 0);
      if (vicina) vicina.focus({ preventScroll: true });
    }
  }

  const EVIDENZA = 'mg-trovate';
  // Un campo di testo ha il suo contenuto fuori dal DOM, e un pulsante non è testo della domanda.
  const SALTA = 'textarea, input, button, script, style';

  /**
   * Mette in evidenza `parole` (già senza accenti e minuscole) nei testi dentro `radici`, senza toccare i nodi: la lista
   * si aggiorna al suo posto e un segno dentro le righe la rifarebbe. Senza parole toglie tutto.
   */
  function evidenzia(radici, parole) {
    if (!window.CSS || !CSS.highlights || typeof Highlight !== 'function') return;
    const piana = window.SN_MANAGE_SEARCH.piana;
    const range = [];
    for (const radice of parole && parole.length ? radici.filter(Boolean) : []) {
      const w = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.nodeValue.trim() || n.parentElement.closest(SALTA)) continue;
        // Togliere gli accenti cambia le lunghezze: ogni lettera piana ricorda da dove viene.
        let testo = '';
        const da = [];
        for (let i = 0; i < n.nodeValue.length; i++) for (const c of piana(n.nodeValue[i])) { testo += c; da.push(i); }
        for (const p of parole) {
          for (let k = testo.indexOf(p); k >= 0; k = testo.indexOf(p, k + p.length)) {
            const r = new Range();
            r.setStart(n, da[k]);
            r.setEnd(n, da[k + p.length - 1] + 1);
            range.push(r);
          }
        }
      }
    }
    if (range.length) CSS.highlights.set(EVIDENZA, new Highlight(...range)); else CSS.highlights.delete(EVIDENZA);
  }

  window.SN_MG_DOMANDE_RIGHE = { rimetti, evidenzia };
})();
