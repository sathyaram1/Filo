// L'impronta di un'immagine per i suoi pixel: gli appunti ricodificano una copia, e i byte cambiano mentre i pixel no.
// Decodifica nel processo principale, quindi prima guarda quanti pixel dichiara l'intestazione (#946).
// La usano le credenziali C2PA (firmatariC2pa.js) e la cronologia appunti (appuntiTolti.js).
'use strict';

const crypto = require('node:crypto');
require('../../shared/misureImmagine.js');

// Un PNG di pochi MB può dichiarare miliardi di pixel.
const MAX_PIXEL = 100_000_000;

function pixelDichiarati(b) {
  const m = globalThis.SN_MISURE_IMMAGINE.di(b);
  return m ? m.w * m.h : 0;
}

function byteDaDataUrl(s) {
  const m = /^data:[^,]*;base64,(.*)$/s.exec(s);
  if (!m) return null;
  try {
    const b = Buffer.from(m[1], 'base64');
    return b.length ? b : null;
  } catch (_) { return null; }
}

function immagine(x) {
  if (!x) return null;
  if (typeof x.toBitmap === 'function') return x;
  const b = typeof x === 'string' ? byteDaDataUrl(x) : Buffer.from(x);
  if (!b || pixelDichiarati(b) > MAX_PIXEL) return null;
  try { return require('electron').nativeImage.createFromBuffer(b); } catch (_) { return null; }
}

/** Da byte, data URL o immagine già decodificata; '' se non si decodifica o è troppo grande. */
function impronta(x) {
  const img = immagine(x);
  if (!img || img.isEmpty()) return '';
  const { width, height } = img.getSize();
  if (width * height > MAX_PIXEL) return '';
  return crypto.createHash('sha256').update(`${width}x${height}:`).update(img.toBitmap()).digest('hex');
}

module.exports = { impronta, pixelDichiarati, MAX_PIXEL };
