// Come si cambia un .odt: l'adattatore per modifica.js, le caselle, la firma, e la copia che esce, dove si riscrive solo
// il testo (content.xml) e il manifesto se c'è un'immagine nuova.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const S = global.SN_DOC_DOCX_STILI;
  const { figlio, figli, attr } = X;
  const NS = {
    text: 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', style: 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
    fo: 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0', draw: 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0',
    svg: 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0', xlink: 'http://www.w3.org/1999/xlink',
    field: 'urn:openoffice:names:experimental:ooo-ms-interop:xmlns:field:1.0',
    office: 'urn:oasis:names:tc:opendocument:xmlns:office:1.0', loext: 'urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0',
  };
  const nodo = (d, nome, attributi = {}) => {
    const e = d.createElementNS(NS[nome.split(':')[0]], nome);
    for (const [k, v] of Object.entries(attributi)) e.setAttributeNS(NS[k.split(':')[0]], k, String(v));
    return e;
  };
  // Un formato è uno stile del file: questi li mette Filo, uno per scelta, solo quando servono.
  const FORMATI = {
    b: [['FiloGrassetto', { 'fo:font-weight': 'bold' }], ['FiloNonGrassetto', { 'fo:font-weight': 'normal' }]],
    i: [['FiloCorsivo', { 'fo:font-style': 'italic' }], ['FiloNonCorsivo', { 'fo:font-style': 'normal' }]],
    u: [['FiloSottolineato', { 'style:text-underline-style': 'solid', 'style:text-underline-width': 'auto', 'style:text-underline-color': 'font-color' }], ['FiloNonSottolineato', { 'style:text-underline-style': 'none' }]],
  };

  function collega(doc) {
    const d = doc.xml;
    // Chi esporta .odt senza stili (script, siti) non mette la sezione: la si crea al suo posto, prima del testo.
    const automatici = figlio(d.documentElement, 'automatic-styles')
      || d.documentElement.insertBefore(nodo(d, 'office:automatic-styles'), figlio(d.documentElement, 'body'));
    function dichiara(nome, famiglia, quale, proprieta) {
      if (doc.stiliNomi.has(`c:${famiglia}/${nome}`)) return;
      const s = nodo(d, 'style:style', { 'style:name': nome, 'style:family': famiglia });
      s.appendChild(nodo(d, `style:${quale}`, proprieta));
      automatici.appendChild(s);
      doc.stiliNomi.set(`c:${famiglia}/${nome}`, s);
    }
    // Riaperto il documento, le modifiche conservate usano stili che il file non ha: si dichiarano da capo.
    for (const l of Object.values(FORMATI)) for (const [n, p] of l) dichiara(n, 'text', 'text-properties', p);
    dichiara('FiloFirma', 'graphic', 'graphic-properties', { 'style:wrap': 'run-through', 'style:run-through': 'foreground', 'style:vertical-pos': 'from-top', 'style:vertical-rel': 'paragraph', 'style:horizontal-pos': 'from-left', 'style:horizontal-rel': 'paragraph' });

    const togliVuoti = (n) => {
      for (let e = n; e && ['span', 'a'].includes(e.localName) && !e.firstChild;) { const su = e.parentNode; e.remove(); e = su; }
    };
    const A = {
      testoDopo() {},
      inCorsa: () => true,
      nuovoTesto(P, dopo, t) {
        const n = d.createTextNode(t);
        if (dopo) dopo.parentNode.insertBefore(n, dopo);
        else {
          const ultimo = [...P.children].reverse().find((e) => e.localName === 'span');
          (ultimo && ultimo === P.lastChild ? ultimo : P).appendChild(n);
        }
        return n;
      },
      speciale: (_P, quale) => nodo(d, quale === 'tab' ? 'text:tab' : 'text:line-break'),
      avvolgi: (el) => el,
      cima: (P) => (P.parentNode.localName === 'list-item' ? P.parentNode : P),
      guscio(el) { const c = el.cloneNode(false); c.removeAttribute('xml:id'); if (c.localName === 'list-item') c.removeAttributeNS(NS.text, 'start-value'); return c; },
      indivisibile(P, n) { for (let e = n; e && e !== P; e = e.parentNode) if (e.localName === 'content-control') return true; return false; },
      dopoDivisione(P, P2, inFondo) {
        if (!inFondo || P2.localName !== 'h') return;
        const p = nodo(d, 'text:p', { 'text:style-name': 'Text_20_body' });
        P2.replaceWith(p);
      },
      unibili(P, P2) {
        if (!P || !P2) return false;
        if (P.nextElementSibling === P2) return true;
        // Due voci dello stesso elenco si uniscono come due paragrafi.
        const a = P.parentNode;
        const b = P2.parentNode;
        return a.localName === 'list-item' && a.nextElementSibling === b && b.localName === 'list-item' && a.lastElementChild === P && b.children.length === 1;
      },
      togliParagrafo(P) { const su = P.parentNode; P.remove(); if (su.localName === 'list-item' && !su.children.length) su.remove(); },
      corpoDi: (P) => [...P.childNodes],
      pulisci(n) { const su = n.parentNode; n.remove(); togliVuoti(su); },
      valoreMesso(p) { p.controllo.setAttributeNS(NS.loext, 'loext:showing-place-holder', 'false'); },
      // Il testo d'esempio di un controllo se ne va intero, col grigio dei segnaposto.
      scriviControllo(p, t) {
        const giro = d.createTreeWalker(p.controllo, NodeFilter.SHOW_TEXT);
        const testi = [];
        for (let n = giro.nextNode(); n; n = giro.nextNode()) testi.push(n);
        let su = testi[0].parentNode;
        while (su !== p.controllo && su.localName === 'span' && /place_?.*holder|segnaposto/i.test(attr(su, 'text:style-name') || '')) su = su.parentNode;
        testi.forEach((n) => { const q = n.parentNode; n.remove(); if (q !== su) togliVuoti(q); });
        su.appendChild(d.createTextNode(t));
        this.valoreMesso(p);
      },
      scriviIntero(p, t) {
        const n = p.el;
        const soloTesto = (v) => { for (const x of [...n.childNodes]) if (x.nodeType === 3) x.remove(); if (v) n.appendChild(d.createTextNode(v)); };
        if (n.localName === 'placeholder') {
          // Finché si lavora resta un segnaposto, col testo che aveva: svuotato, torna quello. Nella copia è testo e basta.
          const era = n.getAttribute('filo-era') ?? n.textContent;
          if (t) n.setAttribute('filo-era', era); else n.removeAttribute('filo-era');
          soloTesto(t || era);
        } else if (n.localName === 'drop-down') {
          for (const x of figli(n, 'label')) if (t && (attr(x, 'text:value') || '').trim() === t) x.setAttributeNS(NS.text, 'text:current-selected', 'true'); else x.removeAttributeNS(NS.text, 'current-selected');
          soloTesto(t);
        } else if (n.localName === 'fieldmark') {
          const di = (nome) => figli(n, 'param').filter((x) => attr(x, 'field:name') === nome);
          di('Dropdown_Selected').forEach((x) => x.remove());
          const i = di('Dropdown_ListEntry').findIndex((x) => (attr(x, 'field:value') || '').trim() === t);
          if (t && i >= 0) n.appendChild(nodo(d, 'field:param', { 'field:name': 'Dropdown_Selected', 'field:value': i }));
        } else soloTesto(t);
      },
      stile(_P, nodi, cambi) {
        for (const [k, v] of Object.entries(cambi)) {
          const nome = FORMATI[k][v ? 0 : 1][0];
          for (const n of nodi) {
            const su = n.parentNode;
            // Il formato opposto messo prima da Filo si toglie, invece di impilarne un altro.
            if (su.localName === 'span' && FORMATI[k].some(([x]) => x === attr(su, 'text:style-name')) && su.childNodes.length === 1) { su.setAttributeNS(NS.text, 'text:style-name', nome); continue; }
            const s = nodo(d, 'text:span', { 'text:style-name': nome });
            su.insertBefore(s, n);
            s.appendChild(n);
          }
        }
      },
    };

    function casella(p) {
      if (p.come === 'car') {
        const t = p.el.textContent;
        p.el.textContent = t.slice(0, p.inizio) + S.barra(p.testo) + t.slice(p.inizio + p.lun);
        return;
      }
      const su = !p.su;
      if (p.come === 'fm') {
        for (const x of figli(p.el, 'param')) if (attr(x, 'field:name') === 'Checkbox_Checked') x.remove();
        p.el.appendChild(nodo(d, 'field:param', { 'field:name': 'Checkbox_Checked', 'field:value': su }));
        return;
      }
      p.el.setAttributeNS(NS.loext, 'loext:checked', su ? 'true' : 'false');
      p.el.setAttributeNS(NS.loext, 'loext:showing-place-holder', 'false');
      p.el.textContent = attr(p.el, su ? 'loext:checked-state' : 'loext:unchecked-state') || (su ? '☒' : '☐');
    }

    function firma(P, { nome, w, h, x, y }) {
      const f = nodo(d, 'draw:frame', { 'draw:style-name': 'FiloFirma', 'draw:name': `Firma ${Math.floor(Math.random() * 900000)}`, 'text:anchor-type': 'paragraph', 'svg:x': `${x}pt`, 'svg:y': `${y}pt`, 'svg:width': `${w}pt`, 'svg:height': `${h}pt` });
      f.appendChild(nodo(d, 'draw:image', { 'xlink:href': `Pictures/${nome}`, 'xlink:type': 'simple', 'xlink:show': 'embed', 'xlink:actuate': 'onLoad' }));
      P.insertBefore(f, P.firstChild);
      return f;
    }

    // Spazi doppi di nuovo in elementi: scritti com'erano, chi apre la copia ne vedrebbe uno solo.
    function conSpazi(radice) {
      const giro = radice.ownerDocument.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
      const testi = [];
      for (let n = giro.nextNode(); n; n = giro.nextNode()) testi.push(n);
      let ultimo = null;
      let dopoSpazio = true;
      for (const n of testi) {
        // Dentro un campo di immissione il formato vuole solo testo.
        if (['text-input', 'drop-down'].includes(n.parentElement.localName)) { dopoSpazio = false; continue; }
        const P = n.parentElement.closest('*|p, *|h');
        if (P !== ultimo) { ultimo = P; dopoSpazio = true; }
        const t = n.textContent;
        if (P && (/ {2}/.test(t) || (dopoSpazio && t.startsWith(' ')))) {
          const nuovi = [];
          t.split(/( +)/).forEach((x, i) => {
            if (!x) return;
            if (x[0] !== ' ') { nuovi.push(x); return; }
            const q = i === 1 && t.startsWith(' ') && dopoSpazio ? x.length : x.length - 1;
            if (q < x.length) nuovi.push(' ');
            if (!q) return;
            const s = radice.ownerDocument.createElementNS(NS.text, 'text:s');
            if (q > 1) s.setAttributeNS(NS.text, 'text:c', String(q));
            nuovi.push(s);
          });
          n.replaceWith(...nuovi);
        }
        if (t) dopoSpazio = t.endsWith(' ');
      }
    }

    async function esporta() {
      const copia = d.cloneNode(true);
      for (const n of [...copia.getElementsByTagNameNS(NS.text, 'placeholder')]) if (n.hasAttribute('filo-era')) n.replaceWith(n.textContent);
      conSpazi(X.giu(copia.documentElement, 'body', 'text'));
      const testo = X.scrivi(copia).replace(/<!--filo:\d+-->/g, '');
      const cambi = { 'content.xml': testo };
      const usate = [...doc.risorse.values()].filter((r) => testo.includes(r.dove));
      if (!usate.length) return cambi;
      const manifesto = await doc.zip.testo('META-INF/manifest.xml');
      for (const r of usate) cambi[r.dove] = r.dati;
      if (manifesto) {
        cambi['META-INF/manifest.xml'] = manifesto.replace(/<\/((?:\w+:)?)manifest>\s*$/, (m, p) => `${usate.map((r) => `<${p}file-entry ${p || 'manifest:'}full-path="${r.dove}" ${p || 'manifest:'}media-type="image/png"/>`).join('')}${m}`);
      }
      return cambi;
    }

    doc.risorse = new Map();
    const eFirma = (el) => el.localName === 'frame' && /^Firma \d+$/.test(attr(el, 'draw:name') || '');
    return Object.assign(doc, {
      modifica: global.SN_DOC_MODIFICA.crea(doc, A), adattatore: A, casella, firma, eFirma, esporta, xmlRadice: d,
      spostaFirma(el, { x, y, w, h }) {
        for (const [k, v] of [['x', x], ['y', y], ['width', w], ['height', h]]) if (v != null) el.setAttributeNS(NS.svg, `svg:${k}`, `${v}pt`);
      },
      aggiungiRisorsa(nome, dati) { if (!doc.risorse.has(nome)) doc.risorse.set(nome, { dati, dove: `Pictures/${nome}` }); },
    });
  }

  global.SN_DOC_ODT_MODIFICA = Object.freeze({ collega });
})(typeof globalThis !== 'undefined' ? globalThis : this);
