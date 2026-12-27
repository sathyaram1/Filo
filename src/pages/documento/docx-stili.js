// Gli stili di un .docx: valori di partenza, stili che ereditano, tema, elenchi numerati. Dalle proprietà di Word al CSS.
// Struttura del testo: docx.js.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const { figlio, figli, attr, num } = X;

  const acceso = (el) => { if (!el) return null; const v = attr(el, 'w:val'); return !(v === '0' || v === 'false' || v === 'off' || v === 'none'); };
  const pt = (twip) => Math.round(twip / 20 * 100) / 100;
  const colore = (v) => (/^[0-9a-f]{6}$/i.test(v || '') ? `#${v}` : null);
  const EVIDENZA = {
    yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080',
    darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080',
    lightGray: '#c0c0c0', black: '#000000', white: '#ffffff',
  };
  // I caratteri di Office e i loro gemelli liberi, con le stesse larghezze: dove Office non c'è il testo va a capo uguale.
  const GEMELLI = {
    calibri: 'Carlito', cambria: 'Caladea', 'times new roman': '"Liberation Serif", Tinos', arial: '"Liberation Sans", Arimo',
    'courier new': '"Liberation Mono", Cousine', helvetica: 'Arial, "Liberation Sans"', aptos: 'Carlito', 'arial narrow': '"Liberation Sans Narrow"',
  };
  const CON_GRAZIE = /times|cambria|georgia|garamond|palatino|book|serif|roman|century|baskerville|minion|constantia/i;
  function famiglia(nome) {
    const n = String(nome || '').replace(/["\\;{}<>]/g, '').trim();
    if (!n) return null;
    const gemello = GEMELLI[n.toLowerCase()];
    const generico = /courier|mono|consol/i.test(n) ? 'monospace' : CON_GRAZIE.test(n) && !/sans/i.test(n) ? 'serif' : 'sans-serif';
    return `"${n}", ${gemello ? `${gemello}, ` : ''}${generico}`;
  }

  // I simboli dei caratteri Symbol e Wingdings, che fuori da Office non ci sono: gli usati negli elenchi e nei moduli.
  const SIMBOLI = {
    symbol: { b7: '•', d8: '¬', a7: '♣', ae: '→', b0: '°', b1: '±', b3: '≥', a3: '≤', d6: '√', a5: '∞', de: '⇒' },
    wingdings: {
      a7: '▪', 6e: '■', 6f: '□', a8: '◻', 71: '❑', 72: '❒', d8: '➢', fc: '✓', fe: '☑', fd: '☒', 78: '☒', fb: '✗', 76: '❖', 77: '⬥',
      6c: '●', a1: '○', e0: '→', 'f0': '⇨', 28: '☎', 2a: '✉', 46: '☞', 4a: '☺', ab: '★', b2: '⯎', 9f: '•', 73: '⬧', 2: '✁', 3f: '✍', 21: '✏', 22: '✂', 36: '⌛',
    },
    'wingdings 2': { 50: '✓', 52: '☑', 54: '☒', 51: '☒', a3: '□', 97: '●', 81: '①', 4f: '✗', 53: '☒' },
  };
  function simbolo(font, codice) {
    const c = parseInt(codice, 16);
    if (!Number.isFinite(c)) return '';
    const t = SIMBOLI[String(font || '').toLowerCase()];
    const k = (c & 0xff).toString(16).padStart(2, '0');
    if (t && t[k]) return t[k];
    if (c >= 0xf000 && c <= 0xf0ff) return t ? '•' : String.fromCharCode(c & 0xff);
    return String.fromCodePoint(c);
  }
  const VUOTE = /[☐□◻❏❐❑❒]/;
  const PIENE = /[☑☒✓✔]/;

  // Le caselle scritte come testo («☐ Sì», «[ ] No») si barrano con un clic come quelle vere.
  function spezzaCaselle(t) {
    const out = [];
    let da = 0;
    for (const m of t.matchAll(/[☐□◻❏❐❑❒☑☒]|\[(?: ?|[xX])\](?!\()/g)) {
      if (m.index > da) out.push({ testo: t.slice(da, m.index), inizio: da });
      out.push({ testo: m[0], inizio: m.index, casella: true, su: /[☑☒xX]/.test(m[0]) });
      da = m.index + m[0].length;
    }
    if (da < t.length) out.push({ testo: t.slice(da), inizio: da });
    return out;
  }
  const barra = (t) => (/^\[/.test(t) ? (/x/i.test(t) ? '[ ]' : '[X]') : /[☑☒]/.test(t) ? '☐' : '☒');

  function crea({ stili: xmlStili, tema, numerazione } = {}) {
    const caratteriTema = {};
    if (tema) {
      const f = X.dentro(tema, 'fontScheme');
      for (const [k, n] of [['major', 'majorFont'], ['minor', 'minorFont']]) {
        caratteriTema[k] = f ? attr(X.giu(f, n, 'latin'), 'typeface') || '' : '';
      }
    }
    const daTema = (v) => (v ? caratteriTema[/^major/i.test(v) ? 'major' : 'minor'] : '');

    // ── proprietà del testo ───────────────────────────────────────────────
    function leggiR(rPr, sopra = {}) {
      const o = { ...sopra };
      for (const e of figli(rPr)) {
        const v = attr(e, 'w:val');
        switch (e.localName) {
          case 'b': o.b = acceso(e); break;
          case 'i': o.i = acceso(e); break;
          case 'u': o.u = v && v !== 'none' ? v : ''; break;
          case 'strike': case 'dstrike': o.s = acceso(e); break;
          case 'caps': o.caps = acceso(e); break;
          case 'smallCaps': o.sc = acceso(e); break;
          case 'vanish': o.via = acceso(e); break;
          case 'color': o.col = v === 'auto' ? '' : colore(v); break;
          case 'sz': o.sz = (parseFloat(v) || 22) / 2; break;
          case 'highlight': o.ev = EVIDENZA[v] || ''; break;
          case 'shd': o.sf = colore(attr(e, 'w:fill')) || ''; break;
          case 'vertAlign': o.va = v === 'superscript' ? 'super' : v === 'subscript' ? 'sub' : ''; break;
          case 'spacing': o.ls = parseFloat(v) || 0; break;
          case 'rFonts': {
            const f = daTema(attr(e, 'w:asciiTheme') || attr(e, 'w:hAnsiTheme')) || attr(e, 'w:ascii') || attr(e, 'w:hAnsi');
            if (f) o.ff = f;
            break;
          }
          default:
        }
      }
      return o;
    }
    const cssR = (o, base = {}) => {
      const c = [];
      if (o.b !== base.b) c.push(`font-weight:${o.b ? 700 : 400}`);
      if (o.i !== base.i) c.push(`font-style:${o.i ? 'italic' : 'normal'}`);
      if (o.u || o.s) {
        const s = { double: ' double', dotted: ' dotted', dash: ' dashed', wave: ' wavy' }[o.u] || '';
        c.push(`text-decoration:${[o.u ? 'underline' : '', o.s ? 'line-through' : ''].filter(Boolean).join(' ')}${s}`);
      }
      if (o.caps) c.push('text-transform:uppercase');
      if (o.sc) c.push('font-variant:small-caps');
      if (o.col !== base.col) c.push(`color:${o.col || 'var(--dc-inchiostro)'}`);
      if (o.sz !== base.sz && o.sz) c.push(`font-size:${o.sz}pt`);
      if (o.ff !== base.ff && o.ff) c.push(`font-family:${famiglia(o.ff)}`);
      if (o.ev || o.sf) c.push(`background:${o.ev || o.sf}`);
      if (o.va) c.push(`vertical-align:${o.va};font-size:${Math.round((o.sz || 11) * 0.65 * 10) / 10}pt;line-height:0`);
      if (o.ls) c.push(`letter-spacing:${pt(o.ls)}pt`);
      return c.join(';');
    };

    // ── proprietà del paragrafo ───────────────────────────────────────────
    function leggiP(pPr, sopra = {}) {
      const o = { ...sopra };
      for (const e of figli(pPr)) {
        const v = attr(e, 'w:val');
        switch (e.localName) {
          case 'jc': o.jc = v; break;
          case 'ind': {
            const sx = num(e, 'w:left') ?? num(e, 'w:start');
            const dx = num(e, 'w:right') ?? num(e, 'w:end');
            if (sx != null) o.sx = sx;
            if (dx != null) o.dx = dx;
            const ap = num(e, 'w:hanging');
            const pr = num(e, 'w:firstLine');
            if (ap != null) o.pr = -ap; else if (pr != null) o.pr = pr;
            break;
          }
          case 'spacing': {
            const pa = num(e, 'w:before');
            const dopo = num(e, 'w:after');
            if (pa != null) o.sopra = pa;
            if (dopo != null) o.sotto = dopo;
            if (/^(1|true|on)$/.test(attr(e, 'w:beforeAutospacing') || '')) o.sopra = 280;
            if (/^(1|true|on)$/.test(attr(e, 'w:afterAutospacing') || '')) o.sotto = 280;
            const l = num(e, 'w:line');
            if (l != null) { o.riga = l; o.regola = attr(e, 'w:lineRule') || 'auto'; }
            break;
          }
          case 'contextualSpacing': o.stretti = acceso(e); break;
          case 'pageBreakBefore': o.paginaNuova = acceso(e); break;
          case 'keepNext': o.colSeguente = acceso(e); break;
          case 'bidi': o.rtl = acceso(e); break;
          case 'shd': o.sf = colore(attr(e, 'w:fill')) || ''; break;
          case 'outlineLvl': o.livello = num(e, 'w:val'); break;
          case 'numPr': {
            const id = attr(figlio(e, 'numId'), 'w:val');
            const l = num(figlio(e, 'ilvl'), 'w:val');
            if (id != null) o.num = id;
            if (l != null) o.liv = l;
            break;
          }
          case 'pBdr': o.bordi = { ...(o.bordi || {}), ...leggiBordi(e) }; break;
          case 'tabs': {
            const t = new Map((o.tab || []).map((x) => [x.pos, x]));
            for (const s of figli(e, 'tab')) {
              const pos = num(s, 'w:pos');
              if (attr(s, 'w:val') === 'clear') t.delete(pos);
              else if (pos != null && attr(s, 'w:val') !== 'bar') t.set(pos, { pos, tipo: attr(s, 'w:val'), guida: attr(s, 'w:leader') || '' });
            }
            o.tab = [...t.values()].sort((a, b) => a.pos - b.pos);
            break;
          }
          default:
        }
      }
      return o;
    }

    const STILE_BORDO = { double: 'double', dotted: 'dotted', dashed: 'dashed', dashSmallGap: 'dashed', dotDash: 'dashed' };
    function bordo(e) {
      if (!e) return null;
      const v = attr(e, 'w:val');
      if (!v || v === 'nil' || v === 'none') return 'none';
      const w = Math.max(0.5, (num(e, 'w:sz') || 4) / 8);
      return `${v === 'double' ? Math.max(2.25, w * 3) : w}pt ${STILE_BORDO[v] || 'solid'} ${colore(attr(e, 'w:color')) || 'var(--dc-inchiostro)'}`;
    }
    function leggiBordi(e) {
      const o = {};
      for (const [k, nomi] of [['top', ['top']], ['bottom', ['bottom']], ['left', ['left', 'start']], ['right', ['right', 'end']], ['h', ['insideH']], ['v', ['insideV']]]) {
        for (const n of nomi) { const b = figlio(e, n); if (b) { o[k] = bordo(b); if (b.getAttribute('w:space')) o[`${k}Aria`] = num(b, 'w:space'); } }
      }
      return o;
    }

    const ALLINEA = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify', left: 'left', start: 'left' };
    function cssP(o, r) {
      const c = [];
      if (o.jc) c.push(`text-align:${ALLINEA[o.jc] || 'left'}`);
      if (o.sx) c.push(`margin-left:${pt(o.sx)}pt`);
      if (o.dx) c.push(`margin-right:${pt(o.dx)}pt`);
      if (o.pr) c.push(`text-indent:${pt(o.pr)}pt`);
      if (o.sopra) c.push(`margin-top:${pt(o.sopra)}pt`);
      if (o.sotto) c.push(`margin-bottom:${pt(o.sotto)}pt`);
      if (o.riga) c.push(o.regola === 'auto' ? `line-height:${Math.round(o.riga / 240 * 1.17 * 1000) / 1000}` : `line-height:${pt(o.riga)}pt`);
      if (o.sf) c.push(`background:${o.sf}`);
      if (o.rtl) c.push('direction:rtl');
      for (const k of ['top', 'bottom', 'left', 'right']) {
        if (o.bordi && o.bordi[k] && o.bordi[k] !== 'none') c.push(`border-${k}:${o.bordi[k]}`, `padding-${k}:${o.bordi[`${k}Aria`] || 1}pt`);
      }
      c.push(cssR(r));
      return c.filter(Boolean).join(';');
    }

    // ── stili con nome ────────────────────────────────────────────────────
    const base = { r: { sz: 10, ff: 'Times New Roman' }, p: {} };
    const stili = new Map();
    const diPartenza = {};
    if (xmlStili) {
      const radice = xmlStili.documentElement;
      const dd = figlio(radice, 'docDefaults');
      base.r = leggiR(X.giu(dd, 'rPrDefault', 'rPr'), base.r);
      base.p = leggiP(X.giu(dd, 'pPrDefault', 'pPr'), base.p);
      for (const s of figli(radice, 'style')) {
        const id = attr(s, 'w:styleId');
        const tipo = attr(s, 'w:type') || 'paragraph';
        stili.set(id, { id, tipo, el: s, base: attr(figlio(s, 'basedOn'), 'w:val'), nome: attr(figlio(s, 'name'), 'w:val') || '' });
        if (attr(s, 'w:default') === '1') diPartenza[tipo] = id;
      }
    }
    // La catena da chi non eredita da nessuno in giù: un giro fra stili non la fa girare per sempre.
    const catene = new Map();
    function catena(id) {
      if (catene.has(id)) return catene.get(id);
      const out = [];
      const visti = new Set();
      for (let s = stili.get(id); s && !visti.has(s.id); s = stili.get(s.base)) { visti.add(s.id); out.unshift(s); }
      catene.set(id, out);
      return out;
    }
    const memoP = new Map();
    // ctx: le proprietà dello stile della tabella in cui il paragrafo sta, che vengono prima delle sue.
    function stileP(id, ctx) {
      const vero = stili.has(id) ? id : diPartenza.paragraph;
      const chiave = ctx ? null : vero || '';
      if (chiave != null && memoP.has(chiave)) return memoP.get(chiave);
      let p = base.p;
      let r = base.r;
      if (ctx) { p = { ...p, ...ctx.p }; r = { ...r, ...ctx.r }; }
      let livello = null;
      for (const s of catena(vero)) {
        // Lo stile «Normale» ripete i valori di partenza: dentro una tabella non deve coprire quelli della tabella.
        const soloPartenza = ctx && s.id === diPartenza.paragraph;
        const pp = leggiP(figlio(s.el, 'pPr'), soloPartenza ? {} : p);
        const rr = leggiR(figlio(s.el, 'rPr'), soloPartenza ? {} : r);
        p = soloPartenza ? { ...p, ...pp, ...ctx.p } : pp;
        r = soloPartenza ? { ...r, ...rr, ...ctx.r } : rr;
        const m = /^(?:heading|titolo)\s*(\d)$/i.exec(s.nome);
        if (m) livello = Number(m[1]) - 1;
        else if (/^title$/i.test(s.nome) && livello == null) livello = 0;
      }
      if (p.livello != null && p.livello < 9) livello = p.livello;
      const out = { p, r, livello, id: vero };
      if (chiave != null) memoP.set(chiave, out);
      return out;
    }
    function stileC(id, r) {
      for (const s of stili.has(id) ? catena(id) : []) r = leggiR(figlio(s.el, 'rPr'), r);
      return r;
    }

    // ── elenchi ───────────────────────────────────────────────────────────
    const astratti = new Map();
    const istanze = new Map();
    if (numerazione) {
      for (const a of figli(numerazione.documentElement, 'abstractNum')) {
        const livelli = [];
        for (const l of figli(a, 'lvl')) livelli[num(l, 'w:ilvl') || 0] = leggiLivello(l);
        astratti.set(attr(a, 'w:abstractNumId'), { livelli, rimando: attr(figlio(a, 'numStyleLink'), 'w:val') });
      }
      for (const n of figli(numerazione.documentElement, 'num')) {
        const cambi = {};
        for (const o of figli(n, 'lvlOverride')) {
          const l = figlio(o, 'lvl');
          cambi[num(o, 'w:ilvl') || 0] = { da: num(figlio(o, 'startOverride'), 'w:val'), livello: l ? leggiLivello(l) : null };
        }
        istanze.set(attr(n, 'w:numId'), { astratto: attr(figlio(n, 'abstractNumId'), 'w:val'), cambi });
      }
    }
    function leggiLivello(l) {
      return {
        da: num(figlio(l, 'start'), 'w:val') ?? 1, forma: attr(figlio(l, 'numFmt'), 'w:val') || 'decimal',
        testo: attr(figlio(l, 'lvlText'), 'w:val') ?? '', poi: attr(figlio(l, 'suff'), 'w:val') || 'tab',
        stile: attr(figlio(l, 'pStyle'), 'w:val'), p: figlio(l, 'pPr'), r: figlio(l, 'rPr'), jc: attr(figlio(l, 'lvlJc'), 'w:val') || 'left',
      };
    }
    function livelloDi(id, liv) {
      const n = istanze.get(id);
      if (!n) return null;
      let a = astratti.get(n.astratto);
      if (a && a.rimando && !a.livelli.length) {
        const s = stili.get(a.rimando);
        const altro = s && istanze.get(attr(X.giu(s.el, 'pPr', 'numPr', 'numId'), 'w:val'));
        a = altro ? astratti.get(altro.astratto) : a;
      }
      const c = n.cambi[liv];
      return (c && c.livello) || (a && a.livelli[liv]) || null;
    }
    // L'elenco del paragrafo: numero e livello, dalle sue proprietà o dallo stile (che dice il livello col suo nome).
    function elencoDi(p, idStile) {
      if (!p.num || p.num === '0') return null;
      let liv = p.liv || 0;
      if (p.liv == null && idStile) {
        const n = istanze.get(p.num);
        const a = n && astratti.get(n.astratto);
        const i = a ? a.livelli.findIndex((l) => l && l.stile === idStile) : -1;
        if (i >= 0) liv = i;
      }
      const l = livelloDi(p.num, liv);
      return l ? { id: p.num, liv, l } : null;
    }

    function romano(n) {
      let s = '';
      for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) {
        while (n >= v) { s += r; n -= v; }
      }
      return s;
    }
    const lettere = (n) => (n > 0 ? String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26)) : '');
    function cifra(n, forma) {
      switch (forma) {
        case 'lowerLetter': return lettere(n);
        case 'upperLetter': return lettere(n).toUpperCase();
        case 'lowerRoman': return romano(n);
        case 'upperRoman': return romano(n).toUpperCase();
        case 'decimalZero': return String(n).padStart(2, '0');
        case 'ordinal': return `${n}°`;
        case 'none': return '';
        default: return String(n);
      }
    }
    // Un contatore per elenco astratto: due istanze dello stesso elenco si continuano, salvo chi riparte da un numero suo.
    function contatore() {
      const conti = new Map();
      const partite = new Set();
      return (e) => {
        const n = istanze.get(e.id);
        const c = conti.get(n.astratto) || [];
        conti.set(n.astratto, c);
        const cambio = n.cambi[e.liv];
        if (cambio && cambio.da != null && !partite.has(`${e.id}:${e.liv}`)) { partite.add(`${e.id}:${e.liv}`); c[e.liv] = cambio.da; c.length = e.liv + 1; } else {
          c[e.liv] = c[e.liv] == null ? e.l.da : c[e.liv] + 1;
          c.length = e.liv + 1;
        }
        if (e.l.forma === 'bullet') {
          const f = attr(figlio(e.l.r, 'rFonts'), 'w:ascii');
          return [...e.l.testo].map((ch) => (ch.charCodeAt(0) >= 0xf000 || SIMBOLI[String(f || '').toLowerCase()] ? simbolo(f, ch.charCodeAt(0).toString(16)) : ch)).join('');
        }
        return e.l.testo.replace(/%(\d)/g, (_m, k) => {
          const i = Number(k) - 1;
          const l = i === e.liv ? e.l : livelloDi(e.id, i);
          return l ? cifra(c[i] == null ? l.da : c[i], l.forma) : '';
        });
      };
    }

    return {
      base, stili, diPartenza, catena, leggiR, leggiP, leggiBordi, cssR, cssP, stileP, stileC, elencoDi, contatore, colore, acceso, cifra,
    };
  }

  global.SN_DOC_DOCX_STILI = Object.freeze({ crea, simbolo, famiglia, colore, pt, VUOTE, PIENE, spezzaCaselle, barra });
})(typeof globalThis !== 'undefined' ? globalThis : this);
