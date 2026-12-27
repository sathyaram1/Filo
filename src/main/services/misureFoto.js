// Le misure di una foto lette dai suoi byte: il main non ha un canvas, e Electron qui non apre un AVIF.
// Serve a dire se l'immagine di una chat è il ridisegno di un file. Non misurabile vuol dire elenco vuoto, mai un'ipotesi.

'use strict';

require('../../shared/misureImmagine.js');

const LATO = () => (globalThis.SN_CONST && globalThis.SN_CONST.ALLEGATI_CHAT && globalThis.SN_CONST.ALLEGATI_CHAT.latoRimpicciolita) || 2048;

const byteDi = (dataUrl) => Buffer.from(String(dataUrl || '').slice(String(dataUrl || '').indexOf(',') + 1), 'base64');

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
  const chat = globalThis.SN_MISURE_IMMAGINE.di(byteDi(ridisegnata));
  if (!chat) return false;
  const f = byteDi(file);
  return [...bmp(f), ...ico(f), ...avif(f)].some(([w, h]) => {
    const k = Math.min(1, LATO() / Math.max(w, h));
    return Math.abs(w * k - chat.w) <= 1 && Math.abs(h * k - chat.h) <= 1;
  });
}

module.exports = { puoEssereIlRidisegno };
