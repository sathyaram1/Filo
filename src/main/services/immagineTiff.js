// Le immagini TIFF in pixel per il nome sensato (#1266), dove il sistema non le apre: senza compressione, LZW,
// Deflate e PackBits si decodificano qui; le scansioni in bianco e nero (CCITT G4) diventano un PDF che pdf.js legge.
// Solo la prima immagine del file e mai oltre il tetto dei punti. Regole: tests/unit/immagineTiff.test.mjs.

'use strict';

const zlib = require('node:zlib');

// Una scansione A4 a 600 punti per pollice sta sotto; oltre, la memoria di un PC normale non basta.
const PUNTI_MAX = 60 * 1000 * 1000;

function leggiIfd(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null;
  const ordine = buf.toString('latin1', 0, 2);
  const le = ordine === 'II';
  if (!le && ordine !== 'MM') return null;
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > buf.length) return null;
  const n = u16(ifd);
  const tag = {};
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > buf.length) break;
    const id = u16(e);
    const tipo = u16(e + 2);
    const quanti = u32(e + 4);
    const misura = { 1: 1, 3: 2, 4: 4 }[tipo];
    if (!misura || quanti > 1e6) continue;
    const pos = misura * quanti <= 4 ? e + 8 : u32(e + 8);
    if (pos + misura * quanti > buf.length) continue;
    const v = [];
    for (let k = 0; k < quanti; k++) v.push(tipo === 1 ? buf[pos + k] : tipo === 3 ? u16(pos + 2 * k) : u32(pos + 4 * k));
    tag[id] = v;
  }
  return { tag, le };
}

// LZW del TIFF: codici dal bit più alto, 256 azzera, 257 chiude, la larghezza cresce un codice prima (early change).
function lzw(src, max) {
  const out = Buffer.alloc(max);
  const prefisso = new Int32Array(4096);
  const ultimo = new Uint8Array(4096);
  const primo = new Uint8Array(4096);
  const lunghezza = new Int32Array(4096);
  for (let i = 0; i < 256; i++) { prefisso[i] = -1; ultimo[i] = i; primo[i] = i; lunghezza[i] = 1; }
  let o = 0;
  let bit = 0;
  let larghezza = 9;
  let prossimo = 258;
  let prima = -1;
  const totaleBit = src.length * 8;
  const leggi = () => {
    if (bit + larghezza > totaleBit) return 257;
    let c = 0;
    for (let k = 0; k < larghezza; k++, bit++) c = (c << 1) | ((src[bit >> 3] >> (7 - (bit & 7))) & 1);
    return c;
  };
  const scrivi = (c) => {
    const l = lunghezza[c];
    let p = c;
    for (let k = l - 1; k >= 0; k--) { if (o + k < max) out[o + k] = ultimo[p]; p = prefisso[p]; }
    o += l;
  };
  const aggiungi = (p, car) => {
    if (prossimo >= 4096) return;
    prefisso[prossimo] = p; ultimo[prossimo] = car; primo[prossimo] = primo[p]; lunghezza[prossimo] = lunghezza[p] + 1;
    prossimo++;
    if (prossimo >= (1 << larghezza) - 1 && larghezza < 12) larghezza++;
  };
  while (o < max) {
    const c = leggi();
    if (c === 257) break;
    if (c === 256) { larghezza = 9; prossimo = 258; prima = -1; continue; }
    if (prima === -1) { if (c > 255) break; scrivi(c); prima = c; continue; }
    if (c < prossimo) { aggiungi(prima, primo[c]); scrivi(c); }
    else if (c === prossimo) { aggiungi(prima, primo[prima]); scrivi(c); }
    else break;
    prima = c;
  }
  return out.subarray(0, Math.min(o, max));
}

function packBits(src, max) {
  const out = Buffer.alloc(max);
  let i = 0;
  let o = 0;
  while (i < src.length && o < max) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { for (let k = 0; k <= n && i < src.length && o < max; k++) out[o++] = src[i++]; }
    else if (n !== -128) { const v = src[i++]; for (let k = 0; k < 1 - n && o < max; k++) out[o++] = v; }
  }
  return out.subarray(0, o);
}

// Un PDF di una pagina con l'immagine CCITT così com'è: pdf.js la decodifica (immagineDellaPagina di nomiFile.js).
function pdfCcitt({ width, height, dati, k = -1, blackIs1 = false }) {
  const contenuto = `q ${width} 0 0 ${height} 0 0 cm /Im1 Do Q`;
  const oggetti = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`),
    Buffer.from(`<< /Length ${contenuto.length} >>\nstream\n${contenuto}\nendstream`),
    Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 1 `
        + `/Filter /CCITTFaxDecode /DecodeParms << /K ${k} /Columns ${width} /Rows ${height} /BlackIs1 ${blackIs1} >> /Length ${dati.length} >>\nstream\n`),
      dati,
      Buffer.from('\nendstream'),
    ]),
  ];
  let out = Buffer.from('%PDF-1.4\n', 'latin1');
  const pos = [];
  oggetti.forEach((x, i) => { pos.push(out.length); out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`), x, Buffer.from('\nendobj\n')]); });
  const xref = out.length;
  return Buffer.concat([out, Buffer.from(`xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n`
    + pos.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)]);
}

// → { width, height, channels, data } (1 o 3 canali, 8 bit) | { pdf } per le scansioni CCITT | { errore }.
function leggi(buf) {
  const ifd = leggiIfd(buf);
  if (!ifd) return { errore: 'non è un TIFF che Filo sa leggere' };
  const { tag, le } = ifd;
  const uno = (id, def) => (tag[id] && tag[id].length ? tag[id][0] : def);
  const width = uno(256, 0);
  const height = uno(257, 0);
  if (!(width > 0 && height > 0) || width * height > PUNTI_MAX) return { errore: 'l\'immagine è troppo grande o rotta' };
  if (tag[322] || tag[324]) return { errore: 'è un TIFF a tasselli, che Filo non sa ancora leggere' };
  const compressione = uno(259, 1);
  const foto = uno(262, 1);
  const spp = uno(277, 1);
  const bps = uno(258, 1);
  const offsets = tag[273] || [];
  const misure = tag[279] || [];
  const righePerStriscia = Math.min(uno(278, height), height);
  if (!offsets.length || offsets.length !== misure.length) return { errore: 'l\'immagine è rotta' };
  const striscia = (i) => buf.subarray(offsets[i], Math.min(buf.length, offsets[i] + misure[i]));

  if (compressione === 4) {
    // Di una scansione a più strisce basta la prima: la testa della pagina è quella che dice cos'è.
    const righe = offsets.length === 1 ? height : righePerStriscia;
    return { pdf: pdfCcitt({ width, height: righe, dati: striscia(0), blackIs1: foto === 1 }) };
  }
  if (uno(284, 1) !== 1) return { errore: 'i colori sono salvati in piani separati, che Filo non sa ancora leggere' };
  if (![1, 4, 8, 16].includes(bps) || (bps === 16 && foto === 3)) return { errore: 'usa una profondità di colore che Filo non sa ancora leggere' };
  const perRiga = Math.ceil((width * spp * bps) / 8);
  const totale = perRiga * height;
  const grezzi = Buffer.alloc(totale);
  let o = 0;
  for (let i = 0; i < offsets.length && o < totale; i++) {
    const righe = Math.min(righePerStriscia, height - Math.floor(o / perRiga));
    const atteso = righe * perRiga;
    let s;
    if (compressione === 1) s = striscia(i);
    else if (compressione === 5) s = lzw(striscia(i), atteso);
    else if (compressione === 8 || compressione === 32946) {
      try { s = zlib.inflateSync(striscia(i), { maxOutputLength: Math.max(atteso, 1) }); } catch (_) { s = Buffer.alloc(0); }
    } else if (compressione === 32773) s = packBits(striscia(i), atteso);
    else return { errore: 'è compresso in un modo che Filo non sa ancora leggere' };
    s.copy(grezzi, o, 0, Math.min(s.length, atteso, totale - o));
    o += atteso;
  }
  if (uno(317, 1) === 2 && bps === 8) {
    for (let y = 0; y < height; y++) {
      const r = y * perRiga;
      for (let x = spp; x < width * spp; x++) grezzi[r + x] = (grezzi[r + x] + grezzi[r + x - spp]) & 255;
    }
  }
  if (uno(317, 1) === 2 && bps === 16) {
    const l16 = (p) => (le ? grezzi.readUInt16LE(p) : grezzi.readUInt16BE(p));
    const s16 = (p, v) => (le ? grezzi.writeUInt16LE(v, p) : grezzi.writeUInt16BE(v, p));
    for (let y = 0; y < height; y++) {
      const r = y * perRiga;
      for (let x = spp; x < width * spp; x++) s16(r + 2 * x, (l16(r + 2 * x) + l16(r + 2 * (x - spp))) & 0xffff);
    }
  }
  const campione = (y, x, c) => {
    const i = x * spp + c;
    if (bps === 8) return grezzi[y * perRiga + i];
    if (bps === 16) return grezzi[y * perRiga + 2 * i + (le ? 1 : 0)];
    const per = 8 / bps;
    const v = (grezzi[y * perRiga + Math.floor(i / per)] >> ((per - 1 - (i % per)) * bps)) & ((1 << bps) - 1);
    return bps === 1 ? v * 255 : v * 17;
  };
  if (foto === 0 || foto === 1) {
    const data = Buffer.alloc(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) { const v = campione(y, x, 0); data[y * width + x] = foto === 0 ? 255 - v : v; }
    }
    return { width, height, channels: 1, data };
  }
  if (foto === 2 && spp >= 3) {
    const data = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = campione(y, x, c);
    }
    return { width, height, channels: 3, data };
  }
  if (foto === 3 && tag[320]) {
    const mappa = tag[320];
    const n = 1 << bps;
    const indice = (y, x) => {
      if (bps === 8) return grezzi[y * perRiga + x];
      const per = 8 / bps;
      return (grezzi[y * perRiga + Math.floor(x / per)] >> ((per - 1 - (x % per)) * bps)) & (n - 1);
    };
    const data = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const k = indice(y, x);
        for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = (mappa[c * n + k] || 0) >> 8;
      }
    }
    return { width, height, channels: 3, data };
  }
  return { errore: 'usa colori che Filo non sa ancora leggere' };
}

module.exports = { leggi, lzw, packBits, pdfCcitt, PUNTI_MAX };
