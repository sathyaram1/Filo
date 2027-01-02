// Ruotare una foto senza perdere qualità (#4486): nel JPEG cambia solo l'orientamento scritto dalla fotocamera, nel PNG si
// girano i punti e si ricomprime senza perdita. PURO: byte dentro, byte fuori. Prove: tests/unit/cartelleOperazioni.test.mjs.

'use strict';

const zlib = require('node:zlib');

// Un quarto di giro a destra, per ognuno degli otto orientamenti (i pari di destra sono quelli specchiati).
const A_DESTRA = { 1: 6, 6: 3, 3: 8, 8: 1, 2: 7, 7: 4, 4: 5, 5: 2 };

/** Dove sta l'orientamento nell'EXIF di un JPEG: { dove, grande } | null. `dopo`: dove inserirne uno. */
function exif(b) {
  let i = 2; let dopo = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }
    if (m === 0xda || m === 0xd9) break;
    const lungo = b.readUInt16BE(i + 2);
    if (lungo < 2) break;
    if (m === 0xe0) dopo = i + 2 + lungo;
    if (m === 0xe1 && b.toString('latin1', i + 4, i + 10) === 'Exif\0\0') {
      const t = i + 10; const fine = i + 2 + lungo;
      const grande = b.toString('latin1', t, t + 2) === 'MM';
      const u16 = (p) => (grande ? b.readUInt16BE(p) : b.readUInt16LE(p));
      const ifd = t + (grande ? b.readUInt32BE(t + 4) : b.readUInt32LE(t + 4));
      if (ifd + 2 > fine) return { dopo, rotto: true };
      for (let k = 0, n = u16(ifd); k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > fine) break;
        if (u16(e) === 0x0112) return { dopo, dove: e + 8, grande };
      }
      const righe = ifd + 2 + u16(ifd) * 12;
      return righe + 4 > fine || lungo > 65000 ? { dopo, rotto: true } : { dopo, grande, senza: { segmento: i, t, ifd, righe, fine } };
    }
    i += 2 + lungo;
  }
  return { dopo };
}

/** Un EXIF senza orientamento: l'indice nuovo va in fondo, così gli indirizzi degli altri dati non si spostano. */
function conOrientamento(b, { segmento, t, ifd, righe, fine }, grande) {
  const u16 = (n) => { const x = Buffer.alloc(2); if (grande) x.writeUInt16BE(n); else x.writeUInt16LE(n); return x; };
  const u32 = (n) => { const x = Buffer.alloc(4); if (grande) x.writeUInt32BE(n); else x.writeUInt32LE(n); return x; };
  const leggi = (p) => (grande ? b.readUInt16BE(p) : b.readUInt16LE(p));
  const voci = [];
  for (let p = ifd + 2; p < righe; p += 12) voci.push(b.subarray(p, p + 12));
  const mia = Buffer.concat([u16(0x0112), u16(3), u32(1), u16(1), u16(0)]);
  const k = voci.findIndex((v) => leggi(v.byteOffset - b.byteOffset) > 0x0112);
  voci.splice(k < 0 ? voci.length : k, 0, mia);
  const pari = Buffer.alloc((fine - t) % 2);
  const nuovo = Buffer.concat([pari, u16(voci.length), ...voci, b.subarray(righe, righe + 4)]);
  const out = Buffer.concat([b.subarray(0, fine), nuovo, b.subarray(fine)]);
  out.writeUInt16BE(b.readUInt16BE(segmento + 2) + nuovo.length, segmento + 2);
  u32(fine - t + pari.length).copy(out, t + 4);
  return out;
}

function ruotaJpeg(b, giri) {
  let x = exif(b);
  if (x.senza) { b = conOrientamento(b, x.senza, x.grande); x = exif(b); }
  if (x.rotto) return null;
  let o = 1;
  if (x.dove) o = (x.grande ? b.readUInt16BE(x.dove) : b.readUInt16LE(x.dove)) || 1;
  if (!A_DESTRA[o]) o = 1;
  for (let k = 0; k < giri; k++) o = A_DESTRA[o];
  if (x.dove) {
    const out = Buffer.from(b);
    if (x.grande) out.writeUInt16BE(o, x.dove); else out.writeUInt16LE(o, x.dove);
    return out;
  }
  const s = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010001000000000000', 'hex');
  s.writeUInt16BE(o, 28);
  return Buffer.concat([b.subarray(0, x.dopo), s, b.subarray(x.dopo)]);
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function pezzo(tipo, dati) {
  const t = Buffer.concat([Buffer.from(tipo, 'latin1'), dati]);
  const n = Buffer.alloc(4); n.writeUInt32BE(dati.length);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
  return Buffer.concat([n, t, c]);
}
const CANALI = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function ruotaPng(b, giri) {
  const pezzi = []; const idat = [];
  for (let i = 8; i + 12 <= b.length;) {
    const n = b.readUInt32BE(i); const tipo = b.toString('latin1', i + 4, i + 8); const dati = b.subarray(i + 8, i + 8 + n);
    if (tipo === 'IDAT') { if (!idat.length) pezzi.push({ tipo }); idat.push(dati); } else pezzi.push({ tipo, dati });
    i += 12 + n;
  }
  const h = pezzi[0] && pezzi[0].tipo === 'IHDR' ? Buffer.from(pezzi[0].dati) : null;
  // Interlacciati, animati o con più punti in un byte: rari, e si dice che non si può.
  if (!h || h[12] || h[8] < 8 || pezzi.some((p) => p.tipo === 'acTL')) return null;
  const w = h.readUInt32BE(0); const a = h.readUInt32BE(4); const px = CANALI[h[9]] * (h[8] / 8); const riga = w * px;
  const r = zlib.inflateSync(Buffer.concat(idat)); const punti = Buffer.alloc(riga * a);
  if (r.length < (riga + 1) * a) return null;
  for (let y = 0; y < a; y++) {
    const f = r[y * (riga + 1)]; const da = y * (riga + 1) + 1; const qui = y * riga;
    for (let x = 0; x < riga; x++) {
      const s = x >= px ? punti[qui + x - px] : 0; const su = y ? punti[qui + x - riga] : 0; const ss = x >= px && y ? punti[qui + x - riga - px] : 0;
      let v = 0;
      if (f === 1) v = s; else if (f === 2) v = su; else if (f === 3) v = (s + su) >> 1;
      else if (f === 4) { const p = s + su - ss; const ps = Math.abs(p - s); const pu = Math.abs(p - su); const pd = Math.abs(p - ss); v = ps <= pu && ps <= pd ? s : pu <= pd ? su : ss; }
      punti[qui + x] = r[da + x] + v;
    }
  }
  const g = ((giri % 4) + 4) % 4; const W = g % 2 ? a : w; const A = g % 2 ? w : a; const lungo = W * px;
  // Ogni riga col filtro «sopra»: comprime quasi come l'originale e costa un giro solo.
  const out = Buffer.alloc((lungo + 1) * A); const nuovi = Buffer.alloc(lungo * A);
  for (let y = 0; y < a; y++) {
    for (let x = 0; x < w; x++) {
      const [X, Y] = g === 1 ? [a - 1 - y, x] : g === 2 ? [w - 1 - x, a - 1 - y] : g === 3 ? [y, w - 1 - x] : [x, y];
      const d = (Y * W + X) * px; const s = (y * w + x) * px;
      for (let k = 0; k < px; k++) nuovi[d + k] = punti[s + k];
    }
  }
  for (let y = 0; y < A; y++) {
    out[y * (lungo + 1)] = y ? 2 : 0;
    for (let x = 0; x < lungo; x++) out[y * (lungo + 1) + 1 + x] = nuovi[y * lungo + x] - (y ? nuovi[(y - 1) * lungo + x] : 0);
  }
  h.writeUInt32BE(W, 0); h.writeUInt32BE(A, 4);
  return Buffer.concat([b.subarray(0, 8), ...pezzi.map((p) => (p.tipo === 'IHDR' ? pezzo('IHDR', h) : p.tipo === 'IDAT' ? pezzo('IDAT', zlib.deflateSync(out, { level: 6 })) : pezzo(p.tipo, p.dati)))]);
}

/** I byte della foto girata di `giri` quarti a destra, o null se non si può senza perdere qualità. */
function ruota(b, giri = 1) {
  const g = ((giri % 4) + 4) % 4;
  if (b[0] === 0xff && b[1] === 0xd8) return ruotaJpeg(b, g);
  if (b.toString('latin1', 1, 4) === 'PNG') return ruotaPng(b, g);
  return null;
}

module.exports = { ruota, orientamento: (b) => { const x = exif(b); return x.dove ? (x.grande ? b.readUInt16BE(x.dove) : b.readUInt16LE(x.dove)) : 1; } };
