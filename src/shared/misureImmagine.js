// Larghezza e altezza che un PNG o un JPEG dichiara nell'intestazione, lette dai byte senza decodificare. L'unico lettore:
// lo usano l'impronta (improntaPixel.js), i marchi (marchiInvisibili.js) e il confronto delle foto (misureFoto.js).

(function (global) {
  'use strict';

  const u16 = (b, i) => (b[i] << 8) | b[i + 1];
  const u32 = (b, i) => u16(b, i) * 0x10000 + u16(b, i + 2);

  function png(b) {
    if (b.length < 24 || u32(b, 0) !== 0x89504e47 || u32(b, 12) !== 0x49484452) return null; // «IHDR»
    return { w: u32(b, 16), h: u32(b, 20) };
  }

  // Dal primo SOF. Byte di riempimento e marcatori senza lunghezza (RST, TEM) sono leciti: fermarsi lì perde la misura.
  function jpeg(b) {
    if (b.length < 4 || u16(b, 0) !== 0xffd8) return null;
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: u16(b, i + 7), h: u16(b, i + 5), componenti: b[i + 9] };
      if (m === 0xd9 || m === 0xda) return null;
      i += 2 + u16(b, i + 2);
    }
    return null;
  }

  // null se non è né l'uno né l'altro, o se la misura non si legge.
  const di = (b) => png(b) || jpeg(b);

  global.SN_MISURE_IMMAGINE = Object.freeze({ di, png, jpeg });
})(typeof globalThis !== 'undefined' ? globalThis : this);
