// Un file .xls (Excel 97-2003) diventa il libro del lettore dei fogli: il contenitore OLE e i record BIFF8. Molti siti di
// banche danno ancora questo formato. Le macro non si guardano nemmeno.

(function (global) {
  'use strict';

  const errore = (m) => global.SN_FOGLIO_ZIP.errore(m);
  const LIBERO = 0xfffffffa;

  // Un flusso dentro il contenitore OLE, col suo nome; null se non c'è.
  function contenitore(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const u32 = (p) => (p + 4 <= b.length ? dv.getUint32(p, true) : LIBERO);
    const lato = 1 << dv.getUint16(30, true);
    const mini = 1 << dv.getUint16(32, true);
    if (lato < 512 || lato > 4096) throw errore('rovinato');
    const dove = (s) => (s + 1) * lato;
    const difat = [];
    for (let i = 0; i < 109; i++) difat.push(u32(76 + i * 4));
    for (let s = u32(68), n = 0; s < LIBERO && n < 4096; n++) {
      for (let i = 0; i < lato / 4 - 1; i++) difat.push(u32(dove(s) + i * 4));
      s = u32(dove(s) + lato - 4);
    }
    const fat = [];
    for (const s of difat) if (s < LIBERO) for (let i = 0; i < lato / 4; i++) fat.push(u32(dove(s) + i * 4));
    const catena = (s, tabella) => {
      const out = [];
      for (let n = 0; s < LIBERO && n <= tabella.length; n++) { out.push(s); s = tabella[s] ?? LIBERO; }
      return out;
    };
    const flusso = (s, quanto) => {
      const pezzi = catena(s, fat);
      const out = new Uint8Array(pezzi.length * lato);
      pezzi.forEach((p, i) => out.set(b.subarray(dove(p), dove(p) + lato), i * lato));
      return quanto == null ? out : out.subarray(0, quanto);
    };
    const elenco = flusso(u32(48));
    const miniFat = [];
    { const m = flusso(u32(60)); const v = new DataView(m.buffer); for (let i = 0; i + 4 <= m.length; i += 4) miniFat.push(v.getUint32(i, true)); }
    const ev = new DataView(elenco.buffer);
    const voci = new Map();
    let miniDati = null;
    for (let p = 0; p + 128 <= elenco.length; p += 128) {
      const ln = ev.getUint16(p + 64, true);
      if (ln < 2 || ln > 64) continue;
      let nome = '';
      for (let i = 0; i < ln - 2; i += 2) nome += String.fromCharCode(ev.getUint16(p + i, true));
      const v = { inizio: ev.getUint32(p + 116, true), quanto: ev.getUint32(p + 120, true) };
      if (elenco[p + 66] === 5) miniDati = flusso(v.inizio, v.quanto);
      else voci.set(nome, v);
    }
    return {
      ha: (n) => voci.has(n),
      leggi(n) {
        const v = voci.get(n);
        if (!v) return null;
        if (v.quanto >= 4096 || !miniDati) return flusso(v.inizio, v.quanto);
        const pezzi = catena(v.inizio, miniFat);
        const out = new Uint8Array(pezzi.length * mini);
        pezzi.forEach((p, i) => out.set(miniDati.subarray(p * mini, (p + 1) * mini), i * mini));
        return out.subarray(0, v.quanto);
      },
    };
  }

  // Le scritte passano da un record al suo seguito (CONTINUE) anche a metà di una parola, e lì l'alfabeto si ridichiara.
  function lettoreScritte(blocchi) {
    let k = 0;
    let p = 0;
    const giro = () => { while (k < blocchi.length && p >= blocchi[k].length) { k++; p = 0; } return k < blocchi.length; };
    const u8 = () => (giro() ? blocchi[k][p++] : 0);
    const u16 = () => u8() | (u8() << 8);
    const u32 = () => (u16() | (u16() << 16)) >>> 0;
    const salta = (n) => { while (n > 0 && giro()) { const x = Math.min(n, blocchi[k].length - p); p += x; n -= x; } };
    function stringa(n) {
      let segni = u8();
      const ricchi = segni & 8 ? u16() : 0;
      const estesi = segni & 4 ? u32() : 0;
      let out = '';
      while (n > 0 && k < blocchi.length) {
        if (p >= blocchi[k].length) { if (!giro()) break; segni = (segni & ~1) | (blocchi[k][p++] & 1); }
        const largo = segni & 1;
        const q = Math.min(n, largo ? (blocchi[k].length - p) >> 1 : blocchi[k].length - p);
        if (!q) { p = blocchi[k].length; continue; }
        const parti = [];
        for (let i = 0; i < q; i++) { parti.push(largo ? blocchi[k][p] | (blocchi[k][p + 1] << 8) : blocchi[k][p]); p += largo ? 2 : 1; }
        for (let i = 0; i < parti.length; i += 8192) out += String.fromCharCode(...parti.slice(i, i + 8192));
        n -= q;
      }
      salta(ricchi * 4 + estesi);
      return out;
    }
    return { u16, u32, stringa };
  }

  function rk(v) {
    let n;
    if (v & 2) n = v >> 2;
    else { const d = new DataView(new ArrayBuffer(8)); d.setUint32(4, (v & 0xfffffffc) >>> 0, true); n = d.getFloat64(0, true); }
    return v & 1 ? n / 100 : n;
  }

  const ERRORI = { 0: '#NULLO!', 7: '#DIV/0!', 15: '#VALORE!', 23: '#RIF!', 29: '#NOME?', 36: '#NUM!', 42: '#N/D' };

  function leggi(byte, avanza = () => {}) {
    const ole = contenitore(byte);
    if (ole.ha('EncryptedPackage')) throw errore('password');
    const b = ole.leggi('Workbook') || ole.leggi('Book');
    if (!b) throw errore('rovinato');
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const libro = { fogli: [], stili: [], dal1904: false };
    const formati = { ...global.SN_FOGLIO_FORMATI.DI_SERIE };
    const caratteri = [];
    const posti = new Map();
    let tavolozza = global.SN_FOGLIO_XLSX.INDICIZZATI.map((c) => `#${c}`);
    const xf = [];
    let scritte = [];
    let f = null;
    let ultima = null;
    const metti = (r, c, val, s) => {
      if (!f || val === '' || val == null) return;
      const riga = f.righe[r] || (f.righe[r] = { v: [], s: [] });
      riga.v[c] = val;
      riga.s[c] = s;
      if (c >= f.colonne) f.colonne = c + 1;
    };
    const vuota = (r, c, s) => { if (f) (f.righe[r] || (f.righe[r] = { v: [], s: [] })).s[c] = s; };
    for (let p = 0; p + 4 <= b.length;) {
      const inizio = p;
      const id = dv.getUint16(p, true);
      const l = dv.getUint16(p + 2, true);
      const q = p + 4;
      p = q + l;
      if (p > b.length) break;
      const u8 = (i) => b[q + i];
      const u16 = (i) => dv.getUint16(q + i, true);
      const testo16 = (i, n) => lettoreScritte([b.subarray(q + i, q + l)]).stringa(n);
      switch (id) {
        case 0x809: {
          if (u16(0) !== 0x600) throw errore('vecchio');
          f = posti.get(inizio) || null;
          if (f && u16(2) !== 0x10) { f.motivo = u16(2) === 0x20 ? 'grafico' : 'rovinato'; f = null; }
          break;
        }
        case 0x0a: if (f) avanza(libro.fogli.reduce((n, x) => n + x.righe.length, 0)); f = null; break;
        case 0x2f: throw errore('password');
        case 0x22: libro.dal1904 = u16(0) === 1; break;
        case 0x85: {
          const nuovo = global.SN_FOGLIO_LETTURA.foglioVuoto(testo16(7, u8(6)));
          nuovo.nascosto = (u8(4) & 3) !== 0;
          // I moduli delle macro non sono fogli.
          if (u8(5) !== 6) { libro.fogli.push(nuovo); posti.set(dv.getUint32(q, true), nuovo); }
          break;
        }
        case 0xfc: {
          const blocchi = [b.subarray(q, q + l)];
          while (p + 4 <= b.length && dv.getUint16(p, true) === 0x3c) { const n = dv.getUint16(p + 2, true); blocchi.push(b.subarray(p + 4, p + 4 + n)); p += 4 + n; }
          const s = lettoreScritte(blocchi);
          s.u32();
          const n = s.u32();
          scritte = [];
          for (let i = 0; i < n; i++) scritte.push(s.stringa(s.u16()));
          break;
        }
        case 0x41e: formati[u16(0)] = testo16(4, u16(2)); break;
        // Il carattere numero 4 nel file non esiste: dopo il quarto gli indici saltano di uno.
        case 0x31: caratteri.push({ ink: u16(4), i: (u16(2) & 2) !== 0, b: u16(6) >= 600 }); if (caratteri.length === 4) caratteri.push(null); break;
        case 0x92: {
          tavolozza = tavolozza.slice();
          for (let i = 0; i < u16(0); i++) tavolozza[8 + i] = `#${[0, 1, 2].map((k) => u8(2 + i * 4 + k).toString(16).padStart(2, '0')).join('')}`;
          break;
        }
        case 0xe0: xf.push({ nf: u16(2), font: u16(0), al: u8(6) & 7, motivo: dv.getUint32(q + 14, true) >>> 26, fondo: u16(18) & 0x7f }); break;
        case 0x208: if (f && (dv.getUint32(q + 12, true) & 0x20)) f.righeNascoste.add(u16(0)); break;
        case 0x7d: {
          if (!f) break;
          for (let c = u16(0); c <= Math.min(255, u16(2)); c++) { f.larghezze[c] = Math.round((u16(4) / 256) * 7 + 5); if (u16(8) & 1) f.colNascoste.add(c); }
          break;
        }
        case 0xfd: metti(u16(0), u16(2), scritte[dv.getUint32(q + 6, true)], u16(4)); break;
        case 0x204: case 0xd6: metti(u16(0), u16(2), testo16(8, u16(6)), u16(4)); break;
        case 0x203: metti(u16(0), u16(2), dv.getFloat64(q + 6, true), u16(4)); break;
        case 0x27e: metti(u16(0), u16(2), rk(dv.getInt32(q + 6, true)), u16(4)); break;
        case 0xbd: for (let i = 0, c = u16(2); 4 + i * 6 + 6 <= l - 2; i++, c++) metti(u16(0), c, rk(dv.getInt32(q + 4 + i * 6 + 2, true)), u16(4 + i * 6)); break;
        case 0x201: vuota(u16(0), u16(2), u16(4)); break;
        case 0xbe: for (let i = 0, c = u16(2); 4 + i * 2 + 2 <= l - 2; i++, c++) vuota(u16(0), c, u16(4 + i * 2)); break;
        case 0x205: metti(u16(0), u16(2), u8(7) ? { t: ERRORI[u8(6)] || '#ERRORE', k: 'e' } : u8(6) === 1, u16(4)); break;
        case 0x06: {
          const r = u16(0);
          const c = u16(2);
          if (f) f.formule.set(r * 16384 + c, '');
          if (u16(12) !== 0xffff) metti(r, c, dv.getFloat64(q + 6, true), u16(4));
          else if (u8(6) === 1) metti(r, c, u8(8) === 1, u16(4));
          else if (u8(6) === 2) metti(r, c, { t: ERRORI[u8(8)] || '#ERRORE', k: 'e' }, u16(4));
          else if (u8(6) === 0) ultima = [r, c, u16(4)];
          break;
        }
        case 0x207: if (ultima) { metti(ultima[0], ultima[1], testo16(2, u16(0)), ultima[2]); ultima = null; } break;
        case 0xe5: if (f) for (let i = 0; i < u16(0); i++) f.unioni.push([u16(2 + i * 8), u16(6 + i * 8), u16(4 + i * 8), u16(8 + i * 8)]); break;
        case 0x9d: if (f) f.filtroNelFile = true; break;
        default:
      }
    }
    if (!libro.fogli.length) throw errore('rovinato');
    libro.stili = xf.map((x) => {
      const c = caratteri[x.font] || {};
      return {
        nf: formati[x.nf] || 'General', b: !!c.b, i: !!c.i,
        ink: c.ink >= 8 && c.ink < 64 ? tavolozza[c.ink] : '', fondo: x.motivo === 1 && x.fondo < 64 ? tavolozza[x.fondo] : '',
        al: ['', 'left', 'center', 'right'][x.al] || '',
      };
    });
    return libro;
  }

  global.SN_FOGLIO_XLS = Object.freeze({ leggi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
