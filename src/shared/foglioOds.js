// Un file .ods (LibreOffice) diventa il libro del lettore dei fogli. Il testo di ogni cella c'è già nel file, scritto
// come lo mostra LibreOffice: accanto si tiene il numero, per i conti e per l'ordine.

(function (global) {
  'use strict';

  const Z = () => global.SN_FOGLIO_ZIP;
  // Le righe e le celle vuote ripetute fino in fondo al foglio non si scrivono: contano solo se dopo c'è qualcosa.
  const MAX_RIPETIZIONI = 1048576;

  function testoDi(xml) {
    const { scioglie } = Z();
    const p = xml.replace(/<office:annotation\b[\s\S]*?<\/office:annotation>/g, '')
      .match(/<text:(?:p|h)\b(?:[^>]*\/>|[\s\S]*?<\/text:(?:p|h)>)/g) || [];
    return p.map((x) => scioglie(x
      .replace(/<text:s\b([^>]*)\/>/g, (_t, a) => ' '.repeat(Math.min(200, Number(Z().attr(a, 'c')) || 1)))
      .replace(/<text:tab\b[^>]*\/>/g, '\t').replace(/<text:line-break\b[^>]*\/>/g, '\n')
      .replace(/<[^>]*>/g, ''))).join('\n');
  }

  // Il colore finisce in uno stile della pagina: vale solo se è un colore e nient'altro, o un file potrebbe chiedere un
  // indirizzo a internet.
  const colore = (s) => (/^#[0-9a-f]{6}$/i.test(s) ? s : '');

  function leggiStili(xml) {
    const { attr } = Z();
    const celle = new Map();
    const nascoste = new Set();
    const larghezze = new Map();
    const re = /<style:style\b([^>]*?)(?:\/>|>([\s\S]*?)<\/style:style>)/g;
    for (let m = re.exec(xml); m; m = re.exec(xml)) {
      const nome = attr(m[1], 'name');
      const famiglia = attr(m[1], 'family');
      const dentro = m[2] || '';
      if (famiglia === 'table-cell') {
        const fondo = attr((/<style:table-cell-properties\b[^>]*>/.exec(dentro) || [''])[0], 'background-color');
        const t = (/<style:text-properties\b[^>]*>/.exec(dentro) || [''])[0];
        const al = attr((/<style:paragraph-properties\b[^>]*>/.exec(dentro) || [''])[0], 'text-align');
        const ink = attr(t, 'color');
        celle.set(nome, {
          nf: 'General', fondo: colore(fondo), ink: colore(ink),
          b: attr(t, 'font-weight') === 'bold',
          al: al === 'center' ? 'center' : al === 'end' ? 'right' : al === 'start' ? 'left' : '',
        });
      } else if (famiglia === 'table-column') {
        const l = /^([\d.]+)(cm|mm|in|pt)$/.exec(attr((/<style:table-column-properties\b[^>]*>/.exec(dentro) || [''])[0], 'column-width'));
        if (l) larghezze.set(nome, Math.round(Number(l[1]) * { cm: 37.8, mm: 3.78, in: 96, pt: 1.333 }[l[2]]));
      } else if (famiglia === 'table' && /table:display="false"/.test(dentro)) nascoste.add(nome);
    }
    return { celle, nascoste, larghezze };
  }

  function giornoDi(iso) {
    const m = /^(\d{1,4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d):(\d\d))?/.exec(iso);
    return m ? global.SN_FOGLIO_FORMATI.daData(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : NaN;
  }

  function valoreDi(a, dentro) {
    const { attr } = Z();
    const tipo = attr(a, 'value-type');
    const t = dentro ? testoDi(dentro) : '';
    if (tipo === 'float' || tipo === 'percentage' || tipo === 'currency') {
      const n = Number(attr(a, 'value'));
      // Una formula in errore resta scritta come numero zero con l'errore nel testo.
      if (/^(#|Err:)/.test(t)) return { t, k: 'e' };
      return Number.isFinite(n) ? { n, t, k: 'n' } : t;
    }
    if (tipo === 'date') { const n = giornoDi(attr(a, 'date-value')); return Number.isFinite(n) ? { n, t, k: 'd' } : t; }
    if (tipo === 'time') {
      const m = /^-?PT(\d+)H(\d+)M(\d+)/.exec(attr(a, 'time-value'));
      return m ? { n: (+m[1] * 3600 + +m[2] * 60 + +m[3]) / 86400, t, k: 'd' } : t;
    }
    if (tipo === 'boolean') return attr(a, 'boolean-value') === 'true';
    return t;
  }

  async function leggi(zip, avanza = () => {}) {
    const { attr } = Z();
    if (/<manifest:encryption-data\b/.test(zip.ha('META-INF/manifest.xml') ? await zip.testo('META-INF/manifest.xml') : '')) throw Z().errore('password');
    const libro = { fogli: [], dal1904: false, stili: [{ nf: 'General' }] };
    const indice = new Map();
    let stili = null;
    let prima = '';
    let f = null;
    let r = 0;
    let c0 = 0;
    let fatte = 0;
    const cose = /<table:table (?:[^>]*)>|<\/table:table>|<table:table-column\b[^>]*>|<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g;
    const cella = /<table:(covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g;
    const stileDi = (nome) => {
      if (!nome || !stili.celle.has(nome)) return 0;
      if (!indice.has(nome)) { indice.set(nome, libro.stili.length); libro.stili.push(stili.celle.get(nome)); }
      return indice.get(nome);
    };
    const riga = (a, dentro) => {
      const volte = Math.min(MAX_RIPETIZIONI, Number(attr(a, 'number-rows-repeated')) || 1);
      const nascosta = /table:visibility="(collapse|filter)"/.test(a);
      if (/table:visibility="filter"/.test(a)) f.filtroNelFile = true;
      const v = [];
      const s = [];
      const formule = [];
      let c = 0;
      cella.lastIndex = 0;
      for (let m = cella.exec(dentro || ''); m; m = cella.exec(dentro)) {
        const n = Math.min(16384, Number(attr(m[2], 'number-columns-repeated')) || 1);
        const val = m[1] ? '' : valoreDi(m[2], m[3]);
        const stile = stileDi(attr(m[2], 'style-name'));
        const pieno = val !== '' && val != null;
        if (pieno || (stile && n < 256)) {
          for (let k = 0; k < n && c + k < 16384; k++) { if (pieno) v[c + k] = val; if (stile) s[c + k] = stile; }
        }
        const formula = attr(m[2], 'formula');
        if (formula) formule.push([c, formula.replace(/^\w+:=?/, '').replace(/\[\.([^\]:]*)(?::\.([^\]]*))?\]/g, (_t, x, y) => (y ? `${x}:${y}` : x))]);
        const cs = Number(attr(m[2], 'number-columns-spanned')) || 1;
        const rs = Number(attr(m[2], 'number-rows-spanned')) || 1;
        if (cs > 1 || rs > 1) f.unioni.push([r, c, r + rs - 1, c + cs - 1]);
        c += n;
      }
      if (v.length > f.colonne) f.colonne = v.length;
      if (v.length || (s.length && volte < 1000)) {
        for (let k = 0; k < volte; k++) {
          f.righe[r + k] = { v, s: s.length ? s : null };
          if (nascosta) f.righeNascoste.add(r + k);
          for (const [fc, testo] of formule) f.formule.set((r + k) * 16384 + fc, testo);
        }
      } else if (nascosta && volte < 10000) for (let k = 0; k < volte; k++) f.righeNascoste.add(r + k);
      r += volte;
    };
    for await (const b of Z().aBlocchi(zip.pezzi('content.xml'), 'table-row')) {
      let x = b;
      if (!stili) {
        prima += b;
        const i = prima.indexOf('<office:body');
        if (i < 0) continue;
        stili = leggiStili(prima.slice(0, i));
        x = prima.slice(i);
        prima = '';
      }
      cose.lastIndex = 0;
      for (let m = cose.exec(x); m; m = cose.exec(x)) {
        const t = m[0];
        if (t.startsWith('<table:table ')) {
          fatte += f ? f.righe.length : 0;
          f = global.SN_FOGLIO_LETTURA.foglioVuoto(attr(t, 'name'));
          f.nascosto = stili.nascoste.has(attr(t, 'style-name'));
          libro.fogli.push(f);
          r = 0;
          c0 = 0;
        } else if (!f) continue;
        else if (t.startsWith('<table:table-column')) {
          const n = Number(attr(t, 'number-columns-repeated')) || 1;
          const l = stili.larghezze.get(attr(t, 'style-name'));
          for (let k = 0; k < Math.min(n, 1024); k++) {
            if (l) f.larghezze[c0 + k] = l;
            if (/table:visibility="(collapse|filter)"/.test(t)) f.colNascoste.add(c0 + k);
          }
          c0 += n;
        } else if (t !== '</table:table>') riga(m[1] || '', m[2]);
      }
      avanza(fatte + (f ? f.righe.length : 0));
    }
    if (!libro.fogli.length) throw Z().errore('rovinato');
    return libro;
  }

  global.SN_FOGLIO_ODS = Object.freeze({ leggi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
