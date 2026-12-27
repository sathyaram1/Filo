// Un file .xlsx diventa il libro che il lettore dei fogli mostra (la forma sta in foglioLettura.js). Solo lettura: le
// macro non partono, i collegamenti ad altri file non si seguono, niente esce verso internet.

(function (global) {
  'use strict';

  const Z = () => global.SN_FOGLIO_ZIP;
  const F = () => global.SN_FOGLIO_FORMATI;

  const INDICIZZATI = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF '
    + '800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF '
    + '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 '
    + '3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ');

  // Il colore del tema schiarito o scurito di `tinta` (da -1 a 1), componente per componente.
  function conTinta(hex, tinta) {
    if (!tinta) return `#${hex}`;
    const giro = (i) => {
      const v = parseInt(hex.slice(i, i + 2), 16);
      const x = tinta < 0 ? v * (1 + tinta) : v + (255 - v) * tinta;
      return Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
    };
    return `#${giro(0)}${giro(2)}${giro(4)}`;
  }

  function coloreDi(tag, tema) {
    const { attr } = Z();
    if (!tag) return '';
    const tinta = Number(attr(tag, 'tint')) || 0;
    const rgb = attr(tag, 'rgb');
    if (/^[0-9a-f]{6,8}$/i.test(rgb)) return conTinta(rgb.slice(-6), tinta);
    const t = attr(tag, 'theme');
    if (t !== '' && tema[Number(t)]) return conTinta(tema[Number(t)], tinta);
    const i = attr(tag, 'indexed');
    return i !== '' && INDICIZZATI[Number(i)] ? `#${INDICIZZATI[Number(i)]}` : '';
  }

  function leggiTema(xml) {
    const nomi = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    return nomi.map((n) => {
      const m = new RegExp(`<a:${n}>([\\s\\S]*?)</a:${n}>`).exec(xml);
      const c = m && /(?:lastClr|srgbClr val)="([0-9a-f]{6})"/i.exec(m[1]);
      return c ? c[1] : '';
    });
  }

  const senzaPrefisso = (xml) => xml.replace(/<(\/?)(?!a:|r:)[a-z0-9]+:/gi, '<$1');
  const blocco = (xml, nome) => { const m = new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`).exec(xml); return m ? m[1] : ''; };
  const figli = (xml, nome) => xml.match(new RegExp(`<${nome}\\b(?:[^>]*/>|[\\s\\S]*?</${nome}>)`, 'g')) || [];

  function leggiStili(xml, tema) {
    const { attr } = Z();
    const formati = { ...F().DI_SERIE };
    for (const t of blocco(xml, 'numFmts').match(/<numFmt\b[^>]*>/g) || []) formati[attr(t, 'numFmtId')] = attr(t, 'formatCode');
    const acceso = (f, n) => { const m = new RegExp(`<${n}\\b[^>]*>`).exec(f); return !!m && !/val="(0|false)"/.test(m[0]); };
    const caratteri = figli(blocco(xml, 'fonts'), 'font').map((f) => ({
      ink: coloreDi((/<color\b[^>]*>/.exec(f) || [])[0], tema), b: acceso(f, 'b'), i: acceso(f, 'i'),
    }));
    const riempimenti = figli(blocco(xml, 'fills'), 'fill').map((f) => (/patternType="solid"/.test(f) ? coloreDi((/<fgColor\b[^>]*>/.exec(f) || [])[0], tema) : ''));
    return figli(blocco(xml, 'cellXfs'), 'xf').map((x) => {
      const c = caratteri[Number(attr(x, 'fontId'))] || {};
      const al = attr((/<alignment\b[^>]*>/.exec(x) || [''])[0], 'horizontal');
      return {
        nf: formati[attr(x, 'numFmtId')] || 'General',
        fondo: riempimenti[Number(attr(x, 'fillId'))] || '', ink: c.ink || '', b: !!c.b, i: !!c.i,
        al: /^(left|right|center)$/.test(al) ? al : '',
      };
    });
  }

  function testoRicco(si) {
    const { scioglie } = Z();
    const senzaGuida = si.includes('<rPh') ? si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '') : si;
    let out = '';
    const re = /<t\b[^>]*>([^<]*)<\/t>/g;
    for (let m = re.exec(senzaGuida); m; m = re.exec(senzaGuida)) out += m[1];
    return scioglie(out).replace(/_x([0-9A-F]{4})_/g, (_t, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, '\n');
  }

  async function leggiScritte(zip, nome) {
    const out = [];
    for await (const b of Z().aBlocchi(zip.pezzi(nome), 'si>')) {
      const re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
      const x = senzaPrefisso(b);
      for (let m = re.exec(x); m; m = re.exec(x)) out.push(m[1] ? testoRicco(m[1]) : '');
    }
    return out;
  }

  function colonnaDi(rif) {
    let c = 0;
    for (let i = 0; i < rif.length; i++) {
      const k = rif.charCodeAt(i) & 0xdf;
      if (k < 65 || k > 90) break;
      c = c * 26 + k - 64;
    }
    return c - 1;
  }
  const rigaDi = (rif) => Number(/\d+/.exec(rif)) - 1;
  function nomeColonna(c) {
    let s = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }
  function area(rif) {
    const [a, b = a] = String(rif || '').replace(/\$/g, '').split(':');
    return [rigaDi(a), colonnaDi(a), rigaDi(b), colonnaDi(b)];
  }

  // Una formula condivisa è scritta una volta sola: per le altre celle i suoi riferimenti scorrono della distanza.
  function spostata(f, dr, dc) {
    return f.replace(/("[^"]*")|('[^']*'!)|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Z])/g, (t, q, fg, dollC, col, dollR, rg) => {
      if (q || fg) return t;
      const c = dollC ? col : nomeColonna(Math.max(0, colonnaDi(col) + dc));
      return `${dollC}${c}${dollR}${dollR ? rg : Math.max(1, Number(rg) + dr)}`;
    });
  }

  async function leggiFoglio(zip, percorso, foglio, scritte, avanza) {
    const { attr, scioglie } = Z();
    const condivise = new Map();
    const righe = foglio.righe;
    let r = -1;
    const cella = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    const riga = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    const dallaTesta = (x) => {
      for (const t of blocco(x, 'cols').match(/<col\b[^>]*>/g) || []) {
        const da = Number(attr(t, 'min')) - 1;
        const a = Math.min(16383, Number(attr(t, 'max')) - 1);
        const nascosta = /^(1|true)$/.test(attr(t, 'hidden'));
        const l = Number(attr(t, 'width')) || 0;
        // Una larghezza data a tutte le colonne che restano (fino a XFD) non è una colonna usata.
        for (let c = da; c <= a && c <= da + 1024; c++) {
          if (nascosta) foglio.colNascoste.add(c);
          if (l) foglio.larghezze[c] = Math.round(l * 7 + 5);
        }
      }
    };
    const dallaCoda = (x) => {
      for (const t of x.match(/<mergeCell\b[^>]*>/g) || []) {
        const u = area(attr(t, 'ref'));
        if (u.every(Number.isFinite)) foglio.unioni.push(u);
      }
      if (/<autoFilter\b/.test(x)) foglio.filtroNelFile = true;
    };
    let testa = true;
    for await (const grezzo of Z().aBlocchi(zip.pezzi(percorso), 'row>')) {
      const b = senzaPrefisso(grezzo);
      if (testa) { dallaTesta(b.slice(0, b.indexOf('<sheetData') + 1 || b.length)); testa = false; }
      let ultimo = 0;
      riga.lastIndex = 0;
      for (let m = riga.exec(b); m; m = riga.exec(b)) {
        ultimo = riga.lastIndex;
        const n = attr(m[1], 'r');
        r = n ? Number(n) - 1 : r + 1;
        if (/hidden="(1|true)"/.test(m[1])) foglio.righeNascoste.add(r);
        if (!m[2]) continue;
        const v = [];
        const s = [];
        let c = -1;
        cella.lastIndex = 0;
        for (let k = cella.exec(m[2]); k; k = cella.exec(m[2])) {
          const rif = attr(k[1], 'r');
          c = rif ? colonnaDi(rif) : c + 1;
          const stile = attr(k[1], 's');
          if (stile) s[c] = Number(stile);
          const dentro = k[2];
          if (!dentro) continue;
          const tipo = attr(k[1], 't');
          const f = dentro.includes('<f') ? /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(dentro) : null;
          if (f) {
            let testo = f[2] ? scioglie(f[2]) : '';
            if (attr(f[1], 't') === 'shared') {
              const si = attr(f[1], 'si');
              if (testo) condivise.set(si, { testo, r, c });
              else { const d = condivise.get(si); if (d) testo = spostata(d.testo, r - d.r, c - d.c); }
            }
            foglio.formule.set(r * 16384 + c, testo);
          }
          let val;
          if (tipo === 'inlineStr') val = testoRicco(dentro);
          else {
            const m2 = /<v\b[^>]*>([^<]*)<\/v>/.exec(dentro);
            const g = m2 ? m2[1] : '';
            // Un file scritto da un programma può avere la formula senza il risultato: il numero non si conosce.
            if (g === '' && tipo !== 'str') { if (!f) continue; val = { t: '—', k: 'e' }; } else if (tipo === 's') val = scritte[Number(g)];
            else if (tipo === 'b') val = g === '1';
            else if (tipo === 'e') val = { t: scioglie(g), k: 'e' };
            else if (tipo === 'str') val = scioglie(g).replace(/_x([0-9A-F]{4})_/g, (_t, h) => String.fromCharCode(parseInt(h, 16)));
            else if (tipo === 'd') { const d = Date.parse(g.endsWith('Z') ? g : `${g}Z`); val = Number.isNaN(d) ? g : { n: d / 86400000 + 25569, t: '', k: 'd' }; }
            else { val = Number(g); if (!Number.isFinite(val)) val = g; }
          }
          if (val === '' || val == null) continue;
          v[c] = val;
          if (c >= foglio.colonne) foglio.colonne = c + 1;
        }
        if (v.length || s.length) righe[r] = { v, s: s.length ? s : null };
      }
      dallaCoda(b.slice(ultimo));
      avanza(righe.length);
    }
  }

  async function leggi(zip, avanza = () => {}) {
    const { attr } = Z();
    const testo = async (n) => (zip.ha(n) ? senzaPrefisso(await zip.testo(n)) : '');
    const rapporti = (xml) => new Map((xml.match(/<Relationship\b[^>]*>/g) || []).map((t) => [attr(t, 'Id'), { tipo: attr(t, 'Type'), verso: attr(t, 'Target') }]));
    const radice = rapporti(await testo('_rels/.rels'));
    const doc = [...radice.values()].find((x) => /\/officeDocument$/.test(x.tipo));
    const dove = (doc && doc.verso.replace(/^\//, '')) || 'xl/workbook.xml';
    const cartella = dove.includes('/') ? dove.slice(0, dove.lastIndexOf('/') + 1) : '';
    const intero = (v) => {
      const pezzi = (v.startsWith('/') ? v.slice(1) : cartella + v).split('/');
      const out = [];
      for (const p of pezzi) if (p === '..') out.pop(); else if (p !== '.') out.push(p);
      return out.join('/');
    };
    const wb = await testo(dove);
    if (!wb) throw Z().errore('rovinato');
    const rel = rapporti(await testo(`${cartella}_rels/${dove.slice(cartella.length)}.rels`));
    const diTipo = (t) => { const x = [...rel.values()].find((y) => y.tipo.endsWith(`/${t}`)); return x ? intero(x.verso) : ''; };
    const tema = leggiTema(diTipo('theme') && zip.ha(diTipo('theme')) ? await zip.testo(diTipo('theme')) : '');
    const libro = {
      fogli: [], dal1904: /date1904="(1|true)"/.test(wb),
      stili: leggiStili(await testo(diTipo('styles') || `${cartella}styles.xml`), tema),
    };
    const scritte = zip.ha(diTipo('sharedStrings')) ? await leggiScritte(zip, diTipo('sharedStrings')) : [];
    for (const t of wb.match(/<sheet\b[^>]*>/g) || []) {
      const v = rel.get(attr(t, 'id'));
      const foglio = global.SN_FOGLIO_LETTURA.foglioVuoto(attr(t, 'name'));
      foglio.nascosto = /hidden/i.test(attr(t, 'state'));
      // Un foglio di solo grafico non ha celle: si vede il suo nome e il perché.
      if (!v || !/\/worksheet$/.test(v.tipo) || !zip.ha(intero(v.verso))) foglio.motivo = v && /chartsheet$/.test(v.tipo) ? 'grafico' : 'rovinato';
      else {
        const altri = libro.fogli.reduce((n, f) => n + f.righe.length, 0);
        try { await leggiFoglio(zip, intero(v.verso), foglio, scritte, (n) => avanza(altri + n)); } catch (e) {
          if (e.motivo === 'password' || e.motivo === 'grande') throw e;
          foglio.motivo = 'rovinato';
        }
      }
      libro.fogli.push(foglio);
    }
    if (!libro.fogli.length) throw Z().errore('rovinato');
    return libro;
  }

  global.SN_FOGLIO_XLSX = Object.freeze({ leggi, nomeColonna, INDICIZZATI });
})(typeof globalThis !== 'undefined' ? globalThis : self);
