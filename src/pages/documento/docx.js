// Un .docx come lo vede il foglio: blocchi (paragrafi, tabelle), pezzi di un paragrafo, sezioni, testate, note, commenti.
// L'XML resta la verità: qui si legge soltanto. Chi lo cambia: docx-modifica.js. La forma dei dati è la stessa di odt.js.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const S = global.SN_DOC_DOCX_STILI;
  const { figlio, figli, attr, num } = X;
  const pt = S.pt;
  const emu = (v) => Math.round(v / 12700 * 100) / 100;
  const TIPI_IMMAGINE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: '', tiff: '', emf: '', wmf: '' };

  async function apri(zip) {
    const radici = await leggiRel(zip, '');
    const principale = (radici.find((r) => /\/officeDocument$/.test(r.tipo)) || { dove: 'word/document.xml' }).dove;
    if (!zip.ha(principale)) throw Object.assign(new Error('docx'), { motivo: 'illeggibile' });
    const parte = async (nome) => {
      const t = await zip.testo(nome);
      if (t == null) return null;
      const xml = X.leggi(t);
      const p = { nome, xml, rel: new Map((await leggiRel(zip, nome)).map((r) => [r.id, r])) };
      parti.set(xml, p);
      return p;
    };
    const parti = new Map();
    const corpo = await parte(principale);
    const vicina = (tipo) => { for (const r of corpo.rel.values()) if (r.tipo.endsWith(`/${tipo}`) && !r.fuori) return r.dove; return ''; };
    const [pStili, pTema, pNum, pNote, pChiusura, pCommenti, pRegole] = await Promise.all(
      ['styles', 'theme', 'numbering', 'footnotes', 'endnotes', 'comments', 'settings'].map((t) => { const n = vicina(t); return n && zip.ha(n) ? parte(n).catch(() => null) : null; }),
    );
    const stili = S.crea({ stili: pStili && pStili.xml, tema: pTema && pTema.xml, numerazione: pNum && pNum.xml });
    const testate = new Map();
    for (const r of corpo.rel.values()) if (/\/(header|footer)$/.test(r.tipo) && zip.ha(r.dove)) testate.set(r.id, await parte(r.dove).catch(() => null));
    const pariDispari = !!(pRegole && stili.acceso(figlio(pRegole.xml.documentElement, 'evenAndOddHeaders')));

    // ctx delle tabelle: lo stile della tabella vale per i paragrafi delle sue celle anche quando si ridisegnano.
    const ctxDi = new WeakMap();
    const memoStile = new WeakMap();

    function stileDi(P) {
      let s = memoStile.get(P);
      if (s) return s;
      const pPr = figlio(P, 'pPr');
      const st = stili.stileP(attr(figlio(pPr, 'pStyle'), 'w:val'), ctxDi.get(P));
      let p = stili.leggiP(pPr, st.p);
      const elenco = stili.elencoDi(p, st.id);
      if (elenco) {
        // Il rientro dell'elenco vale sotto quello scritto sul paragrafo, sopra quello dello stile.
        const l = stili.leggiP(elenco.l.p, {});
        p = stili.leggiP(pPr, { ...st.p, ...(st.p.num && !figlio(pPr, 'numPr') ? { ...l, ...soloRientri(stili, st.id) } : l), num: p.num, liv: p.liv });
      }
      s = { p, r: st.r, livello: p.livello != null && p.livello < 9 ? p.livello : st.livello, elenco, stile: st.id };
      memoStile.set(P, s);
      return s;
    }

    // ── i controlli da modulo ───────────────────────────────────────────────
    // Le voci di un elenco. Word mette in cima quella che invita a scegliere: non ha un nome suo, e non è una risposta.
    const memoVoci = new WeakMap();
    function controlloDi(sdt) {
      let v = memoVoci.get(sdt);
      if (v) return v;
      const pr = figlio(sdt, 'sdtPr');
      const chiuso = figlio(pr, 'dropDownList');
      const l = chiuso || figlio(pr, 'comboBox');
      const righe = figli(l, 'listItem').map((x) => ({ t: attr(x, 'w:displayText'), v: attr(x, 'w:value') || '' }));
      const nominate = righe.some((r) => r.t) ? righe.filter((r) => r.t) : righe;
      const scelte = [...new Set(nominate.map((r) => (r.t || r.v).trim()).filter(Boolean))];
      const nome = attr(figlio(pr, 'alias'), 'w:val') || '';
      v = { controllo: sdt, ...(l && scelte.length ? { scelte, libera: !chiuso } : {}), ...(nome ? { nome } : {}) };
      memoVoci.set(sdt, v);
      return v;
    }
    // Un controllo che sta attorno a un paragrafo, o alla cella col suo solo paragrafo: è un campo come quelli nella riga.
    // Le sue proprietà stanno fuori dal paragrafo, che è ciò che si fotografa: si cambiano solo nella copia che esce, e che
    // sia ancora vuoto lo dice il testo d'esempio che aveva all'apertura.
    const attorno = new Map();
    const testoDi = (e) => [...e.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join('');
    function controlloAttorno(P) {
      const su = P.parentNode;
      if (!su || figli(su, 'p').length !== 1 || figli(su).some((e) => !['p', 'tcPr'].includes(e.localName))) return null;
      const c = su.localName === 'sdtContent' ? su : su.localName === 'tc' && su.parentNode.localName === 'sdtContent' && su.parentNode.children.length === 1 ? su.parentNode : null;
      return c && attorno.has(c.parentNode) ? c.parentNode : null;
    }
    function trovaAttorno(radice) {
      for (const sdt of radice.getElementsByTagNameNS('*', 'sdt')) {
        const pr = figlio(sdt, 'sdtPr');
        const dentro = figli(figlio(sdt, 'sdtContent'));
        if (dentro.length !== 1 || !['p', 'tc'].includes(dentro[0].localName)) continue;
        if (figli(pr).some((e) => ['docPartObj', 'docPartList', 'picture', 'group', 'repeatingSection', 'checkbox', 'citation', 'bibliography', 'equation'].includes(e.localName))) continue;
        const esempio = !!figlio(pr, 'showingPlcHdr');
        if (esempio || figli(pr).some((e) => ['dropDownList', 'comboBox', 'text', 'date'].includes(e.localName))) attorno.set(sdt, { esempio, testo: testoDi(sdt) });
      }
    }

    // ── i pezzi di un paragrafo ─────────────────────────────────────────────
    function pezzi(P) {
      const { r: rBase } = stileDi(P);
      const out = [];
      const campi = [];
      const doc = parti.get(P.ownerDocument) || corpo;
      const giro = (padre, inf) => {
        for (let e = padre.firstElementChild; e; e = e.nextElementSibling) {
          switch (e.localName) {
            case 'r': corsa(e, inf); break;
            case 'hyperlink': {
              const rel = doc.rel.get(attr(e, 'r:id'));
              const anc = attr(e, 'w:anchor');
              giro(e, { ...inf, link: rel ? rel.dove : anc ? `#${anc}` : '' });
              break;
            }
            case 'ins': case 'moveTo': giro(e, { ...inf, rev: revisione(e, 'ins') }); break;
            case 'del': case 'moveFrom': giro(e, { ...inf, rev: revisione(e, 'del'), fermo: true }); break;
            case 'sdt': {
              const pr = figlio(e, 'sdtPr');
              const ck = figlio(pr, 'checkbox');
              const c = figlio(e, 'sdtContent');
              if (ck) out.push({ k: 'casella', el: e, lun: 1, su: /^(1|true|on)$/.test(attr(figlio(ck, 'checked'), 'w14:val') || ''), come: 'sdt', css: '' });
              else if (c) giro(c, { ...inf, campo: controlloDi(e), vuoto: !!figlio(pr, 'showingPlcHdr') });
              break;
            }
            case 'fldSimple': giro(e, { ...inf, istr: attr(e, 'w:instr') || '' }); break;
            case 'smartTag': case 'customXml': case 'dir': case 'bdo': giro(e, inf); break;
            case 'oMath': case 'oMathPara': out.push({ k: 'opaco', el: e, lun: 1, testo: [...e.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join('') || 'Formula', cosa: 'Formula', css: '' }); break;
            case 'bookmarkStart': out.push({ k: 'ancora', el: e, lun: 0, nome: attr(e, 'w:name') || '' }); break;
            case 'commentRangeStart': out.push({ k: 'commentoDa', el: e, lun: 0, id: attr(e, 'w:id') }); break;
            case 'commentRangeEnd': out.push({ k: 'commentoA', el: e, lun: 0, id: attr(e, 'w:id') }); break;
            case 'AlternateContent': { const c = figlio(e, 'Choice') || figlio(e, 'Fallback'); if (c) giro(c, inf); break; }
            default:
          }
        }
      };
      const corsa = (R, inf) => {
        const rPr = figlio(R, 'rPr');
        const idC = attr(figlio(rPr, 'rStyle'), 'w:val');
        const o = stili.leggiR(rPr, idC ? stili.stileC(idC, rBase) : rBase);
        if (o.via) return;
        const css = stili.cssR(o, rBase);
        const testo = (el, t, lun = t.length) => {
          const campo = campi[campi.length - 1];
          if (campo && (campo.fase === 'istr' || campo.elenco)) return;
          const istr = (campo && campo.istr) || inf.istr || '';
          if (/^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(istr)) {
            out.push({ k: 'pagina', el, lun: 0, quale: /^\s*PAGE/i.test(istr) ? 'n' : 'tot', css });
            return;
          }
          const comune = { el, css, r: o, link: inf.link, rev: inf.rev, fermo: !!inf.fermo, ...inf.campo, vuoto: inf.vuoto, modulo: campo && campo.modulo };
          if (!lun) { out.push({ k: 'testo', testo: t, lun, inizio: 0, ...comune }); return; }
          for (const s of S.spezzaCaselle(t)) out.push({ k: s.casella ? 'casella' : 'testo', ...comune, testo: s.testo, lun: s.testo.length, inizio: s.inizio, ...(s.casella ? { su: s.su, come: 'car' } : {}) });
          if (!t) out.push({ k: 'testo', testo: '', lun: 0, inizio: 0, ...comune });
        };
        const uno = (k, el, altro) => out.push({ k, el, lun: 1, css, rev: inf.rev, fermo: !!inf.fermo, ...altro });
        for (let e = R.firstElementChild; e; e = e.nextElementSibling) {
          switch (e.localName) {
            case 't': testo(e, e.textContent, inf.fermo ? 0 : e.textContent.length); break;
            case 'delText': if (inf.rev) testo(e, e.textContent, 0); break;
            case 'tab': case 'ptab': uno('tab', e); break;
            case 'br': { const t = attr(e, 'w:type'); if (t === 'page') uno('salto', e, { dove: 'pagina' }); else if (t === 'column') uno('salto', e, { dove: 'colonna' }); else uno('acapo', e); break; }
            case 'cr': uno('acapo', e); break;
            case 'noBreakHyphen': uno('opaco', e, { testo: '\u2011' }); break;
            case 'softHyphen': break;
            case 'sym': {
              const t = S.simbolo(attr(e, 'w:font'), attr(e, 'w:char'));
              if (S.VUOTE.test(t) || S.PIENE.test(t)) uno('casella', e, { su: S.PIENE.test(t), come: 'sym', testo: t });
              else uno('opaco', e, { testo: t });
              break;
            }
            case 'lastRenderedPageBreak': out.push({ k: 'pagina-word', el: e, lun: 0 }); break;
            case 'footnoteReference': case 'endnoteReference': uno('nota', e, { id: attr(e, 'w:id'), fine: e.localName[0] === 'e' }); break;
            case 'footnoteRef': case 'endnoteRef': out.push({ k: 'numeroNota', el: e, lun: 0, css }); break;
            case 'commentReference': out.push({ k: 'commento', el: e, lun: 0, id: attr(e, 'w:id') }); break;
            case 'fldChar': {
              const t = attr(e, 'w:fldCharType');
              if (t === 'begin') {
                const m = figlio(e, 'ffData');
                const ck = figlio(m, 'checkBox');
                const dd = figlio(m, 'ddList');
                campi.push({ fase: 'istr', istr: '', modulo: m && figlio(m, 'textInput') ? e : null, elenco: !!dd });
                if (dd) {
                  // Il valore è un numero di voce, e il testo non sta nel file: lo mostra Word, e qui Filo.
                  const voci = figli(dd, 'listEntry').map((x) => (attr(x, 'w:val') || '').trim());
                  const scelta = num(figlio(dd, 'result'), 'w:val');
                  const t = voci[scelta ?? num(figlio(dd, 'default'), 'w:val') ?? 0] || '\u2002'.repeat(5);
                  out.push({ k: 'testo', el: e, testo: t, lun: t.length, css, r: o, rev: inf.rev, fermo: !!inf.fermo, intero: true, controllo: e, vuoto: scelta == null, scelte: [...new Set(voci.filter(Boolean))], libera: false });
                }
                if (ck) {
                  const c = figlio(ck, 'checked');
                  uno('casella', e, { su: c ? stili.acceso(c) : !!stili.acceso(figlio(ck, 'default')), come: 'ff' });
                }
              } else if (t === 'separate' && campi.length) campi[campi.length - 1].fase = 'testo';
              else if (t === 'end') campi.pop();
              break;
            }
            case 'instrText': if (campi.length) campi[campi.length - 1].istr += e.textContent; break;
            case 'drawing': disegno(e, uno, doc); break;
            case 'pict': case 'object': vecchio(e, uno, doc); break;
            case 'AlternateContent': {
              const c = figlio(e, 'Choice');
              const d = c && figlio(c, 'drawing');
              const f = figlio(e, 'Fallback');
              const vecchia = f && figlio(f, 'pict');
              if (d) disegno(d, uno, doc, vecchia, e);
              else if (vecchia) vecchio(vecchia, uno, doc);
              break;
            }
            default:
          }
        }
      };
      const sdt = attorno.size ? controlloAttorno(P) : null;
      giro(P, sdt ? { campo: { ...controlloDi(sdt), attorno: true }, vuoto: attorno.get(sdt).esempio && testoDi(P) === attorno.get(sdt).testo } : {});
      return out;
    }

    function revisione(e, tipo) {
      return { tipo, chi: attr(e, 'w:author') || '', quando: attr(e, 'w:date') || '' };
    }

    // ── immagini, forme ─────────────────────────────────────────────────────
    function posa(d) {
      const a = figlio(d, 'anchor');
      const inline = figlio(d, 'inline');
      const q = a || inline;
      const est = figlio(q, 'extent');
      const o = { w: emu(num(est, 'cx') || 0), h: emu(num(est, 'cy') || 0), alt: attr(figlio(q, 'docPr'), 'descr') || attr(figlio(q, 'docPr'), 'title') || '', q };
      if (!a) return o;
      const asse = (n) => {
        const p = figlio(a, n);
        return { da: attr(p, 'relativeFrom') || '', al: (figlio(p, 'align') || {}).textContent || '', di: emu(parseFloat((figlio(p, 'posOffset') || {}).textContent) || 0) };
      };
      const avvolto = ['wrapSquare', 'wrapTight', 'wrapThrough', 'wrapTopAndBottom'].find((n) => figlio(a, n));
      const b = avvolto && attr(figlio(a, avvolto), 'wrapText');
      o.sospesa = { x: asse('positionH'), y: asse('positionV'), avvolto: avvolto === 'wrapTopAndBottom' ? 'blocco' : avvolto ? 'fianco' : '', dietro: attr(a, 'behindDoc') === '1', testo: b || '' };
      return o;
    }
    function disegno(d, uno, doc, vecchia, intero) {
      const o = posa(d);
      const el = intero || d;
      const blip = X.dentro(o.q, 'blip');
      if (blip) {
        const taglio = X.dentro(o.q, 'srcRect');
        const lati = taglio ? ['t', 'r', 'b', 'l'].map((k) => (num(taglio, k) || 0) / 1000) : null;
        const giro = (num(X.dentro(o.q, 'xfrm'), 'rot') || 0) / 60000;
        uno('immagine', el, { ...figura(doc, attr(blip, 'r:embed'), attr(blip, 'r:link')), ...o, taglio: lati && lati.some(Boolean) ? lati : null, giro, q: undefined });
        return;
      }
      const casella = X.dentro(d, 'txbxContent');
      if (casella) { uno('riquadro', el, { ...o, q: undefined, dentro: casella }); return; }
      const uri = attr(X.dentro(o.q, 'graphicData'), 'uri') || '';
      if (/chart/.test(uri)) uno('manca', el, { cosa: 'Grafico', ...o, q: undefined });
      else if (/diagram/.test(uri)) uno('manca', el, { cosa: 'Schema', ...o, q: undefined });
      else {
        const linea = attr(X.dentro(o.q, 'prstGeom'), 'prst');
        uno('forma', el, { linea: /line|connector/i.test(linea || ''), ...o, q: undefined });
      }
    }
    function vecchio(p, uno, doc) {
      const im = X.dentro(p, 'imagedata');
      const sh = X.dentro(p, 'shape') || X.dentro(p, 'rect') || X.dentro(p, 'textbox');
      const st = attr(sh, 'style') || '';
      const mis = (n) => { const m = new RegExp(`(?:^|;)\\s*${n}:\\s*([\\d.]+)(pt|in|cm|mm|px)?`).exec(st); return m ? parseFloat(m[1]) * ({ in: 72, cm: 28.35, mm: 2.835, px: 0.75 }[m[2]] || 1) : 0; };
      if (im) { uno('immagine', p, { ...figura(doc, attr(im, 'r:id')), w: mis('width'), h: mis('height'), alt: attr(im, 'o:title') || '' }); return; }
      const casella = X.dentro(p, 'txbxContent');
      if (casella) uno('riquadro', p, { w: mis('width'), h: mis('height'), dentro: casella });
      else if (attr(X.dentro(p, 'rect'), 'o:hr')) uno('forma', p, { linea: true, w: 0, h: 1.5 });
      else if (p.localName === 'object') uno('manca', p, { cosa: 'Oggetto incorporato', w: mis('width'), h: mis('height') });
    }
    // Un'immagine collegata sta sul web: caricarla direbbe a chi ha mandato il file che è stato aperto. Si mostra il posto.
    function figura(doc, id, collegata) {
      const r = doc.rel.get(id || '');
      if (r && !r.fuori) {
        const est = (/\.([a-z0-9]+)$/i.exec(r.dove) || ['', ''])[1].toLowerCase();
        return { parte: r.dove, mime: TIPI_IMMAGINE[est] ?? '', est };
      }
      const f = r || doc.rel.get(collegata || '');
      return { web: f && f.fuori ? f.dove : '', parte: '' };
    }

    // ── blocchi ─────────────────────────────────────────────────────────────
    function blocchi(padre, ctx, sezione, fine) {
      const out = [];
      for (let e = padre.firstElementChild; e; e = e.nextElementSibling) {
        switch (e.localName) {
          case 'p':
            if (ctx) ctxDi.set(e, ctx);
            out.push({ tipo: 'p', xml: e, sez: sezione ? sezione.n : 0 });
            if (fine && figlio(figlio(e, 'pPr'), 'sectPr')) fine();
            break;
          case 'tbl': out.push({ tipo: 't', xml: e, sez: sezione ? sezione.n : 0, ...tabella(e, ctx, sezione) }); break;
          case 'sdt': out.push(...blocchi(figlio(e, 'sdtContent') || e, ctx, sezione, fine)); break;
          case 'ins': case 'moveTo': case 'customXml': case 'smartTag': out.push(...blocchi(e, ctx, sezione, fine)); break;
          case 'altChunk': out.push({ tipo: 'manca', cosa: 'Testo incorporato da un altro file', sez: sezione ? sezione.n : 0 }); break;
          default:
        }
      }
      return out;
    }

    function tabella(T, ctxSopra, sezione) {
      const pr = figlio(T, 'tblPr');
      const catena = stili.catena(attr(figlio(pr, 'tblStyle'), 'w:val') || stili.diPartenza.table || '');
      const base = { p: { ...(ctxSopra ? ctxSopra.p : {}) }, r: { ...(ctxSopra ? ctxSopra.r : {}) } };
      let bordi = {};
      const margini = { top: 0, left: 5.4, bottom: 0, right: 5.4 };
      const leggiMargini = (m, o) => { for (const [k, n] of [['top', 'top'], ['left', 'left'], ['left', 'start'], ['bottom', 'bottom'], ['right', 'right'], ['right', 'end']]) { const v = num(figlio(m, n), 'w:w'); if (v != null) o[k] = pt(v); } };
      const condizioni = {};
      const di = (el, c) => {
        c.p = stili.leggiP(figlio(el, 'pPr'), c.p || {});
        c.r = stili.leggiR(figlio(el, 'rPr'), c.r || {});
        const tc = figlio(el, 'tcPr');
        const sf = stili.colore(attr(figlio(tc, 'shd'), 'w:fill'));
        if (sf) c.sf = sf;
        c.bordi = { ...(c.bordi || {}), ...stili.leggiBordi(X.giu(el, 'tblPr', 'tblBorders')), ...stili.leggiBordi(figlio(tc, 'tcBorders')) };
      };
      for (const s of catena) {
        const c = { p: base.p, r: base.r, bordi };
        di(s.el, c);
        base.p = c.p; base.r = c.r; bordi = c.bordi; if (c.sf) base.sf = c.sf;
        leggiMargini(X.giu(s.el, 'tblPr', 'tblCellMar'), margini);
        for (const k of figli(s.el, 'tblStylePr')) { const n = attr(k, 'w:type'); condizioni[n] = condizioni[n] || {}; di(k, condizioni[n]); }
      }
      bordi = { ...bordi, ...stili.leggiBordi(figlio(pr, 'tblBorders')) };
      leggiMargini(figlio(pr, 'tblCellMar'), margini);
      const look = figlio(pr, 'tblLook');
      const maschera = parseInt(attr(look, 'w:val') || '0', 16) || 0;
      const vista = (n, bit) => { const v = attr(look, `w:${n}`); return v != null ? v === '1' : !!(maschera & bit); };
      const prima = vista('firstRow', 0x20);
      const primaCol = vista('firstColumn', 0x80);
      const ultima = vista('lastRow', 0x40);
      const bande = !vista('noHBand', 0x200);
      const colonne = figli(figlio(T, 'tblGrid'), 'gridCol').map((g) => pt(num(g, 'w:w') || 0));

      const righeXml = [];
      (function cerca(n) { for (const e of figli(n)) { if (e.localName === 'tr') righeXml.push(e); else if (['sdt', 'sdtContent', 'ins', 'customXml'].includes(e.localName)) cerca(e); } })(T);
      const aperte = [];
      const righe = righeXml.map((tr, i) => {
        const trPr = figlio(tr, 'trPr');
        const alta = figlio(trPr, 'trHeight');
        const celle = [];
        let col = num(figlio(trPr, 'gridBefore'), 'w:val') || 0;
        if (col) celle.push({ vuota: true, cols: col, rows: 1, blocchi: [], css: 'border:none' });
        const tcs = [];
        (function cerca(n) { for (const e of figli(n)) { if (e.localName === 'tc') tcs.push(e); else if (['sdt', 'sdtContent', 'ins', 'customXml'].includes(e.localName)) cerca(e); } })(tr);
        for (const tc of tcs) {
          const tcPr = figlio(tc, 'tcPr');
          const cols = num(figlio(tcPr, 'gridSpan'), 'w:val') || 1;
          const vm = figlio(tcPr, 'vMerge');
          if (vm && attr(vm, 'w:val') !== 'restart' && aperte[col]) { aperte[col].rows += 1; col += cols; continue; }
          const quali = [];
          if (bande && condizioni.band1Horz && (i - (prima ? 1 : 0)) % 2 === 0) quali.push(condizioni.band1Horz);
          else if (bande && condizioni.band2Horz) quali.push(condizioni.band2Horz);
          if (primaCol && col === 0 && condizioni.firstCol) quali.push(condizioni.firstCol);
          if (ultima && i === righeXml.length - 1 && condizioni.lastRow) quali.push(condizioni.lastRow);
          if (prima && i === 0 && condizioni.firstRow) quali.push(condizioni.firstRow);
          const ctx = { p: { ...base.p }, r: { ...base.r } };
          let sf = base.sf || '';
          let suoi = {};
          for (const q of quali) { Object.assign(ctx.p, q.p); Object.assign(ctx.r, q.r); if (q.sf) sf = q.sf; suoi = { ...suoi, ...q.bordi }; }
          const diretto = attr(figlio(tcPr, 'shd'), 'w:fill');
          if (diretto) sf = stili.colore(diretto) || '';
          suoi = { ...suoi, ...stili.leggiBordi(figlio(tcPr, 'tcBorders')) };
          const mar = { ...margini };
          leggiMargini(figlio(tcPr, 'tcMar'), mar);
          const c = [`padding:${mar.top}pt ${mar.right}pt ${mar.bottom}pt ${mar.left}pt`];
          const va = attr(figlio(tcPr, 'vAlign'), 'w:val');
          c.push(`vertical-align:${va === 'center' ? 'middle' : va === 'bottom' ? 'bottom' : 'top'}`);
          if (sf) c.push(`background:${sf}`);
          const orlo = { top: i === 0 ? bordi.top : bordi.h, bottom: i === righeXml.length - 1 ? bordi.bottom : bordi.h, left: col === 0 ? bordi.left : bordi.v, right: tc === tcs[tcs.length - 1] ? bordi.right : bordi.v };
          for (const k of ['top', 'bottom', 'left', 'right']) { const b = suoi[k] || orlo[k]; if (b && b !== 'none') c.push(`border-${k}:${b}`); }
          const cella = { xml: tc, cols, rows: 1, css: c.join(';'), blocchi: blocchi(tc, ctx, sezione) };
          celle.push(cella);
          for (let k = 0; k < cols; k++) aperte[col + k] = vm ? cella : null;
          col += cols;
        }
        return { xml: tr, celle, testa: stili.acceso(figlio(trPr, 'tblHeader')), alta: alta ? pt(num(alta, 'w:val') || 0) : 0 };
      });
      const css = [];
      const jc = attr(figlio(pr, 'jc'), 'w:val');
      const rientro = num(figlio(pr, 'tblInd'), 'w:w');
      if (jc === 'center') css.push('margin-left:auto;margin-right:auto');
      else if (jc === 'right' || jc === 'end') css.push('margin-left:auto');
      else css.push(`margin-left:${pt(rientro || 0) - (rientro == null ? margini.left : 0)}pt`);
      const lw = figlio(pr, 'tblW');
      if (attr(lw, 'w:type') === 'pct') css.push(`width:${Math.min(100, (parseFloat(attr(lw, 'w:w')) || 5000) / (/%$/.test(attr(lw, 'w:w') || '') ? 1 : 50))}%`);
      else { const w = colonne.reduce((a, b) => a + b, 0); if (w) css.push(`width:${w}pt`); }
      return { righe, colonne, css: css.join(';') };
    }

    // ── sezioni, testate, note, commenti ────────────────────────────────────
    const body = figlio(corpo.xml.documentElement, 'body');
    if (!body) throw Object.assign(new Error('docx'), { motivo: 'illeggibile' });
    // Senza nemmeno un paragrafo non ci sarebbe dove scrivere.
    if (!body.getElementsByTagNameNS(body.namespaceURI, 'p').length) body.insertBefore(X.crea(body, 'p'), figlio(body, 'sectPr'));
    trovaAttorno(body);
    const prSezioni = [...body.getElementsByTagNameNS('*', 'sectPr')].filter((s) => s.parentNode === body || s.parentNode.localName === 'pPr');
    if (!prSezioni.length) prSezioni.push(null);
    const prima = { n: {}, p: {} };
    const sezioni = prSezioni.map((s, n) => {
      const sz = figlio(s, 'pgSz');
      const mg = figlio(s, 'pgMar');
      const co = figlio(s, 'cols');
      const t = (tipo) => {
        const o = { ...(tipo === 'headerReference' ? prima.n : prima.p) };
        for (const r of figli(s, tipo)) o[attr(r, 'w:type') || 'default'] = testate.get(attr(r, 'r:id')) || null;
        if (tipo === 'headerReference') prima.n = o; else prima.p = o;
        return o;
      };
      return {
        n, w: pt(num(sz, 'w:w') || 11906), h: pt(num(sz, 'w:h') || 16838),
        sopra: pt(Math.abs(num(mg, 'w:top') ?? 1417)), sotto: pt(Math.abs(num(mg, 'w:bottom') ?? 1134)), sx: pt(num(mg, 'w:left') ?? 1134), dx: pt(num(mg, 'w:right') ?? 1134),
        testa: pt(num(mg, 'w:header') ?? 708), piede: pt(num(mg, 'w:footer') ?? 708),
        colonne: Math.max(1, num(co, 'w:num') || 1), spazio: pt(num(co, 'w:space') ?? 708),
        continua: attr(figlio(s, 'type'), 'w:val') === 'continuous', titolo: !!stili.acceso(figlio(s, 'titlePg')),
        da: num(figlio(s, 'pgNumType'), 'w:start'), forma: attr(figlio(s, 'pgNumType'), 'w:fmt') || 'decimal',
        sopraTutte: t('headerReference'), sottoTutte: t('footerReference'),
      };
    });
    const cursore = { n: 0 };
    const rileggi = () => { cursore.n = 0; return blocchi(body, null, cursore, () => { cursore.n = Math.min(sezioni.length - 1, cursore.n + 1); }); };
    const tutti = rileggi();

    function testata(sez, quale, primaPagina, numero) {
      const o = quale === 'sopra' ? sez.sopraTutte : sez.sottoTutte;
      const p = sez.titolo && primaPagina ? o.first : pariDispari && numero % 2 === 0 ? o.even : o.default;
      return p ? blocchi(p.xml.documentElement, null, null) : [];
    }

    const mappaNote = (p, nome) => new Map(p ? figli(p.xml.documentElement, nome).filter((n) => !attr(n, 'w:type') || attr(n, 'w:type') === 'normal').map((n) => [attr(n, 'w:id'), n]) : []);
    const note = mappaNote(pNote, 'footnote');
    const chiusura = mappaNote(pChiusura, 'endnote');
    const commenti = new Map(pCommenti ? figli(pCommenti.xml.documentElement, 'comment').map((c) => [attr(c, 'w:id'), {
      chi: attr(c, 'w:author') || '', quando: attr(c, 'w:date') || '',
      testo: figli(c, 'p').map((p) => [...p.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join('')).join('\n'),
    }]) : []);

    const inRiquadro = (p) => { for (let n = p.parentNode; n && n !== body; n = n.parentNode) if (n.localName === 'txbxContent') return true; return false; };
    const paragrafi = () => [...body.getElementsByTagNameNS('*', 'p')].filter((p) => p.namespaceURI === body.namespaceURI && !inRiquadro(p));

    // I numeri degli elenchi si contano da capo ogni volta che un paragrafo entra o esce.
    function marche(lista = paragrafi()) {
      const conta = stili.contatore();
      const out = new Map();
      for (const P of lista) {
        const s = stileDi(P);
        if (!s.elenco) continue;
        const r = stili.leggiR(s.elenco.l.r, stili.leggiR(X.giu(P, 'pPr', 'rPr'), s.r));
        out.set(P, { testo: conta(s.elenco), css: stili.cssR({ ...r, ff: s.elenco.l.forma === 'bullet' ? s.r.ff : r.ff }, s.r), poi: s.elenco.l.poi, spazio: s.p.pr < 0 ? pt(-s.p.pr) : 0 });
      }
      return out;
    }

    return {
      formato: 'docx', somma: !!(pRegole && stili.acceso(X.giu(pRegole.xml.documentElement, 'compat', 'doNotUseHTMLParagraphAutoSpacing'))), zip, corpo, principale, parti, stili, body, sezioni, blocchi: tutti, pezzi, testata, paragrafi, marche, commenti, attorno, testoDi,
      bloccoDi: (P) => {
        const s = stileDi(P);
        return { css: stili.cssP(s.p, s.r), livello: s.livello, tab: (s.p.tab || []).map((t) => ({ pos: pt(t.pos), tipo: t.tipo, guida: t.guida })), sx: pt(s.p.sx || 0), stile: s.stile, sopra: pt(s.p.sopra || 0), sotto: pt(s.p.sotto || 0), stretti: !!s.p.stretti, paginaNuova: !!s.p.paginaNuova, colSeguente: !!s.p.colSeguente, r: s.r };
      },
      // Dopo aver rimesso le modifiche conservate, prima del disegno: i paragrafi sono altri nodi.
      rileggi() { this.blocchi = rileggi(); },
      dimentica: (P) => memoStile.delete(P),
      eredita: (P, da) => { if (ctxDi.has(da)) ctxDi.set(P, ctxDi.get(da)); },
      nota: (id, fine) => { const n = (fine ? chiusura : note).get(id); return n ? blocchi(n, null, null) : null; },
      dentroRiquadro: (el) => blocchi(el, null, null),
      revisioni: () => body.getElementsByTagNameNS('*', 'ins').length + body.getElementsByTagNameNS('*', 'del').length,
      immagine: async (z) => (z.parte ? zip.leggi(z.parte) : null),
      cssBase: () => stili.cssR(stili.base.r, {}),
    };
  }

  function soloRientri(stili, id) {
    const o = {};
    for (const s of stili.catena(id)) {
      const e = X.giu(s.el, 'pPr', 'ind');
      if (e) { const l = stili.leggiP(e.parentNode, {}); for (const k of ['sx', 'dx', 'pr']) if (l[k] != null) o[k] = l[k]; }
    }
    return o;
  }

  async function leggiRel(zip, nome) {
    const i = nome.lastIndexOf('/');
    const cartella = i < 0 ? '' : nome.slice(0, i + 1);
    const t = await zip.testo(`${cartella}_rels/${nome.slice(i + 1)}.rels`);
    if (!t) return [];
    return figli(X.leggi(t).documentElement, 'Relationship').map((r) => {
      const fuori = attr(r, 'TargetMode') === 'External';
      const dove = attr(r, 'Target') || '';
      return { id: attr(r, 'Id'), tipo: attr(r, 'Type') || '', fuori, dove: fuori ? dove : risolvi(cartella, dove) };
    });
  }
  function risolvi(cartella, dove) {
    if (dove.startsWith('/')) return dove.slice(1);
    const out = [];
    for (const p of `${cartella}${dove}`.split('/')) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
    return out.join('/');
  }

  global.SN_DOC_DOCX = Object.freeze({ apri });
})(typeof globalThis !== 'undefined' ? globalThis : this);
