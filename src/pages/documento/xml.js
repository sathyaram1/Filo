// L'XML di un documento, per chi lo legge e per chi lo cambia: i nomi si confrontano senza lo spazio dei nomi, perché
// Word ne usa due per gli stessi elementi (quello normale e lo «Strict»), e le operazioni comuni ai due formati.

(function (global) {
  'use strict';

  const XMLNS = 'http://www.w3.org/2000/xmlns/';

  function leggi(testo) {
    // Un documento non dichiara entità sue: una dichiarazione è un modo di farne esplodere la lettura.
    const s = String(testo || '').replace(/^\uFEFF/, '').replace(/<!DOCTYPE[^>[]*(\[[^\]]*\])?[^>]*>/i, '');
    const d = new DOMParser().parseFromString(s, 'application/xml');
    if (!d.documentElement || d.getElementsByTagName('parsererror').length) throw Object.assign(new Error('xml'), { motivo: 'illeggibile' });
    return d;
  }

  function scrivi(doc) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${new XMLSerializer().serializeToString(doc.documentElement)}`;
  }

  function figlio(el, nome) {
    for (let n = el && el.firstElementChild; n; n = n.nextElementSibling) if (n.localName === nome) return n;
    return null;
  }
  function figli(el, nome) {
    const out = [];
    for (let n = el && el.firstElementChild; n; n = n.nextElementSibling) if (!nome || n.localName === nome) out.push(n);
    return out;
  }
  function giu(el, ...nomi) {
    let n = el;
    for (const x of nomi) { n = figlio(n, x); if (!n) return null; }
    return n;
  }
  function dentro(el, nome) {
    if (!el) return null;
    const l = el.getElementsByTagNameNS('*', nome);
    return l.length ? l[0] : null;
  }

  // «w:val», «fo:color»: prima col prefisso solito, poi col solo nome (un file può dichiarare prefissi suoi).
  function attr(el, nome) {
    if (!el) return null;
    const v = el.getAttribute(nome);
    if (v != null) return v;
    const corto = nome.slice(nome.indexOf(':') + 1);
    for (const a of el.attributes) if (a.localName === corto && a.namespaceURI !== XMLNS) return a.value;
    return null;
  }
  const num = (el, nome) => { const v = parseFloat(attr(el, nome)); return Number.isFinite(v) ? v : null; };

  // Un elemento «dello stesso vocabolario» di un altro: stesso spazio dei nomi e stesso prefisso.
  function crea(come, nome, attributi = {}) {
    const p = come.prefix ? `${come.prefix}:` : '';
    const e = come.ownerDocument.createElementNS(come.namespaceURI, p + nome);
    for (const [k, v] of Object.entries(attributi)) e.setAttributeNS(come.namespaceURI, p + k, String(v));
    return e;
  }

  // Un frammento conservato torna nel documento senza le dichiarazioni dei nomi che si era portato per stare da solo.
  function daTesto(testo, doc) {
    const e = doc.importNode(leggi(testo).documentElement, true);
    const giro = [e, ...e.getElementsByTagName('*')];
    for (const x of giro) for (const a of [...x.attributes]) if (a.namespaceURI === XMLNS) x.removeAttributeNode(a);
    return e;
  }
  const inTesto = (el) => new XMLSerializer().serializeToString(el);

  // Tutto ciò che sta da `nodo` in poi, dentro `cima`, passa in una copia di `cima` messa subito dopo. `guscio` copia un
  // antenato vuoto con le sue proprietà. → la copia.
  function dividiDa(nodo, cima, guscio) {
    let n = nodo;
    let destro = null;
    while (n !== cima) {
      const padre = n.parentNode;
      const copia = guscio(padre);
      if (destro) copia.appendChild(destro);
      let s = destro ? n.nextSibling : n;
      while (s) { const poi = s.nextSibling; copia.appendChild(s); s = poi; }
      destro = copia;
      n = padre;
    }
    cima.parentNode.insertBefore(destro, cima.nextSibling);
    return destro;
  }

  global.SN_DOC_XML = Object.freeze({ leggi, scrivi, figlio, figli, giu, dentro, attr, num, crea, daTesto, inTesto, dividiDa });
})(typeof globalThis !== 'undefined' ? globalThis : this);
