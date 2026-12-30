// Un .odt come lo vede il foglio, con la stessa forma di dati di docx.js: gli stili di LibreOffice diventano le stesse
// proprietà di quelli di Word, così il disegno è uno solo. Chi lo cambia: odt-modifica.js.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const S = global.SN_DOC_DOCX_STILI;
  const { figlio, figli, attr } = X;

  // Una misura in punti: «2.5cm», «0.1in», «12pt».
  function mis(v) {
    const m = /^(-?[\d.]+)(cm|mm|in|pt|pc|px)?$/.exec(String(v || '').trim());
    return m ? Math.round(parseFloat(m[1]) * ({ cm: 28.3465, mm: 2.83465, in: 72, pc: 12, px: 0.75 }[m[2]] || 1) * 100) / 100 : null;
  }
  const tw = (v) => { const p = mis(v); return p == null ? null : p * 20; };
  const colore = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');

  async function apri(zip) {
    const manifesto = await zip.testo('META-INF/manifest.xml');
    if (manifesto && /encryption-data/.test(manifesto)) throw Object.assign(new Error('password'), { motivo: 'password' });
    const tContenuto = await zip.testo('content.xml');
    if (!tContenuto) throw Object.assign(new Error('odt'), { motivo: 'illeggibile' });
    const xml = X.leggi(tContenuto);
    const tStili = await zip.testo('styles.xml');
    const xmlStili = tStili ? X.leggi(tStili) : null;
    const corpo = X.giu(xml.documentElement, 'body', 'text');
    if (!corpo) throw Object.assign(new Error('odt'), { motivo: 'illeggibile' });
    for (const n of ['p', 'h']) for (const P of [...xml.getElementsByTagNameNS('*', n)]) spazi(P);
    if (xmlStili) for (const P of [...xmlStili.getElementsByTagNameNS('*', 'p')]) spazi(P);

    const css = S.crea();
    const caratteri = new Map();
    const stili = new Map();
    const elenchi = new Map();
    const partenze = new Map();
    const pagine = new Map();
    const maestre = new Map();
    // Gli stili automatici del testo e quelli delle testate hanno gli stessi nomi («P1»): stanno in due spazi.
    const raccogli = (radice, spazio) => {
      for (const f of figli(figlio(radice, 'font-face-decls'))) caratteri.set(attr(f, 'style:name'), (attr(f, 'svg:font-family') || '').replace(/^'|'$/g, ''));
      for (const g of ['styles', 'automatic-styles']) {
        const sp = g === 'styles' ? '' : spazio;
        for (const s of figli(figlio(radice, g))) {
          const n = attr(s, 'style:name');
          if (s.localName === 'style') stili.set(`${sp}${attr(s, 'style:family')}/${n}`, s);
          else if (s.localName === 'default-style') partenze.set(attr(s, 'style:family'), s);
          else if (s.localName === 'list-style') elenchi.set(`${sp}${n}`, s);
          else if (s.localName === 'outline-style') elenchi.set('titoli', s);
          else if (s.localName === 'page-layout') pagine.set(n, s);
        }
      }
      for (const m of figli(figlio(radice, 'master-styles'), 'master-page')) maestre.set(attr(m, 'style:name'), m);
    };
    if (xmlStili) raccogli(xmlStili.documentElement, 's:');
    raccogli(xml.documentElement, 'c:');
    const spazioDi = (el) => (el.ownerDocument === xml ? 'c:' : 's:');
    const stile = (sp, fam, n) => (n ? stili.get(`${sp}${fam}/${n}`) || stili.get(`${fam}/${n}`) : null) || null;

    function catena(sp, fam, n) {
      const out = [];
      const visti = new Set();
      for (let s = stile(sp, fam, n); s && !visti.has(s); s = stile('', fam, attr(s, 'style:parent-style-name'))) { visti.add(s); out.unshift(s); }
      const d = partenze.get(fam === 'text' ? 'paragraph' : fam);
      if (d && fam !== 'text') out.unshift(d);
      return out;
    }

    function leggiR(e, sopra = {}) {
      const o = { ...sopra };
      if (!e) return o;
      const a = (n) => attr(e, n);
      if (a('fo:font-weight')) o.b = /bold|[6-9]00/.test(a('fo:font-weight'));
      if (a('fo:font-style')) o.i = /italic|oblique/.test(a('fo:font-style'));
      const u = a('style:text-underline-style');
      if (u) o.u = u === 'none' ? '' : a('style:text-underline-type') === 'double' ? 'double' : { dotted: 'dotted', dash: 'dash', wave: 'wave' }[u] || 'single';
      const st = a('style:text-line-through-style');
      if (st) o.s = st !== 'none';
      if (a('fo:color')) o.col = a('style:use-window-font-color') === 'true' ? '' : colore(a('fo:color'));
      const sz = a('fo:font-size');
      if (sz) o.sz = /%$/.test(sz) ? Math.round((o.sz || 12) * parseFloat(sz)) / 100 : mis(sz) || o.sz;
      const ff = a('style:font-name') ? caratteri.get(a('style:font-name')) || a('style:font-name') : a('fo:font-family');
      if (ff) o.ff = ff.replace(/['"]/g, '');
      if (a('fo:background-color')) o.sf = colore(a('fo:background-color'));
      const tp = a('style:text-position');
      if (tp) o.va = /^super|^[1-9]/.test(tp) ? 'super' : /^sub|^-/.test(tp) ? 'sub' : '';
      if (a('fo:text-transform')) o.caps = a('fo:text-transform') === 'uppercase';
      if (a('fo:font-variant')) o.sc = a('fo:font-variant') === 'small-caps';
      if (a('fo:letter-spacing')) o.ls = tw(a('fo:letter-spacing')) || 0;
      if (a('text:display')) o.via = a('text:display') === 'none';
      return o;
    }
    const bordo = (v) => {
      if (!v || v === 'none' || v === 'hidden') return 'none';
      const m = /([\d.]+\w+)\s+(\w+)\s+(#[0-9a-f]{6})/i.exec(v);
      return m ? `${Math.max(0.5, mis(m[1]) || 0.5)}pt ${/double/.test(m[2]) ? 'double' : /dot/.test(m[2]) ? 'dotted' : /dash/.test(m[2]) ? 'dashed' : 'solid'} ${m[3]}` : 'none';
    };
    function bordi(e) {
      const o = {};
      const tutti = attr(e, 'fo:border');
      for (const k of ['top', 'bottom', 'left', 'right']) {
        const v = attr(e, `fo:border-${k}`) ?? tutti;
        if (v != null) o[k] = bordo(v);
        const p = mis(attr(e, `fo:padding-${k}`) ?? attr(e, 'fo:padding'));
        if (p != null) o[`${k}Aria`] = p;
      }
      return o;
    }
    function leggiP(e, sopra = {}) {
      const o = { ...sopra };
      if (!e) return o;
      const a = (n) => attr(e, n);
      const al = a('fo:text-align');
      if (al) o.jc = { end: 'right', right: 'right', center: 'center', justify: 'both' }[al] || 'left';
      const tutti = tw(a('fo:margin'));
      if (tutti != null) { o.sx = tutti; o.dx = tutti; o.sopra = tutti; o.sotto = tutti; }
      for (const [k, n] of [['sx', 'fo:margin-left'], ['dx', 'fo:margin-right'], ['sopra', 'fo:margin-top'], ['sotto', 'fo:margin-bottom'], ['pr', 'fo:text-indent']]) { const v = tw(a(n)); if (v != null) o[k] = v; }
      const l = a('fo:line-height');
      if (l === 'normal') delete o.riga;
      else if (/%$/.test(l || '')) { o.riga = 2.4 * parseFloat(l); o.regola = 'auto'; } else if (l) { o.riga = tw(l); o.regola = 'exact'; }
      if (a('fo:break-before')) { o.paginaNuova = a('fo:break-before') === 'page'; }
      if (a('fo:break-after') === 'page') o.paginaDopo = true;
      if (a('fo:keep-with-next')) o.colSeguente = a('fo:keep-with-next') === 'always';
      if (a('fo:background-color')) o.sf = colore(a('fo:background-color'));
      if (a('style:contextual-spacing')) o.stretti = a('style:contextual-spacing') === 'true';
      if (/^rl/.test(a('style:writing-mode') || '')) o.rtl = true;
      const b = bordi(e);
      if (['top', 'bottom', 'left', 'right'].some((k) => b[k])) o.bordi = { ...(o.bordi || {}), ...b };
      const t = figlio(e, 'tab-stops');
      if (t) o.tab = figli(t).map((s) => ({ pos: tw(attr(s, 'style:position')), tipo: attr(s, 'style:type') || 'left', guida: /dotted|solid|dash/.test(attr(s, 'style:leader-style') || '') ? (attr(s, 'style:leader-style') === 'solid' ? 'underscore' : 'dot') : '' }));
      return o;
    }

    const memo = new WeakMap();
    const ctxDi = new WeakMap();
    function stileDi(P) {
      let s = memo.get(P);
      if (s) return s;
      const sp = spazioDi(P);
      const nome = attr(P, 'text:style-name');
      const cat = catena(sp, 'paragraph', nome);
      let p = {};
      let r = { sz: 12, ff: 'Liberation Serif' };
      let maestra = '';
      cat.forEach((x) => {
        const pp = figlio(x, 'paragraph-properties');
        p = leggiP(pp, p);
        r = leggiR(figlio(x, 'text-properties'), r);
        maestra = attr(x, 'style:master-page-name') ?? maestra;
      });
      const elenco = elencoDi(P, sp, cat);
      if (elenco) {
        const lp = figlio(elenco.l, 'list-level-properties');
        const la = figlio(lp, 'list-level-label-alignment');
        const sx = la ? tw(attr(la, 'fo:margin-left')) || 0 : (tw(attr(lp, 'text:space-before')) || 0) + (tw(attr(lp, 'text:min-label-width')) || 0);
        const pr = la ? tw(attr(la, 'fo:text-indent')) || 0 : -(tw(attr(lp, 'text:min-label-width')) || 0);
        // Il rientro scritto sul paragrafo vince su quello dell'elenco, quello ereditato no.
        if (attr(figlio(cat[cat.length - 1], 'paragraph-properties'), 'fo:margin-left') == null) { p.sx = sx; p.pr = pr; }
      }
      const h = P.localName === 'h' ? (parseInt(attr(P, 'text:outline-level') || '1', 10) || 1) - 1 : null;
      const titolo = cat.some((x) => /^(Title|Titolo)$/i.test(attr(x, 'style:name') || ''));
      s = { p, r, livello: h ?? (titolo ? 0 : null), elenco, stile: nome || '', maestra };
      memo.set(P, s);
      return s;
    }

    // Il primo paragrafo di una voce porta il numero; gli altri della stessa voce no.
    function elencoDi(P, sp, cat) {
      const voce = P.parentNode;
      if (voce && voce.localName === 'list-item') {
        let liv = 0;
        let nome = '';
        for (let l = voce.parentNode; l && l.localName === 'list'; l = l.parentNode && l.parentNode.parentNode && l.parentNode.localName === 'list-item' ? l.parentNode.parentNode : null) { liv += 1; nome = attr(l, 'text:style-name') || nome; }
        if (!nome) for (const x of cat) nome = attr(x, 'style:list-style-name') || nome;
        const e = elenchi.get(`${sp}${nome}`) || elenchi.get(nome);
        const l = e && figli(e).find((x) => attr(x, 'text:level') === String(liv));
        if (!l) return null;
        return { id: nome, liv: liv - 1, l, primo: figli(voce)[0] === P, lista: voce.parentNode, e };
      }
      if (P.localName === 'h' && elenchi.has('titoli') && attr(P, 'text:is-list-header') !== 'true') {
        const liv = parseInt(attr(P, 'text:outline-level') || '1', 10) || 1;
        const e = elenchi.get('titoli');
        const l = figli(e).find((x) => attr(x, 'text:level') === String(liv));
        if (l && attr(l, 'style:num-format')) return { id: 'titoli', liv: liv - 1, l, primo: true, e };
      }
      return null;
    }

    function marche(lista = paragrafi()) {
      const conti = new Map();
      const out = new Map();
      for (const P of lista) {
        const s = stileDi(P);
        const el = s.elenco;
        if (!el || !el.primo) continue;
        // Una lista nuova riparte da capo, salvo che dica di continuare quella di prima.
        let radice = el.lista;
        while (radice && radice.parentNode && radice.parentNode.localName === 'list-item') radice = radice.parentNode.parentNode;
        let c = conti.get(el.id);
        const continua = radice && (attr(radice, 'text:continue-numbering') === 'true' || attr(radice, 'text:continue-list'));
        if (!c || (radice && c.radice !== radice && !continua)) { c = { n: [], radice }; conti.set(el.id, c); }
        c.radice = radice;
        const da = parseInt(attr(el.l, 'text:start-value') || '1', 10);
        const forzato = parseInt(attr(P.parentNode, 'text:start-value') || '', 10);
        c.n[el.liv] = Number.isFinite(forzato) ? forzato : c.n[el.liv] == null ? da : c.n[el.liv] + 1;
        c.n.length = el.liv + 1;
        let testo;
        if (/bullet/.test(el.l.localName)) {
          const b = attr(el.l, 'text:bullet-char') || '•';
          testo = b.charCodeAt(0) >= 0xe000 ? S.simbolo(attr(figlio(el.l, 'text-properties'), 'style:font-name') || attr(figlio(el.l, 'text-properties'), 'fo:font-family') || 'symbol', b.charCodeAt(0).toString(16)) || '•' : b;
        } else {
          const quanti = parseInt(attr(el.l, 'text:display-levels') || '1', 10);
          const pezziN = [];
          for (let i = Math.max(0, el.liv - quanti + 1); i <= el.liv; i++) {
            const l = figli(el.e).find((x) => attr(x, 'text:level') === String(i + 1));
            const f = l && attr(l, 'style:num-format');
            if (f) pezziN.push(css.cifra(c.n[i] == null ? 1 : c.n[i], { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' }[f] || 'decimal'));
          }
          testo = `${attr(el.l, 'style:num-prefix') || ''}${pezziN.join('.')}${pezziN.length ? attr(el.l, 'style:num-suffix') || '' : ''}`;
          if (!pezziN.length) testo = '';
        }
        if (!testo) continue;
        const rp = leggiR(figlio(el.l, 'text-properties'), s.r);
        out.set(P, { testo, css: css.cssR({ ...rp, ff: s.r.ff }, s.r), poi: 'tab', spazio: s.p.pr < 0 ? S.pt(-s.p.pr) : 0 });
      }
      return out;
    }

    // ── i pezzi di un paragrafo ─────────────────────────────────────────────
    const tolti = new Map();
    for (const c of xml.getElementsByTagNameNS('*', 'changed-region')) {
      const e = c.firstElementChild;
      const info = figlio(e, 'change-info');
      const v = { tipo: e && e.localName === 'deletion' ? 'del' : 'ins', chi: (X.dentro(info, 'creator') || {}).textContent || '', quando: (X.dentro(info, 'date') || {}).textContent || '', testo: e ? figli(e).filter((x) => x !== info).map((x) => x.textContent).join('\n') : '' };
      tolti.set(attr(c, 'text:id') || attr(c, 'xml:id'), v);
    }
    const aperteQui = new WeakMap();
    if (tolti.size) {
      let ora = null;
      const w = xml.createTreeWalker(corpo, NodeFilter.SHOW_ELEMENT);
      for (let n = w.currentNode; n; n = w.nextNode()) {
        if (n.localName === 'p' || n.localName === 'h') { if (ora) aperteQui.set(n, ora); } else if (n.localName === 'change-start') ora = tolti.get(attr(n, 'text:change-id')) || null;
        else if (n.localName === 'change-end') ora = null;
      }
    }

    // Un campo col valore dentro il suo elemento. Senza valore restano gli spazi larghi, come fa Word: si deve poter vedere.
    const LARGHI = '\u2002'.repeat(5);
    const scelteDi = (l) => { const s = [...new Set(l.map((x) => (x || '').trim()).filter(Boolean))]; return s.length ? { scelte: s } : {}; };
    const suoTesto = (n) => [...n.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim();
    const param = (n, nome) => figli(n, 'param').filter((p) => attr(p, 'field:name') === nome).map((p) => attr(p, 'field:value') || '');
    function campoDi(n) {
      switch (n.localName) {
        case 'placeholder': {
          if ((attr(n, 'text:placeholder-type') || 'text') !== 'text') return null;
          const era = n.getAttribute('filo-era');
          return { testo: n.textContent, vuoto: era == null, nome: (era ?? n.textContent).replace(/^\s*<|>\s*$/g, '') };
        }
        case 'text-input': { const nome = attr(n, 'text:description') || ''; const t = n.textContent; return { testo: t, vuoto: !t.trim() || t.trim() === nome.trim(), nome }; }
        case 'drop-down': {
          const voci = figli(n, 'label');
          return { testo: suoTesto(n), vuoto: !voci.some((x) => attr(x, 'text:current-selected') === 'true'), nome: attr(n, 'text:name') || '', ...scelteDi(voci.map((x) => attr(x, 'text:value'))) };
        }
        case 'fieldmark': {
          if (!/FORMDROPDOWN$/.test(attr(n, 'field:type') || '')) return null;
          const voci = param(n, 'Dropdown_ListEntry');
          const i = param(n, 'Dropdown_Selected')[0];
          return { testo: (voci[i || 0] || '').trim(), vuoto: i == null, ...scelteDi(voci) };
        }
        default: return null;
      }
    }

    function pezzi(P) {
      const { r: rBase } = stileDi(P);
      const sp = spazioDi(P);
      const out = [];
      let rev = aperteQui.get(P) || null;
      let modulo = null;
      const giro = (padre, inf) => {
        const stileCss = css.cssR(inf.r, rBase);
        const comune = (el) => ({ el, css: stileCss, r: inf.r, link: inf.link, rev: rev || undefined, fermo: false, ...inf.campo, ...(modulo ? { modulo } : {}) });
        const uno = (k, el, altro) => out.push({ ...comune(el), k, lun: 1, ...altro });
        for (let n = padre.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 3) {
            const t = n.textContent;
            for (const s of S.spezzaCaselle(t)) out.push({ k: s.casella ? 'casella' : 'testo', ...comune(n), testo: s.testo, lun: s.testo.length, inizio: s.inizio, ...(s.casella ? { su: s.su, come: 'car' } : {}) });
            if (!t) out.push({ k: 'testo', ...comune(n), testo: '', lun: 0, inizio: 0 });
            continue;
          }
          if (n.nodeType !== 1) continue;
          switch (n.localName) {
            case 'span': {
              let r = inf.r;
              for (const x of catena(sp, 'text', attr(n, 'text:style-name'))) r = leggiR(figlio(x, 'text-properties'), r);
              if (!r.via) giro(n, { ...inf, r });
              break;
            }
            case 'a': giro(n, { ...inf, link: attr(n, 'xlink:href') || '' }); break;
            case 'content-control':
              if (attr(n, 'loext:checkbox') === 'true') uno('casella', n, { su: attr(n, 'loext:checked') === 'true', come: 'lo' });
              else {
                const l = attr(n, 'loext:dropdown') === 'true' || attr(n, 'loext:combobox') === 'true' ? scelteDi(figli(n, 'list-item').map((x) => attr(x, 'loext:display-text') || attr(x, 'loext:value'))) : {};
                giro(n, { ...inf, campo: { controllo: n, vuoto: attr(n, 'loext:showing-place-holder') === 'true', ...l, libera: attr(n, 'loext:combobox') === 'true', nome: attr(n, 'loext:alias') || '' } });
              }
              break;
            case 'fieldmark':
              if (/FORMCHECKBOX$/.test(attr(n, 'field:type') || '')) { uno('casella', n, { su: param(n, 'Checkbox_Checked')[0] === 'true', come: 'fm' }); break; }
            // falls through
            case 'placeholder': case 'text-input': case 'drop-down': {
              const c = campoDi(n);
              const t = c ? c.testo || LARGHI : '';
              if (c) out.push({ ...comune(n), k: 'testo', lun: t.length, ...c, testo: t, intero: true, controllo: n });
              else if (n.textContent) uno('opaco', n, { testo: n.textContent });
              break;
            }
            case 'fieldmark-start': modulo = /FORMTEXT$/.test(attr(n, 'field:type') || '') ? n : null; break;
            case 'fieldmark-end': modulo = null; break;
            case 'tab': uno('tab', n); break;
            case 'line-break': uno('acapo', n); break;
            case 'soft-page-break': out.push({ k: 'pagina-word', el: n, lun: 0 }); break;
            case 'note': uno('nota', n, { id: attr(n, 'text:id'), nodo: n, fine: attr(n, 'text:note-class') === 'endnote' }); break;
            case 'frame': cornice(n, uno, sp); break;
            case 'custom-shape': case 'rect': case 'line': case 'g': case 'ellipse': case 'polygon': case 'path': uno('forma', n, { linea: n.localName === 'line', w: mis(attr(n, 'svg:width')) || 0, h: mis(attr(n, 'svg:height')) || 0 }); break;
            case 'control': uno('manca', n, { cosa: 'Controllo', w: mis(attr(n, 'svg:width')) || 60, h: mis(attr(n, 'svg:height')) || 14 }); break;
            case 'page-number': out.push({ k: 'pagina', ...comune(n), lun: 0, quale: 'n' }); break;
            case 'page-count': out.push({ k: 'pagina', ...comune(n), lun: 0, quale: 'tot' }); break;
            case 'bookmark': case 'bookmark-start': case 'reference-mark-start': out.push({ k: 'ancora', el: n, lun: 0, nome: attr(n, 'text:name') || '' }); break;
            case 'change-start': rev = tolti.get(attr(n, 'text:change-id')) || null; break;
            case 'change-end': rev = null; break;
            case 'change': { const v = tolti.get(attr(n, 'text:change-id')); if (v && v.testo) out.push({ k: 'testo', el: n, testo: v.testo, lun: 0, css: stileCss, rev: v, fermo: true }); break; }
            case 'annotation': { const id = attr(n, 'office:name') || `a${out.length}-${P.textContent.length}`; commenti.set(id, commentoDi(n)); out.push({ k: 'commentoDa', el: n, lun: 0, id }); if (!attr(n, 'office:name')) out.push({ k: 'commentoA', el: n, lun: 0, id }); out.push({ k: 'commento', el: n, lun: 0, id }); break; }
            case 'annotation-end': out.push({ k: 'commentoA', el: n, lun: 0, id: attr(n, 'office:name') }); break;
            case 'bookmark-end': case 'reference-mark-end': case 'tracked-changes': break;
            default: if (n.textContent) uno('opaco', n, { testo: n.textContent });
          }
        }
      };
      giro(P, { r: rBase });
      return out;
    }
    const commenti = new Map();
    const commentoDi = (n) => ({ chi: (figlio(n, 'creator') || {}).textContent || '', quando: (figlio(n, 'date') || {}).textContent || '', testo: figli(n).filter((x) => x.localName === 'p' || x.localName === 'list').map((x) => x.textContent).join('\n') });

    function cornice(f, uno, sp) {
      const o = { w: mis(attr(f, 'svg:width')) || 0, h: mis(attr(f, 'svg:height')) || 0, alt: (figlio(f, 'desc') || figlio(f, 'title') || {}).textContent || '' };
      if (/%$/.test(attr(f, 'style:rel-width') || '') && !o.w) o.largaTutta = true;
      const anc = attr(f, 'text:anchor-type');
      if (anc && anc !== 'as-char') {
        let g = {};
        for (const x of catena(sp, 'graphic', attr(f, 'draw:style-name'))) { const gp = figlio(x, 'graphic-properties'); if (gp) for (const a of gp.attributes) g = { ...g, [a.localName]: a.value }; }
        const al = g['horizontal-pos'] || '';
        const av = g.wrap || 'none';
        o.sospesa = {
          x: { da: /page/.test(g['horizontal-rel'] || '') ? (/content/.test(g['horizontal-rel']) ? 'margin' : 'page') : 'column', al: /left|center|right/.test(al) ? al : '', di: mis(attr(f, 'svg:x')) || 0 },
          y: { da: anc === 'page' || /^page/.test(g['vertical-rel'] || '') ? (/content/.test(g['vertical-rel'] || '') ? 'margin' : 'page') : 'paragraph', al: /top|middle|bottom/.test(g['vertical-pos'] || '') ? (g['vertical-pos'] === 'middle' ? 'center' : g['vertical-pos']) : '', di: mis(attr(f, 'svg:y')) || 0 },
          avvolto: av === 'none' ? 'blocco' : av === 'run-through' ? '' : 'fianco', dietro: g['run-through'] === 'background', testo: av,
        };
        if (o.sospesa.y.al === 'top') o.sospesa.y.al = '';
      }
      const im = figlio(f, 'image');
      const casella = figlio(f, 'text-box');
      const ogg = figlio(f, 'object') || figlio(f, 'object-ole');
      if (ogg) {
        // L'oggetto (grafico, formula) ha accanto la sua anteprima: se è un'immagine che si sa mostrare, si mostra quella.
        const a = im && dove(attr(im, 'xlink:href'));
        if (a && a.mime) { uno('immagine', f, { ...o, ...a }); return; }
        uno('manca', f, { cosa: 'Grafico o formula', ...o });
      } else if (im) uno('immagine', f, { ...o, ...dove(attr(im, 'xlink:href')) });
      else if (casella) uno('riquadro', f, { ...o, h: o.h || mis(attr(casella, 'fo:min-height')) || 0, dentro: casella });
    }
    const TIPI = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
    function dove(href) {
      const h = String(href || '').replace(/^\.\//, '');
      if (/^[a-z][\w+.-]*:/i.test(h)) return { web: h, parte: '' };
      const est = (/\.([a-z0-9]+)$/i.exec(h) || ['', ''])[1].toLowerCase();
      return { parte: h, mime: TIPI[est] || '', est };
    }

    // ── blocchi, sezioni ────────────────────────────────────────────────────
    const sezioni = [];
    const sezionePer = new Map();
    function sezione(nome, continua, colonne) {
      const m = maestre.get(nome) || maestre.get('Standard') || [...maestre.values()][0];
      const l = figlio(m && pagine.get(attr(m, 'style:page-layout-name')), 'page-layout-properties');
      const a = (n) => mis(attr(l, n));
      const tutti = a('fo:margin');
      const altezza = (q) => { const s = figlio(l && l.parentNode, q); const hp = figlio(s, 'header-footer-properties'); return figlio(m, q === 'header-style' ? 'header' : 'footer') ? (mis(attr(hp, 'fo:min-height')) || mis(attr(hp, 'svg:height')) || 14) : 0; };
      const su = a('fo:margin-top') ?? tutti ?? 56.7;
      const giuM = a('fo:margin-bottom') ?? tutti ?? 56.7;
      const co = colonne || figlio(l, 'columns');
      const s = {
        n: sezioni.length, w: a('fo:page-width') || 595.3, h: a('fo:page-height') || 841.9, sx: a('fo:margin-left') ?? tutti ?? 56.7, dx: a('fo:margin-right') ?? tutti ?? 56.7,
        sopra: su + altezza('header-style'), sotto: giuM + altezza('footer-style'), testa: su, piede: giuM,
        colonne: Math.max(1, parseInt(attr(co, 'fo:column-count') || '1', 10)), spazio: mis(attr(co, 'fo:column-gap')) || 14,
        continua: !!continua, titolo: false, da: null, forma: 'decimal', m, nome,
      };
      sezioni.push(s);
      return s;
    }
    const stato = { sez: null };
    const vedi = (nome) => { if (!sezionePer.has(nome)) sezionePer.set(nome, sezione(nome)); return sezionePer.get(nome); };

    function blocchi(padre, conSezioni) {
      const out = [];
      for (const e of figli(padre)) {
        switch (e.localName) {
          case 'p': case 'h': {
            if (conSezioni) {
              const m = stileDi(e).maestra;
              if (m && (!stato.sez || m !== stato.sez.nome || out.length)) stato.sez = out.length && stato.sez && m === stato.sez.nome ? sezione(m) : vedi(m);
              if (!stato.sez) stato.sez = vedi('Standard');
            }
            out.push({ tipo: 'p', xml: e, sez: stato.sez ? stato.sez.n : 0 });
            break;
          }
          case 'list': case 'list-item': case 'list-header': case 'index-body': case 'index-title': case 'table-of-content': case 'alphabetical-index': case 'bibliography': case 'illustration-index': case 'user-index': case 'numbered-paragraph':
            out.push(...blocchi(e, conSezioni)); break;
          case 'section': {
            const s = stile(spazioDi(e), 'section', attr(e, 'text:style-name'));
            const co = figlio(figlio(s, 'section-properties'), 'columns');
            if (attr(figlio(s, 'section-properties'), 'text:display') === 'none') break;
            if (conSezioni && parseInt(attr(co, 'fo:column-count') || '1', 10) > 1) {
              const prima = stato.sez || vedi('Standard');
              stato.sez = sezione(prima.nome, true, co);
              out.push(...blocchi(e, conSezioni));
              stato.sez = sezione(prima.nome, true);
            } else out.push(...blocchi(e, conSezioni));
            break;
          }
          case 'table': if (conSezioni && !stato.sez) stato.sez = vedi('Standard'); out.push({ tipo: 't', xml: e, sez: stato.sez ? stato.sez.n : 0, ...tabella(e) }); break;
          case 'soft-page-break': out.push({ tipo: 'pagina', sez: stato.sez ? stato.sez.n : 0 }); break;
          default:
        }
      }
      return out;
    }

    function tabella(T) {
      const sp = spazioDi(T);
      const colonne = [];
      const righe = [];
      const col = (n) => {
        for (const c of figli(n)) {
          if (c.localName === 'table-column') {
            const w = mis(attr(figlio(stile(sp, 'table-column', attr(c, 'table:style-name')), 'table-column-properties'), 'style:column-width')) || 0;
            for (let i = Math.min(200, parseInt(attr(c, 'table:number-columns-repeated') || '1', 10)); i > 0; i--) colonne.push(w);
          } else if (/^table-(header-)?columns$|^table-column-group$/.test(c.localName)) col(c);
        }
      };
      col(T);
      const riga = (n, testa) => {
        for (const r of figli(n)) {
          if (r.localName === 'table-header-rows') riga(r, true);
          else if (r.localName === 'table-rows' || r.localName === 'table-row-group') riga(r, testa);
          else if (r.localName === 'table-row') {
            const rp = figlio(stile(sp, 'table-row', attr(r, 'table:style-name')), 'table-row-properties');
            const celle = [];
            for (const c of figli(r, 'table-cell')) {
              const cs = catena(sp, 'table-cell', attr(c, 'table:style-name'));
              let b = {};
              let sf = '';
              let va = '';
              for (const x of cs) { const e = figlio(x, 'table-cell-properties'); if (!e) continue; b = { ...b, ...bordi(e) }; sf = colore(attr(e, 'fo:background-color')) || sf; va = attr(e, 'style:vertical-align') || va; }
              const q = [`padding:${['top', 'right', 'bottom', 'left'].map((k) => `${b[`${k}Aria`] ?? 2.75}pt`).join(' ')}`, `vertical-align:${va === 'middle' ? 'middle' : va === 'bottom' ? 'bottom' : 'top'}`];
              for (const k of ['top', 'bottom', 'left', 'right']) if (b[k] && b[k] !== 'none') q.push(`border-${k}:${b[k]}`);
              if (sf) q.push(`background:${sf}`);
              celle.push({ xml: c, cols: parseInt(attr(c, 'table:number-columns-spanned') || '1', 10), rows: parseInt(attr(c, 'table:number-rows-spanned') || '1', 10), css: q.join(';'), blocchi: blocchi(c) });
            }
            righe.push({ xml: r, celle, testa: !!testa, alta: mis(attr(rp, 'style:min-row-height') || attr(rp, 'style:row-height')) || 0 });
          }
        }
      };
      riga(T, false);
      const tp = figlio(stile(sp, 'table', attr(T, 'table:style-name')), 'table-properties');
      const w = mis(attr(tp, 'style:width')) || colonne.reduce((a, b) => a + b, 0);
      const al = attr(tp, 'table:align');
      const q = [w ? `width:${w}pt;max-width:100%` : 'width:100%'];
      if (al === 'center') q.push('margin-left:auto;margin-right:auto'); else if (al === 'right') q.push('margin-left:auto'); else q.push(`margin-left:${mis(attr(tp, 'fo:margin-left')) || 0}pt`);
      for (const k of ['top', 'bottom']) { const v = mis(attr(tp, `fo:margin-${k}`)); if (v) q.push(`margin-${k}:${v}pt`); }
      return { righe, colonne, css: q.join(';') };
    }

    const inNota = (p) => { for (let n = p.parentNode; n && n !== corpo; n = n.parentNode) if (['note', 'text-box', 'tracked-changes', 'annotation'].includes(n.localName)) return true; return false; };
    // Paragrafi e titoli insieme, nell'ordine del testo.
    function paragrafi() {
      const out = [];
      const w = xml.createTreeWalker(corpo, NodeFilter.SHOW_ELEMENT);
      for (let n = w.nextNode(); n; n = w.nextNode()) if ((n.localName === 'p' || n.localName === 'h') && !inNota(n)) out.push(n);
      return out;
    }

    // Senza nemmeno un paragrafo non ci sarebbe dove scrivere.
    if (!paragrafi().length) corpo.append(xml.createElementNS('urn:oasis:names:tc:opendocument:xmlns:text:1.0', 'text:p'));

    const rileggi = () => {
      sezioni.length = 0;
      sezionePer.clear();
      stato.sez = null;
      const l = blocchi(corpo, true);
      if (!sezioni.length) vedi('Standard');
      return l;
    };
    const tutti = rileggi();

    return {
      formato: 'odt', somma: /AddParaTableSpacing"[^>]*>true</.test((await zip.testo('settings.xml')) || ''), zip, xml, xmlStili, corpo, sezioni, blocchi: tutti, pezzi, paragrafi, marche, commenti, stiliNomi: stili,
      testata: (sez, quale, primaPagina, numero) => {
        const n = quale === 'sopra' ? 'header' : 'footer';
        const e = sez.m && ((primaPagina && figlio(sez.m, `${n}-first`)) || (numero % 2 === 0 && figlio(sez.m, `${n}-left`)) || figlio(sez.m, n));
        return e ? blocchi(e) : [];
      },
      bloccoDi: (P) => {
        const s = stileDi(P);
        return { css: css.cssP(s.p, s.r), livello: s.livello, tab: (s.p.tab || []).filter((t) => t.pos != null).map((t) => ({ pos: S.pt(t.pos), tipo: t.tipo, guida: t.guida })), sx: S.pt(s.p.sx || 0), stile: s.stile, sopra: S.pt(s.p.sopra || 0), sotto: S.pt(s.p.sotto || 0), stretti: !!s.p.stretti, paginaNuova: !!s.p.paginaNuova || !!s.maestra, paginaDopo: !!s.p.paginaDopo, colSeguente: !!s.p.colSeguente, r: s.r };
      },
      rileggi() { this.blocchi = rileggi(); },
      dimentica: (P) => memo.delete(P),
      eredita: (P, da) => { if (aperteQui.has(da)) aperteQui.set(P, aperteQui.get(da)); },
      nota: (_id, _fine, p) => { const c = figlio(p && p.nodo, 'note-body'); return c ? blocchi(c) : null; },
      dentroRiquadro: (el) => blocchi(el),
      revisioni: () => tolti.size,
      immagine: async (z) => (z.parte ? zip.leggi(z.parte) : null),
      cssBase: () => '',
    };
  }

  // In un .odt due spazi di fila sono un elemento: in memoria diventano spazi veri, e tornano elementi nella copia.
  function spazi(P) {
    let prima = true;
    const giro = (n) => {
      for (let c = n.firstChild; c;) {
        const poi = c.nextSibling;
        if (c.nodeType === 3) {
          let t = c.textContent.replace(/[ \t\r\n]+/g, ' ');
          if (prima && t.startsWith(' ')) t = t.slice(1);
          if (t) prima = t.endsWith(' ');
          if (t !== c.textContent) { if (t) c.textContent = t; else c.remove(); }
        } else if (c.nodeType === 1) {
          if (c.localName === 's') {
            const q = Math.min(2000, Math.max(1, parseInt(attr(c, 'text:c') || '1', 10) || 1));
            c.replaceWith(c.ownerDocument.createTextNode(' '.repeat(q)));
            prima = false;
          } else if (['note', 'annotation', 'frame'].includes(c.localName)) prima = false;
          else if (c.localName === 'p' || c.localName === 'h') ; else { giro(c); if (['tab', 'line-break'].includes(c.localName)) prima = false; }
        }
        c = poi;
      }
    };
    giro(P);
    P.normalize();
  }

  global.SN_DOC_ODT = Object.freeze({ apri, mis });
})(typeof globalThis !== 'undefined' ? globalThis : this);
