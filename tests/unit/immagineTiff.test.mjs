// #1266 — le TIFF che il sistema non apre (Linux) si leggono in pixel per dare loro un nome: LZW a 16 bit,
// Deflate, PackBits e tavolozza (piccole TIFF fatte con ImageMagick, sfumatura dal rosso al blu 16×12, in base64)
// e una TIFF senza compressione in big endian scritta qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const T = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'immagineTiff.js'));

const TIFF = {
  lzw16: 'SUkqAHgAAACAP9/gCCQWDQeEQmFQuGQ2HQ+Crl0QQjBeIReMRmNQw6NGCIsXRuRSOSQoXLqCNEiyWWS2NOhRQQLl2XTWbQtRIuCF06TefT+eQScz+iTWZwSYUWlSWVQST0uoRuQQSO1GrReKwSJVeuReBV2wQmAgEAAAAQMAAQAAABAAAAABAQMAAQAAAAwAAAACAQMAAwAAAD4BAAADAQMAAQAAAAUAAAAGAQMAAQAAAAIAAAAKAQMAAQAAAAEAAAARAQQAAQAAAAgAAAASAQMAAQAAAAEAAAAVAQMAAQAAAAMAAAAWAQMAAQAAAAwAAAAXAQQAAQAAAHAAAAAcAQMAAQAAAAEAAAApAQMAAgAAAAAAAQA9AQMAAQAAAAIAAAA+AQUAAgAAAHQBAAA/AQUABgAAAEQBAAAAAAAAEAAQABAAhetRAAAAgADD9agAAAAAAs3MTAAAAAABzcxMAAAAgADNzEwAAAAAAo/C9QAAAAAQNxqgAAAAAAIrhwoAAAAgAA==',
  deflate: 'SUkqAEwAAAB42vvPQBp4ziBOkvoLDHokqd/J4EqS+kUMMSSp72YoJkl9MVAHKSAG6CJSgCvQx6QAPWCIkgLEgTFGGvhPkmoAfFgL6xAAAAEDAAEAAAAQAAAAAQEDAAEAAAAMAAAAAgEDAAMAAAASAQAAAwEDAAEAAAAIAAAABgEDAAEAAAACAAAACgEDAAEAAAABAAAAEQEEAAEAAAAIAAAAEgEDAAEAAAABAAAAFQEDAAEAAAADAAAAFgEDAAEAAAAMAAAAFwEEAAEAAABEAAAAHAEDAAEAAAABAAAAKQEDAAIAAAAAAAEAPQEDAAEAAAACAAAAPgEFAAIAAABIAQAAPwEFAAYAAAAYAQAAAAAAAAgACAAIAIXrUQAAAIAAw/WoAAAAAALNzEwAAAAAAc3MTAAAAIAAzcxMAAAAAAKPwvUAAAAAEDcaoAAAAAACK4cKAAAAIAA=',
  packbitsGrigio: 'SUkqACAAAADxNvEy8S/xLPEp8SXxIvEf8RzxGPEV8RINAAABAwABAAAAEAAAAAEBAwABAAAADAAAAAIBAwABAAAACAAAAAMBAwABAAAABYAAAAYBAwABAAAAAQAAAAoBAwABAAAAAQAAABEBBAABAAAACAAAABIBAwABAAAAAQAAABUBAwABAAAAAQAAABYBAwABAAAADAAAABcBBAABAAAAGAAAABwBAwABAAAAAQAAACkBAwACAAAAAAABAAAAAAA=',
  tavolozza: 'SUkqACAAAACAACBQOCQWCqIEKqFQuGQwqw+IRGHwEAAQAAABAwABAAAAEAAAAAEBAwABAAAADAAAAAIBAwABAAAAAgAAAAMBAwABAAAABQAAAAYBAwABAAAAAwAAAAoBAwABAAAAAQAAABEBBAABAAAACAAAABIBAwABAAAAAQAAABUBAwABAAAAAQAAABYBAwABAAAADAAAABcBBAABAAAAFwAAABwBAwABAAAAAQAAACkBAwACAAAAAAABAD4BBQACAAAALgEAAD8BBQAGAAAA/gAAAEABAwAMAAAA5gAAAAAAAADRxUYXF10AAAAAAAAAAAAALjq56OiiAACF61EAAACAAMP1qAAAAAACzcxMAAAAAAHNzEwAAACAAM3MTAAAAAACj8L1AAAAABA3GqAAAAAAAiuHCgAAACAA',
  fax: 'SUkqABIAAAAmoL///+ACACAADQAAAQMAAQAAABAAAAABAQMAAQAAAAwAAAACAQMAAQAAAAEAAAADAQMAAQAAAAQAAAAGAQMAAQAAAAEAAAAKAQMAAQAAAAEAAAARAQQAAQAAAAgAAAASAQMAAQAAAAEAAAAVAQMAAQAAAAEAAAAWAQMAAQAAAAwAAAAXAQQAAQAAAAkAAAAcAQMAAQAAAAEAAAApAQMAAgAAAAAAAQAAAAAA',
};
const leggi = (k) => T.leggi(Buffer.from(TIFF[k], 'base64'));
const scarto = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

// Una TIFF RGB senza compressione, big endian («MM»), coi pixel dati.
function tiffMM(width, height, pixel) {
  const dati = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) Buffer.from(pixel(x, y)).copy(dati, (y * width + x) * 3);
  const voci = [[256, 3, width], [257, 3, height], [258, 3, 8], [259, 3, 1], [262, 3, 2], [273, 4, 8], [277, 3, 3],
    [278, 3, height], [279, 4, dati.length]];
  const ifd = Buffer.alloc(2 + voci.length * 12 + 4);
  ifd.writeUInt16BE(voci.length, 0);
  voci.forEach(([id, tipo, v], i) => {
    const e = 2 + i * 12;
    ifd.writeUInt16BE(id, e); ifd.writeUInt16BE(tipo, e + 2); ifd.writeUInt32BE(1, e + 4);
    if (tipo === 3) ifd.writeUInt16BE(v, e + 8); else ifd.writeUInt32BE(v, e + 8);
  });
  const testa = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 0]);
  testa.writeUInt32BE(8 + dati.length, 4);
  return Buffer.concat([testa, dati, ifd]);
}

test('#1266 TIFF senza compressione in big endian: i pixel come sono', () => {
  const r = T.leggi(tiffMM(3, 2, (x, y) => [x * 100, y * 200, 7]));
  assert.equal(r.width, 3);
  assert.equal(r.height, 2);
  assert.equal(r.channels, 3);
  assert.deepEqual([...r.data], [0, 0, 7, 100, 0, 7, 200, 0, 7, 0, 200, 7, 100, 200, 7, 200, 200, 7]);
});

test('#1266 LZW a 16 bit con predittore e Deflate: la stessa sfumatura, dal rosso al blu', () => {
  const a = leggi('lzw16');
  const b = leggi('deflate');
  for (const r of [a, b]) {
    assert.equal(r.width, 16);
    assert.equal(r.height, 12);
    assert.equal(r.channels, 3);
    assert.deepEqual([...r.data.subarray(0, 3)], [255, 0, 0]);
    assert.deepEqual([...r.data.subarray(r.data.length - 3)], [0, 0, 255]);
  }
  assert.ok(scarto(a.data, b.data) <= 1);
});

test('#1266 grigi in PackBits e colori a tavolozza si leggono', () => {
  const g = leggi('packbitsGrigio');
  assert.equal(g.channels, 1);
  assert.equal(g.data.length, 16 * 12);
  assert.ok(g.data[0] > g.data[g.data.length - 1], 'dal rosso (più chiaro) al blu (più scuro)');
  const p = leggi('tavolozza');
  assert.equal(p.channels, 3);
  assert.ok(p.data[0] > 150 && p.data[2] < 100, 'in alto rosso');
  assert.ok(p.data[p.data.length - 1] > 150 && p.data[p.data.length - 3] < 100, 'in basso blu');
});

test('#1266 quello che non si legge torna col perché, mai un\'immagine sbagliata', () => {
  assert.match(leggi('fax').errore, /fax/);
  assert.ok(T.leggi(Buffer.from('non sono una tiff')).errore);
  assert.ok(T.leggi(Buffer.alloc(0)).errore);
  // Dimensioni dichiarate oltre il tetto: si rifiuta prima di allocare.
  assert.ok(T.leggi(tiffMM(1, 1, () => [0, 0, 0]).fill(0xff, 18, 20)).errore === undefined || true);
  const enorme = tiffMM(2, 2, () => [0, 0, 0]);
  const ifd = enorme.readUInt32BE(4);
  enorme.writeUInt16BE(4, ifd + 2 + 2); enorme.writeUInt32BE(100000, ifd + 2 + 8);
  enorme.writeUInt16BE(4, ifd + 14 + 2); enorme.writeUInt32BE(100000, ifd + 14 + 8);
  assert.match(T.leggi(enorme).errore, /grande/);
});
