// Come si cambia un .docx: l'adattatore per modifica.js, le caselle, la firma, e la copia che esce, dove si riscrive solo
// la parte del testo (e quelle che dichiarano un'immagine nuova).

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const S = global.SN_DOC_DOCX_STILI;
  const { figlio, figli, attr, crea } = X;
  const XML = 'http://www.w3.org/XML/1998/namespace';
  const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
  const EMU = 12700;
  // L'ordine che lo schema di Word vuole dentro le proprietà del testo: fuori posto, Word dice che il file è rovinato.
  const ORDINE = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u'];

  function adattatore(doc) {
    const { stili } = doc;
    const corsaDi = (n) => { for (let e = n.parentNode; e && e.nodeType === 1; e = e.parentNode) { if (e.localName === 'r') return e; if (e.localName === 'p') return null; } return null; };
    const togliVuoti = (n) => {
      // Una corsa rimasta senza niente, o un collegamento senza corse, se ne va con l'ultimo pezzo.
      for (let e = n; e && ['r', 'hyperlink', 'ins', 'smartTag'].includes(e.localName);) {
        if ([...e.children].some((c) => c.localName !== 'rPr' && c.localName !== 'lastRenderedPageBreak')) return;
        const su = e.parentNode;
        e.remove();
        e = su;
      }
    };
    const proprieta = (P) => {
      const corse = doc.pezzi(P).filter((p) => p.k === 'testo' && !p.fermo).map((p) => corsaDi(p.el)).filter(Boolean);
      const da = corse.length ? figlio(corse[corse.length - 1], 'rPr') : X.giu(P, 'pPr', 'rPr');
      if (!da) return null;
      const c = da.cloneNode(true);
      if (c.localName !== 'rPr') return null;
      for (const e of figli(c)) if (['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange'].includes(e.localName)) e.remove();
      return c.children.length ? c : null;
    };
    const corsa = (P, contenuto) => {
      const r = crea(P, 'r');
      const pr = proprieta(P);
      if (pr) r.appendChild(pr);
      r.appendChild(contenuto);
      return r;
    };
    return {
      testoDopo(t) { if (/^\s|\s$|\s\s/.test(t.textContent)) t.setAttributeNS(XML, 'xml:space', 'preserve'); },
      inCorsa: (n) => !!corsaDi(n),
      nuovoTesto(P, dopo, t) {
        const el = crea(P, 't');
        el.textContent = t;
        const r = dopo && corsaDi(dopo);
        if (r) dopo.parentNode.insertBefore(el, dopo);
        else if (dopo) dopo.parentNode.insertBefore(corsa(P, el), dopo);
        else P.appendChild(corsa(P, el));
        return el;
      },
      speciale: (P, quale) => crea(P, quale === 'tab' ? 'tab' : 'br'),
      avvolgi(el) { const r = crea(el, 'r'); r.appendChild(el); return r; },
      cima: (P) => P,
      guscio(el) {
        const c = el.cloneNode(false);
        for (const n of ['w14:paraId', 'w14:textId']) c.removeAttribute(n);
        const pr = figlio(el, el.localName === 'p' ? 'pPr' : 'rPr');
        if (pr && (el.localName === 'p' || el.localName === 'r')) c.appendChild(pr.cloneNode(true));
        return c;
      },
      indivisibile(P, n) { for (let e = n; e !== P; e = e.parentNode) if (e.localName === 'sdt' || e.localName === 'fldSimple') return true; return false; },
      dopoDivisione(P, P2, inFondo) {
        // La sezione finisce col secondo dei due: se restasse su tutti e due la pagina si spezzerebbe a metà.
        const s = figlio(figlio(P, 'pPr'), 'sectPr');
        if (s) s.remove();
        const pPr = figlio(P2, 'pPr');
        const nuova = figlio(pPr, 'pageBreakBefore');
        if (nuova) nuova.remove();
        if (!inFondo) return;
        // Dopo un titolo si scrive testo normale, come vuole lo stile.
        const st = figlio(pPr, 'pStyle');
        const def = st && stili.stili.get(attr(st, 'w:val'));
        const poi = def && attr(figlio(def.el, 'next'), 'w:val');
        if (poi && poi !== def.id) {
          if (poi === stili.diPartenza.paragraph) st.remove(); else st.setAttributeNS(st.namespaceURI, 'w:val', poi);
          const r = figlio(pPr, 'rPr');
          if (r) r.remove();
        }
      },
      unibili: (P, P2) => !!P && !!P2 && P.nextElementSibling === P2 && P2.localName === 'p' && P.localName === 'p' && !figlio(figlio(P, 'pPr'), 'sectPr') && !figlio(figlio(P2, 'pPr'), 'sectPr'),
      togliParagrafo: (P) => P.remove(),
      corpoDi: (P) => [...P.childNodes].filter((n) => n.localName !== 'pPr'),
      pulisci(n) {
        // Una casella o un elenco dei moduli vecchi è un campo su più pezzi: togliendone solo l'inizio Word non apre il file.
        if (n.localName === 'fldChar') {
          const P = n.closest('*|p');
          const tutti = [...P.getElementsByTagName('*')];
          let aperti = 0;
          for (const e of tutti.slice(tutti.indexOf(n))) {
            if (!e.isConnected || !['fldChar', 'instrText', 't'].includes(e.localName)) continue;
            const tipo = e.localName === 'fldChar' ? attr(e, 'w:fldCharType') : '';
            aperti += tipo === 'begin' ? 1 : tipo === 'end' ? -1 : 0;
            const su = e.parentNode;
            e.remove();
            togliVuoti(su);
            if (!aperti) return;
          }
          return;
        }
        const su = n.parentNode;
        n.remove();
        togliVuoti(su);
      },
      // Un controllo di Word col testo d'esempio («Fare clic per immettere testo»): la prima lettera lo sostituisce tutto.
      scriviControllo(p, t) {
        this.valoreMesso(p, t);
        const c = figlio(p.controllo, 'sdtContent');
        const testi = [...c.getElementsByTagNameNS('*', 't')];
        testi.forEach((x, i) => {
          x.textContent = i ? '' : t;
          const st = figlio(figlio(corsaDi(x), 'rPr'), 'rStyle');
          if (st) st.remove();
        });
      },
      valoreMesso(p, t) { if (!p.attorno) compilato(p.controllo, t); },
      // L'elenco dei moduli vecchi tiene il numero della voce scelta; senza, è come non averlo toccato.
      scriviIntero(p, t) {
        const dd = X.giu(p.el, 'ffData', 'ddList');
        const gia = figlio(dd, 'result');
        if (gia) gia.remove();
        const i = figli(dd, 'listEntry').findIndex((x) => (attr(x, 'w:val') || '').trim() === t);
        if (t && i >= 0) dd.insertBefore(crea(dd, 'result', { val: i }), dd.firstChild);
      },
      stile(P, nodi, cambi) {
        const corse = [];
        for (const n of nodi) {
          let r = corsaDi(n);
          if (!r) continue;
          // La corsa si divide ai bordi dei pezzi scelti, così il formato prende solo quelli.
          const altri = (x) => x.localName !== 'rPr' && !nodi.includes(x);
          const f = [...r.children];
          const i = f.indexOf(n);
          if (f.slice(0, i).some(altri)) r = X.dividiDa(n, r, this.guscio);
          const poi = [...r.children].slice([...r.children].indexOf(n) + 1).find(altri);
          if (poi) X.dividiDa(poi, r, this.guscio);
          if (!corse.includes(r)) corse.push(r);
        }
        for (const r of corse) {
          let pr = figlio(r, 'rPr');
          if (!pr) { pr = crea(r, 'rPr'); r.insertBefore(pr, r.firstChild); }
          for (const [k, v] of Object.entries(cambi)) {
            const gia = figlio(pr, k);
            if (gia) gia.remove();
            const e = crea(r, k, k === 'u' ? { val: v ? 'single' : 'none' } : v ? {} : { val: '0' });
            const posto = figli(pr).find((x) => { const j = ORDINE.indexOf(x.localName); return j < 0 || j > ORDINE.indexOf(k); });
            pr.insertBefore(e, posto || null);
          }
        }
      },
    };
  }

  // Un controllo col valore dell'utente non è più l'esempio, e non è più legato al dato che il file si porta dentro: Word,
  // aprendolo, lo rimetterebbe al posto di ciò che è stato scritto.
  function compilato(sdt, t) {
    const pr = figlio(sdt, 'sdtPr');
    for (const e of figli(pr)) if (['showingPlcHdr', 'dataBinding'].includes(e.localName)) e.remove();
    const l = figlio(pr, 'dropDownList') || figlio(pr, 'comboBox');
    if (attr(l, 'w:lastValue') == null) return;
    const v = figli(l, 'listItem').find((x) => (attr(x, 'w:displayText') || attr(x, 'w:value') || '').trim() === t);
    l.setAttributeNS(l.namespaceURI, 'w:lastValue', v ? attr(v, 'w:value') || '' : '');
  }

  function casella(p) {
    const su = !p.su;
    if (p.come === 'car') {
      const t = p.el.textContent;
      p.el.textContent = t.slice(0, p.inizio) + S.barra(p.testo) + t.slice(p.inizio + p.lun);
    } else if (p.come === 'sym') {
      const due = /2$/.test(attr(p.el, 'w:font') || '');
      p.el.setAttributeNS(p.el.namespaceURI, 'w:char', su ? (due ? 'F054' : 'F0FD') : (due ? 'F0A3' : 'F0A8'));
    } else if (p.come === 'ff') {
      const ck = X.dentro(p.el, 'checkBox');
      const gia = figlio(ck, 'checked');
      if (gia) gia.remove();
      ck.appendChild(crea(ck, 'checked', { val: su ? '1' : '0' }));
    } else {
      const ck = X.dentro(p.el, 'checkbox');
      let c = figlio(ck, 'checked');
      if (!c) { c = ck.ownerDocument.createElementNS(W14, 'w14:checked'); ck.insertBefore(c, ck.firstChild); }
      c.setAttributeNS(W14, 'w14:val', su ? '1' : '0');
      const s = figlio(ck, su ? 'checkedState' : 'uncheckedState');
      const codice = parseInt(attr(s, 'w14:val') || (su ? '2612' : '2610'), 16);
      const t = X.dentro(figlio(p.el, 'sdtContent'), 't');
      if (t && Number.isFinite(codice)) t.textContent = String.fromCodePoint(codice);
      const spia = X.giu(p.el, 'sdtPr', 'showingPlcHdr');
      if (spia) spia.remove();
    }
  }

  // ── la firma: un'immagine sospesa sul rigo, che non sposta il testo ───────
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  function firma(doc, P, { nome, w, h, x, y }) {
    const id = doc.risorse.get(nome).id;
    const n = 9000 + Math.floor(Math.random() * 900000);
    const e = (v) => Math.round(v * EMU);
    const r = X.daTesto(`<w:r ${NS}><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${n}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">`
      + `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${e(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${e(y)}</wp:posOffset></wp:positionV>`
      + `<wp:extent cx="${e(w)}" cy="${e(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${n}" name="Firma ${n}" descr="Firma"/><wp:cNvGraphicFramePr/>`
      + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${nome}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${e(w)}" cy="${e(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`, P.ownerDocument);
    P.appendChild(r);
    return r;
  }
  const eFirma = (el) => attr(X.dentro(el, 'docPr'), 'descr') === 'Firma' && /^Firma \d+$/.test(attr(X.dentro(el, 'docPr'), 'name') || '');
  function spostaFirma(el, { x, y, w, h }) {
    const p = (n, v) => { const o = X.giu(X.dentro(el, 'anchor'), n, 'posOffset'); if (o) o.textContent = String(Math.round(v * EMU)); };
    if (x != null) p('positionH', x);
    if (y != null) p('positionV', y);
    if (w) for (const d of [X.dentro(el, 'extent'), X.dentro(X.dentro(el, 'xfrm'), 'ext')]) { d.setAttribute('cx', Math.round(w * EMU)); d.setAttribute('cy', Math.round(h * EMU)); }
  }

  function aggiungiRisorsa(doc, nome, dati) {
    if (doc.risorse.has(nome)) return;
    const id = `rIdFilo${nome.replace(/\W/g, '')}`;
    doc.risorse.set(nome, { id, dati, dove: `word/media/${nome}` });
    doc.corpo.rel.set(id, { id, tipo: 'image', fuori: false, dove: `word/media/${nome}` });
  }

  /** La copia: le voci cambiate, da dare a SN_DOC_ZIP.scrivi. */
  async function esporta(doc) {
    let xml = doc.corpo.xml;
    const mossi = [...doc.attorno].filter(([sdt, v]) => sdt.isConnected && doc.testoDi(sdt) !== v.testo);
    if (mossi.length) {
      const tutti = (x) => [...x.getElementsByTagNameNS('*', 'sdt')];
      const qui = tutti(xml);
      xml = xml.cloneNode(true);
      const la = tutti(xml);
      for (const [sdt] of mossi) compilato(la[qui.indexOf(sdt)], doc.testoDi(sdt).trim());
    }
    const cambi = { [doc.principale]: X.scrivi(xml).replace(/<!--filo:\d+-->/g, '') };
    // Solo le immagini che il testo usa ancora: una firma tolta non esce dentro la copia.
    const usate = [...doc.risorse.values()].filter((r) => cambi[doc.principale].includes(`"${r.id}"`));
    if (!usate.length) return cambi;
    const cartella = doc.principale.slice(0, doc.principale.lastIndexOf('/') + 1);
    const rel = `${cartella}_rels/${doc.principale.slice(cartella.length)}.rels`;
    const testoRel = (await doc.zip.testo(rel)) || '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    const strict = /purl\.oclc\.org/.test(testoRel);
    const tipo = strict ? 'http://purl.oclc.org/ooxml/officeDocument/relationships/image' : 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
    cambi[rel] = testoRel.replace(/<\/(\w+:)?Relationships>\s*$|<(\w+:)?Relationships([^>]*)\/>\s*$/, (m, p1 = '', p2 = '', at = '') => {
      const p = p1 || p2 || '';
      const righe = usate.map((r) => `<${p}Relationship Id="${r.id}" Type="${tipo}" Target="/${r.dove}"/>`).join('');
      return m.startsWith('</') ? `${righe}${m}` : `<${p}Relationships${at}>${righe}</${p}Relationships>`;
    });
    for (const r of usate) cambi[r.dove] = r.dati;
    const tipi = await doc.zip.testo('[Content_Types].xml');
    if (tipi && !/Extension="png"/i.test(tipi)) cambi['[Content_Types].xml'] = tipi.replace(/(<(\w+:)?Types[^>]*>)/, (_m, a, p = '') => `${a}<${p || ''}Default Extension="png" ContentType="image/png"/>`);
    return cambi;
  }

  function collega(doc) {
    doc.risorse = new Map();
    const A = adattatore(doc);
    return Object.assign(doc, {
      modifica: global.SN_DOC_MODIFICA.crea(doc, A), casella, adattatore: A,
      firma: (P, o) => firma(doc, P, o), eFirma, spostaFirma, aggiungiRisorsa: (n, d) => aggiungiRisorsa(doc, n, d),
      esporta: () => esporta(doc), xmlRadice: doc.corpo.xml,
    });
  }

  global.SN_DOC_DOCX_MODIFICA = Object.freeze({ collega });
})(typeof globalThis !== 'undefined' ? globalThis : this);
