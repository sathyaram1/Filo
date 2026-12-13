// I colori della vista codice (#1435): una riga alla volta, con lo stato che passa alla riga dopo (commenti a blocco,
// stringhe su più righe), così la pagina ricolora solo le righe che vede. Logica pura, senza DOM.
// Le lingue stanno in linguaggiCodice.js; sentinella: tests/unit/evidenziaCodice.test.mjs.

(function (global) {
  'use strict';

  // Classi: k parola chiave, s stringa, c commento, n numero, l letterale, f funzione chiamata, d meta (decoratore,
  // direttiva), v variabile, t tag o sezione, a attributo, p proprietà o chiave, h titolo, b grassetto, i corsivo.
  const L = () => global.SN_LINGUAGGI_CODICE;
  const insiemi = new Map();

  function parole(id) {
    if (insiemi.has(id)) return insiemi.get(id);
    const chiave = String((L() && L().paroleChiave(id)) || '').split(/\s+/).filter(Boolean);
    const minuscole = id === 'sql' || id === 'batch';
    const out = { k: new Set(minuscole ? chiave.map((x) => x.toLowerCase()) : chiave), minuscole,
      l: new Set(String((L() && L().LETTERALI) || '').split(/\s+/).filter(Boolean)) };
    insiemi.set(id, out);
    return out;
  }

  const NUMERO = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)[a-zA-Z%]*/y;
  const PAROLA = /[A-Za-z_$À-￿][\w$À-￿]*/y;

  function prendi(re, testo, i) {
    re.lastIndex = i;
    const m = re.exec(testo);
    return m ? m[0] : '';
  }

  // Le regole delle famiglie «a riga di comando» (c, hash, sql, lua): commenti, stringhe, parole.
  const REGOLE = {
    c: (id) => ({
      righe: id === 'php' ? ['//', '#'] : ['//'],
      blocco: ['/*', '*/'],
      stringhe: id === 'javascript' || id === 'typescript' ? ['"', "'", '`'] : id === 'go' ? ['"', "'", '`'] : id === 'rust' ? ['"'] : ['"', "'"],
      multiriga: id === 'javascript' || id === 'typescript' || id === 'go' ? '`' : '',
      variabili: id === 'php' ? /\$[A-Za-z_]\w*/y : null,
      meta: id === 'c' || id === 'cpp' || id === 'csharp' ? 'cancelletto' : 'chiocciola',
    }),
    hash: (id) => ({
      righe: ['#'],
      blocco: id === 'powershell' ? ['<#', '#>'] : null,
      stringhe: ['"', "'"],
      tripla: id === 'python',
      variabili: id === 'shell' || id === 'powershell' || id === 'perl' ? /\$(?:\{[^}]*\}|[A-Za-z_][\w:]*|[0-9@#?$!*-])/y : id === 'ruby' ? /@{1,2}[A-Za-z_]\w*/y : null,
      chiavi: id === 'yaml',
      meta: id === 'python' ? 'chiocciola' : '',
    }),
    sql: () => ({ righe: ['--', '#'], blocco: ['/*', '*/'], stringhe: ["'", '"', '`'] }),
    lua: () => ({ righe: ['--'], blocco: ['--[[', ']]'], stringhe: ['"', "'"] }),
  };

  function scansiona(id, regole, testo, stato) {
    const pezzi = [];
    const W = parole(id);
    let i = 0;
    let normale = '';
    const metti = (cls, t) => {
      if (!t) return;
      if (!cls) { normale += t; return; }
      if (normale) { pezzi.push(['', normale]); normale = ''; }
      pezzi.push([cls, t]);
    };
    // Lo stato che arriva dalla riga sopra: dentro un commento a blocco o una stringa su più righe.
    if (stato) {
      const chiude = stato === 'bc' ? regole.blocco[1] : stato;
      const j = testo.indexOf(chiude, 0);
      if (j < 0) { metti(stato === 'bc' ? 'c' : 's', testo); return { pezzi: chiudi(pezzi, normale), stato }; }
      metti(stato === 'bc' ? 'c' : 's', testo.slice(0, j + chiude.length));
      i = j + chiude.length;
    }
    let prima = '';
    while (i < testo.length) {
      const ch = testo[i];
      const resto = (n) => testo.substr(i, n);
      if (regole.blocco && resto(regole.blocco[0].length) === regole.blocco[0]) {
        const j = testo.indexOf(regole.blocco[1], i + regole.blocco[0].length);
        if (j < 0) { metti('c', testo.slice(i)); return { pezzi: chiudi(pezzi, normale), stato: 'bc' }; }
        metti('c', testo.slice(i, j + regole.blocco[1].length));
        i = j + regole.blocco[1].length;
        continue;
      }
      if (regole.righe.some((r) => resto(r.length) === r && !(r === '#' && id === 'php' && testo[i + 1] === '[')
        && !(r === '#' && regole.meta === 'cancelletto'))) {
        metti('c', testo.slice(i));
        break;
      }
      if (regole.meta === 'cancelletto' && ch === '#' && !testo.slice(0, i).trim()) {
        const m = /#\s*\w+/y; m.lastIndex = i; const t = m.exec(testo);
        if (t) { metti('d', t[0]); i += t[0].length; continue; }
      }
      if (regole.tripla && (resto(3) === '"""' || resto(3) === "'''")) {
        const q = resto(3);
        const j = testo.indexOf(q, i + 3);
        if (j < 0) { metti('s', testo.slice(i)); return { pezzi: chiudi(pezzi, normale), stato: q }; }
        metti('s', testo.slice(i, j + 3));
        i = j + 3;
        continue;
      }
      if (regole.stringhe.includes(ch)) {
        let j = i + 1;
        let fine = -1;
        while (j < testo.length) {
          if (testo[j] === '\\' && !(id === 'shell' && ch === "'")) { j += 2; continue; }
          if (testo[j] === ch) { fine = j; break; }
          j++;
        }
        if (fine < 0 && ch === regole.multiriga) { metti('s', testo.slice(i)); return { pezzi: chiudi(pezzi, normale), stato: ch }; }
        // Un apice senza la sua chiusura sulla riga (un apostrofo nel testo, un lifetime) resta testo normale.
        if (fine < 0) { metti('', ch); i++; continue; }
        metti('s', testo.slice(i, fine + 1));
        i = fine + 1;
        continue;
      }
      if (regole.variabili) {
        const v = prendi(regole.variabili, testo, i);
        if (v) { metti('v', v); i += v.length; continue; }
      }
      if (regole.meta === 'chiocciola' && ch === '@') {
        const p = prendi(PAROLA, testo, i + 1);
        if (p) { metti('d', `@${p}`); i += p.length + 1; continue; }
      }
      if (/\d/.test(ch) || (ch === '.' && /\d/.test(testo[i + 1] || ''))) {
        if (!/[\w$]/.test(prima)) {
          const n = prendi(NUMERO, testo, i);
          if (n) { metti('n', n); i += n.length; prima = 'x'; continue; }
        }
      }
      const p = prendi(PAROLA, testo, i);
      if (p) {
        const chiave = W.minuscole ? p.toLowerCase() : p;
        const dopo = testo.slice(i + p.length).match(/^\s*(.)/);
        let cls = '';
        if (regole.chiavi && !testo.slice(0, i).trim().replace(/^-\s*/, '') && dopo && dopo[1] === ':') cls = 'p';
        else if (W.k.has(chiave)) cls = 'k';
        else if (W.l.has(p)) cls = 'l';
        else if (dopo && dopo[1] === '(' && prima !== '.') cls = 'f';
        else if (dopo && dopo[1] === '(') cls = 'f';
        metti(cls, p);
        i += p.length;
        prima = 'x';
        continue;
      }
      metti('', ch);
      prima = ch.trim() ? ch : prima;
      i++;
    }
    return { pezzi: chiudi(pezzi, normale), stato: null };
  }

  function chiudi(pezzi, normale) {
    if (normale) pezzi.push(['', normale]);
    return pezzi;
  }

  function json(testo) {
    const pezzi = [];
    let i = 0;
    let normale = '';
    const metti = (cls, t) => { if (!cls) { normale += t; return; } if (normale) { pezzi.push(['', normale]); normale = ''; } pezzi.push([cls, t]); };
    while (i < testo.length) {
      const ch = testo[i];
      if (ch === '"') {
        let j = i + 1;
        while (j < testo.length && testo[j] !== '"') j += testo[j] === '\\' ? 2 : 1;
        const s = testo.slice(i, j + 1);
        metti(/^\s*:/.test(testo.slice(j + 1)) ? 'p' : 's', s);
        i = j + 1;
        continue;
      }
      if (testo.startsWith('//', i)) { metti('c', testo.slice(i)); break; }
      const n = /[-\d]/.test(ch) ? prendi(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y, testo, i) : '';
      if (n) { metti('n', n); i += n.length; continue; }
      const p = prendi(/true|false|null/y, testo, i);
      if (p) { metti('l', p); i += p.length; continue; }
      metti('', ch);
      i++;
    }
    return { pezzi: chiudi(pezzi, normale), stato: null };
  }

  function markup(testo, stato) {
    const pezzi = [];
    let normale = '';
    const metti = (cls, t) => { if (!t) return; if (!cls) { normale += t; return; } if (normale) { pezzi.push(['', normale]); normale = ''; } pezzi.push([cls, t]); };
    let i = 0;
    let st = stato;
    while (i < testo.length) {
      if (st === 'mc') {
        const j = testo.indexOf('-->', i);
        if (j < 0) { metti('c', testo.slice(i)); i = testo.length; break; }
        metti('c', testo.slice(i, j + 3)); i = j + 3; st = null; continue;
      }
      if (st === 'tag') {
        const ws = prendi(/\s+/y, testo, i); if (ws) { metti('', ws); i += ws.length; continue; }
        if (testo.startsWith('/>', i)) { metti('t', '/>'); i += 2; st = null; continue; }
        if (testo[i] === '>') { metti('t', '>'); i += 1; st = null; continue; }
        if (testo[i] === '"' || testo[i] === "'") {
          const j = testo.indexOf(testo[i], i + 1);
          const fine = j < 0 ? testo.length : j + 1;
          metti('s', testo.slice(i, fine)); i = fine; continue;
        }
        const a = prendi(/[^\s=>/"']+/y, testo, i);
        if (a) { metti('a', a); i += a.length; continue; }
        metti('', testo[i]); i++; continue;
      }
      if (testo.startsWith('<!--', i)) { st = 'mc'; continue; }
      const t = prendi(/<\/?[A-Za-z][\w:.-]*|<[!?][A-Za-z]*/y, testo, i);
      if (t) { metti('t', t); i += t.length; st = 'tag'; continue; }
      const e = prendi(/&#?\w+;/y, testo, i);
      if (e) { metti('n', e); i += e.length; continue; }
      metti('', testo[i]); i++;
    }
    return { pezzi: chiudi(pezzi, normale), stato: st };
  }

  // Stato: la profondità delle graffe (fuori i selettori, dentro le proprietà) e «c» dentro un commento.
  function css(testo, stato) {
    const pezzi = [];
    let normale = '';
    const metti = (cls, t) => { if (!t) return; if (!cls) { normale += t; return; } if (normale) { pezzi.push(['', normale]); normale = ''; } pezzi.push([cls, t]); };
    const m = /^(c?)(\d*)$/.exec(stato || '') || ['', '', ''];
    let commento = m[1] === 'c';
    let prof = Number(m[2]) || 0;
    let i = 0;
    while (i < testo.length) {
      if (commento) {
        const j = testo.indexOf('*/', i);
        if (j < 0) { metti('c', testo.slice(i)); i = testo.length; break; }
        metti('c', testo.slice(i, j + 2)); i = j + 2; commento = false; continue;
      }
      if (testo.startsWith('/*', i)) { commento = true; continue; }
      if (testo.startsWith('//', i) && prof >= 0 && /^\s*$|[;{}]\s*$/.test(testo.slice(0, i))) { metti('c', testo.slice(i)); break; }
      const ch = testo[i];
      if (ch === '{') { prof++; metti('', ch); i++; continue; }
      if (ch === '}') { prof = Math.max(0, prof - 1); metti('', ch); i++; continue; }
      if (ch === '"' || ch === "'") {
        const j = testo.indexOf(ch, i + 1);
        const fine = j < 0 ? testo.length : j + 1;
        metti('s', testo.slice(i, fine)); i = fine; continue;
      }
      const at = prendi(/@[\w-]+/y, testo, i);
      if (at) { metti('k', at); i += at.length; continue; }
      const v = prendi(/\$[\w-]+|--[\w-]+/y, testo, i);
      if (v) { metti('v', v); i += v.length; continue; }
      if (prof > 0) {
        const prop = prendi(/[A-Za-z-]+(?=\s*:(?!:))/y, testo, i);
        if (prop && !/:\s*$/.test(testo.slice(0, i).replace(/[^:;{]*$/, ''))) { metti('p', prop); i += prop.length; continue; }
        const col = prendi(/#[\da-fA-F]{3,8}\b/y, testo, i);
        if (col) { metti('n', col); i += col.length; continue; }
        const n = /[\d.]/.test(ch) && !/[\w-]/.test(testo[i - 1] || '') ? prendi(/\d*\.?\d+[a-z%]*/y, testo, i) : '';
        if (n) { metti('n', n); i += n.length; continue; }
        const imp = prendi(/!important/y, testo, i);
        if (imp) { metti('k', imp); i += imp.length; continue; }
        const f = prendi(/[A-Za-z-]+(?=\()/y, testo, i);
        if (f) { metti('f', f); i += f.length; continue; }
      } else {
        const sel = prendi(/[.#][\w-]+|[A-Za-z][\w-]*|::?[\w-]+/y, testo, i);
        if (sel) { metti(sel[0] === ':' ? 'k' : 't', sel); i += sel.length; continue; }
      }
      metti('', ch); i++;
    }
    const fine = `${commento ? 'c' : ''}${prof || ''}`;
    return { pezzi: chiudi(pezzi, normale), stato: fine || null };
  }

  function markdown(testo, stato) {
    if (/^\s*(```|~~~)/.test(testo)) return { pezzi: [['s', testo]], stato: stato === 'fence' ? null : 'fence' };
    if (stato === 'fence') return { pezzi: testo ? [['s', testo]] : [], stato };
    if (/^#{1,6}\s/.test(testo)) return { pezzi: [['h', testo]], stato: null };
    if (/^\s*>/.test(testo)) return { pezzi: [['c', testo]], stato: null };
    const pezzi = [];
    let normale = '';
    const metti = (cls, t) => { if (!t) return; if (!cls) { normale += t; return; } if (normale) { pezzi.push(['', normale]); normale = ''; } pezzi.push([cls, t]); };
    let i = 0;
    const lista = /^(\s*)([-*+]|\d+[.)])(\s)/.exec(testo);
    if (lista) { metti('', lista[1]); metti('k', lista[2]); metti('', lista[3]); i = lista[0].length; }
    while (i < testo.length) {
      const pezzo = prendi(/`[^`]+`/y, testo, i);
      if (pezzo) { metti('s', pezzo); i += pezzo.length; continue; }
      const b = prendi(/\*\*[^*]+\*\*|__[^_]+__/y, testo, i);
      if (b) { metti('b', b); i += b.length; continue; }
      const it = prendi(/\*[^*\s][^*]*\*|_[^_\s][^_]*_/y, testo, i);
      if (it && !/\w/.test(testo[i - 1] || '')) { metti('i', it); i += it.length; continue; }
      const link = prendi(/!?\[[^\]]*\]\([^)]*\)/y, testo, i);
      if (link) { metti('f', link); i += link.length; continue; }
      metti('', testo[i]); i++;
    }
    return { pezzi: chiudi(pezzi, normale), stato: null };
  }

  function batch(testo) {
    if (/^\s*(@?rem\b|::)/i.test(testo)) return { pezzi: [['c', testo]], stato: null };
    if (/^\s*:\w/.test(testo)) return { pezzi: [['d', testo]], stato: null };
    return scansiona('batch', { righe: [], blocco: null, stringhe: ['"'], variabili: /%[\w~:,=-]*%|%%?~?\w|![\w]+!/y }, testo, null);
  }

  function ini(id, testo) {
    if (/^\s*[;#]/.test(testo)) return { pezzi: [['c', testo]], stato: null };
    const sez = /^(\s*)(\[\[?[^\]]*\]\]?)(.*)$/.exec(testo);
    if (sez) return { pezzi: [['', sez[1]], ['t', sez[2]], ['', sez[3]]].filter((p) => p[1]), stato: null };
    const kv = /^(\s*)([^=:\s][^=:]*?)(\s*[=:])(.*)$/.exec(testo);
    if (!kv) return { pezzi: testo ? [['', testo]] : [], stato: null };
    const valore = scansiona(id, { righe: ['#', ';'], blocco: null, stringhe: ['"', "'"] }, kv[4], null).pezzi;
    return { pezzi: [['', kv[1]], ['p', kv[2]], ['', kv[3]], ...valore].filter((p) => p[1]), stato: null };
  }

  // { pezzi: [[classe, testo]…], stato }: i pezzi uniti ridanno la riga intera, carattere per carattere.
  function riga(id, testo, stato = null) {
    const t = String(testo == null ? '' : testo);
    const l = L() && L().lingua(id);
    const fam = l ? l.famiglia : 'testo';
    if (fam === 'json') return json(t);
    if (fam === 'markup') return markup(t, stato);
    if (fam === 'css') return css(t, stato);
    if (fam === 'markdown') return markdown(t, stato);
    if (fam === 'batch') return batch(t);
    if (fam === 'ini') return ini(id, t);
    if (REGOLE[fam]) return scansiona(id, REGOLE[fam](id), t, stato);
    return { pezzi: t ? [['', t]] : [], stato: null };
  }

  global.SN_EVIDENZIA_CODICE = Object.freeze({ riga });
})(typeof globalThis !== 'undefined' ? globalThis : this);
