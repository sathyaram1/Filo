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

// #1829 — nel thread a parte: gli stessi pixel, ridotti, e il thread principale libero mentre una scansione grande si apre.
test('#1829 in un thread: una TIFF torna ridotta coi suoi colori, fax compreso, e una rotta torna col perché', async () => {
  const I = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'tiffIsolato.js'));
  const [piccola, ridotta, fax, rotta] = await Promise.all([
    I.leggi(tiffMM(3, 2, (x, y) => [x * 100, y * 200, 7]), 512),
    I.leggi(tiffMM(40, 20, (x) => (x < 20 ? [250, 10, 20] : [0, 90, 200])), 10),
    I.leggi(Buffer.from(FAX.G4, 'base64'), 512),
    I.leggi(Buffer.from('non sono una tiff'), 512),
  ]);
  assert.deepEqual([...piccola.data], [0, 0, 7, 100, 0, 7, 200, 0, 7, 0, 200, 7, 100, 200, 7, 200, 200, 7]);
  assert.deepEqual([ridotta.width, ridotta.height, ridotta.channels], [10, 5, 3]);
  assert.deepEqual([...ridotta.data.subarray(0, 3)], [250, 10, 20]);
  assert.deepEqual([...ridotta.data.subarray(27, 30)], [0, 90, 200]);
  assert.deepEqual([fax.width, fax.height, fax.channels], [16, 12, 1]);
  assert.match(rotta.errore, /TIFF/);
});

test('#1829 mentre una scansione grande si apre, il thread principale risponde', async () => {
  const I = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'tiffIsolato.js'));
  const grande = tiffMM(3000, 2000, () => [200, 100, 50]);
  let giri = 0;
  const battito = setInterval(() => { giri += 1; }, 5);
  const r = await I.leggi(grande, 2048);
  clearInterval(battito);
  assert.deepEqual([r.width, r.height], [1500, 1000]);
  assert.ok(giri >= 3, `il thread principale è rimasto fermo: ${giri} battiti`);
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

// #1829 — le scansioni da fax nelle loro tre forme, in un pezzo solo e a strisce: la stessa immagine, due rettangoli neri
// su bianco. Ognuna si apre uguale anche in ImageMagick.
const FAX = {
  G4: 'SUkqABYAAAAmoL85H/j5ff/4wAQAQA0AAAEDAAEAAAAQAAAAAQEDAAEAAAAMAAAAAgEDAAEAAAABAAAAAwEDAAEAAAAEAAAABgEDAAEAAAABAAAACgEDAAEAAAABAAAAEQEEAAEAAAAIAAAAEgEDAAEAAAABAAAAFQEDAAEAAAABAAAAFgEDAAEAAAAMAAAAFwEEAAEAAAAOAAAAHAEDAAEAAAABAAAAKQEDAAIAAAAAAAEAAAAAAA==',
  'G4 a strisce': 'SUkqAAgAAAAJAAABAwABAAAAEAAAAAEBAwABAAAADAAAAAIBAwABAAAAAQAAAAMBAwABAAAABAAAAAYBAwABAAAAAQAAABEBBAADAAAAegAAABUBAwABAAAAAQAAABYBAwABAAAABQAAABcBBAADAAAAhgAAAAAAAACSAAAAmwAAAKQAAAAJAAAACQAAAAcAAAAmoL85H/ABABAmoL8vv+ACACAmrPFGACAC',
  G3: 'SUkqADoAAAAAATUFwAE1BcABNcjAATXIwAE1yMABNQXAATUFwAE1fEABNXxAATV8QAE1fEABNQXAAA4AAAEDAAEAAAAQAAAAAQEDAAEAAAAMAAAAAgEDAAEAAAABAAAAAwEDAAEAAAADAAAABgEDAAEAAAABAAAACgEDAAEAAAABAAAAEQEEAAEAAAAIAAAAEgEDAAEAAAABAAAAFQEDAAEAAAABAAAAFgEDAAEAAAAMAAAAFwEEAAEAAAAxAAAAHAEDAAEAAAABAAAAJAEEAAEAAAAEAAAAKQEDAAIAAAAAAAEAAAAAAA==',
  'G3 a strisce': 'SUkqADwAAAAAATUFwAE1BcABNcjAATXIwAE1yMAAATUFwAE1BcABNXxAATV8QAE1fEAAATV8QAE1BcAADgAAAQMAAQAAABAAAAABAQMAAQAAAAwAAAACAQMAAQAAAAEAAAADAQMAAQAAAAMAAAAGAQMAAQAAAAEAAAAKAQMAAQAAAAEAAAARAQQAAwAAAPYAAAASAQMAAQAAAAEAAAAVAQMAAQAAAAEAAAAWAQMAAQAAAAUAAAAXAQQAAwAAAOoAAAAcAQMAAQAAAAEAAAAkAQQAAQAAAAQAAAApAQMAAgAAAAAAAQAAAAAAFQAAABUAAAAJAAAACAAAAB0AAAAyAAAA',
  'Huffman modificato': 'SUkqAAgAAAAJAAABAwABAAAAEAAAAAEBAwABAAAADAAAAAIBAwABAAAAAQAAAAMBAwABAAAAAgAAAAYBAwABAAAAAQAAABEBBAABAAAAegAAABUBAwABAAAAAQAAABYBAwABAAAADAAAABcBBAABAAAAJAAAAAAAAAA1BcA1BcA1yMA1yMA1yMA1BcA1BcA1fEA1fEA1fEA1fEA1BcA=',
  'Huffman modificato a strisce': 'SUkqAAgAAAAJAAABAwABAAAAEAAAAAEBAwABAAAADAAAAAIBAwABAAAAAQAAAAMBAwABAAAAAgAAAAYBAwABAAAAAQAAABEBBAADAAAAegAAABUBAwABAAAAAQAAABYBAwABAAAABQAAABcBBAADAAAAhgAAAAAAAACSAAAAoQAAALAAAAAPAAAADwAAAAYAAAA1BcA1BcA1yMA1yMA1yMA1BcA1BcA1fEA1fEA1fEA1fEA1BcA=',
};
for (const [forma, base64] of Object.entries(FAX)) {
  test(`#1829 una scansione da fax (${forma}) si legge: i rettangoli neri dove sono, il resto bianco`, () => {
    const r = T.leggi(Buffer.from(base64, 'base64'));
    assert.equal(r.errore, undefined);
    assert.equal(r.width, 16); assert.equal(r.height, 12); assert.equal(r.channels, 1);
    const nero = (x, y) => r.data[y * 16 + x] === 0;
    const atteso = (x, y) => (x >= 2 && x <= 13 && y >= 2 && y <= 4) || (x >= 4 && x <= 9 && y >= 7 && y <= 10);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) assert.equal(nero(x, y), atteso(x, y), `punto ${x},${y}`);
  });
}

test('#1829 il JPEG dentro il TIFF torna come strisce JPEG intere, con le tabelle in comune dentro ognuna', () => {
  const tabelle = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x03, 0x01, 0xff, 0xd9]);
  const striscia = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9]);
  // TIFF II a mano: 8×4, una striscia, compressione 7, tabelle nel tag 347 (byte senza tipo).
  const voci = [[256, 3, 1, 8], [257, 3, 1, 4], [258, 3, 1, 8], [259, 3, 1, 7], [262, 3, 1, 6], [273, 4, 1, 0], [277, 3, 1, 3],
    [278, 3, 1, 4], [279, 4, 1, striscia.length], [347, 7, tabelle.length, 0]];
  const ifd = 8;
  const dopo = ifd + 2 + voci.length * 12 + 4;
  const buf = Buffer.alloc(dopo + tabelle.length + striscia.length);
  buf.write('II', 0, 'latin1'); buf.writeUInt16LE(42, 2); buf.writeUInt32LE(ifd, 4); buf.writeUInt16LE(voci.length, ifd);
  voci.forEach(([id, tipo, n, v], k) => {
    const e = ifd + 2 + k * 12;
    buf.writeUInt16LE(id, e); buf.writeUInt16LE(tipo, e + 2); buf.writeUInt32LE(n, e + 4);
    if (id === 273) buf.writeUInt32LE(dopo + tabelle.length, e + 8);
    else if (id === 347) buf.writeUInt32LE(dopo, e + 8);
    else if (tipo === 3) buf.writeUInt16LE(v, e + 8); else buf.writeUInt32LE(v, e + 8);
  });
  tabelle.copy(buf, dopo); striscia.copy(buf, dopo + tabelle.length);
  const r = T.leggi(buf);
  assert.ok(r.jpeg, JSON.stringify(r));
  assert.equal(r.jpeg.strisce.length, 1);
  assert.deepEqual([...r.jpeg.strisce[0]], [0xff, 0xd8, 0xff, 0xdb, 0x00, 0x03, 0x01, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9]);
});

test('#1266 quello che non si legge torna col perché, mai un\'immagine sbagliata', () => {
  assert.ok(T.leggi(Buffer.from('non sono una tiff')).errore);
  assert.ok(T.leggi(Buffer.alloc(0)).errore);
  // Dimensioni dichiarate oltre il tetto: si rifiuta prima di allocare.
  const enorme = tiffMM(2, 2, () => [0, 0, 0]);
  const ifd = enorme.readUInt32BE(4);
  enorme.writeUInt16BE(4, ifd + 2 + 2); enorme.writeUInt32BE(100000, ifd + 2 + 8);
  enorme.writeUInt16BE(4, ifd + 14 + 2); enorme.writeUInt32BE(100000, ifd + 14 + 8);
  assert.match(T.leggi(enorme).errore, /grande/);
});
