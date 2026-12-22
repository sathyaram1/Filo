// Le misure di una foto lette dai suoi byte: il main non ha un canvas, e Electron qui non apre AVIF e BMP.
// Serve a dire se l'immagine di una chat è il ridisegno di un file. Non misurabile vuol dire elenco vuoto, mai un'ipotesi.

'use strict';

const LATO = () => (globalThis.SN_CONST && globalThis.SN_CONST.ALLEGATI_CHAT && globalThis.SN_CONST.ALLEGATI_CHAT.latoRimpicciolita) || 2048;

const byteDi = (dataUrl) => Buffer.from(String(dataUrl || '').slice(String(dataUrl || '').indexOf(',') + 1), 'base64');

function png(b) {
  return b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 ? [[b.readUInt32BE(16), b.readUInt32BE(20)]] : [];
}

function jpeg(b) {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return [];
  for (let i = 2; i + 9 <= b.length;) {
    if (b[i] !== 0xff) return [];
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [[b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return [];
}

function bmp(b) {
  return b.length >= 26 && b.toString('latin1', 0, 2) === 'BM' && b.readUInt32LE(14) >= 40 ? [[Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22))]] : [];
}

// Quale delle misure di un'icona disegna il canvas lo decide Chromium: valgono tutte.
function ico(b) {
  if (b.length < 6 || b.readUInt32LE(0) !== 0x00010000) return [];
  const out = [];
  for (let i = 6; i < 6 + 16 * b.readUInt16LE(4) && i + 2 <= b.length; i += 16) out.push([b[i] || 256, b[i + 1] || 256]);
  return out;
}

// Un AVIF dichiara una misura per ogni immagine che contiene, e la rotazione a parte: valgono tutte, nei due versi.
function avif(b) {
  if (b.length < 12 || b.toString('latin1', 4, 8) !== 'ftyp') return [];
  const out = [];
  for (let i = b.indexOf('ispe'); i >= 0 && i + 16 <= b.length; i = b.indexOf('ispe', i + 4)) {
    const [w, h] = [b.readUInt32BE(i + 8), b.readUInt32BE(i + 12)];
    out.push([w, h], [h, w]);
  }
  return out;
}

// `ridisegnata`: l'immagine che la chat tiene (PNG o JPEG); `file`: i byte della foto sul disco.
function puoEssereIlRidisegno(ridisegnata, file) {
  const r = byteDi(ridisegnata);
  const [chat] = [...png(r), ...jpeg(r)];
  if (!chat) return false;
  const f = byteDi(file);
  return [...bmp(f), ...ico(f), ...avif(f)].some(([w, h]) => {
    const k = Math.min(1, LATO() / Math.max(w, h));
    return Math.abs(w * k - chat[0]) <= 1 && Math.abs(h * k - chat[1]) <= 1;
  });
}

module.exports = { puoEssereIlRidisegno };
