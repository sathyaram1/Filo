// #1266 — le TIFF che il sistema non apre (Linux) si leggono in pixel per dare loro un nome: le stesse immagini
// salvate senza compressione, LZW a 16 bit, Deflate, PackBits e con tavolozza danno gli stessi colori. Le prove
// sono piccole TIFF fatte con ImageMagick (sfumatura dal rosso al blu, 16×12), scritte qui in base64.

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
  senzaCompressioneMM: 'TU0AKgAAAkj/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AAD/AADnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfnABfQAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC7QAC65AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEW5AEWiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyiAFyLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHOLAHNzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItzAItcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJcAKJFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALlFALkuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAuANAXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcXAOcAAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8ADwEAAAMAAAABABAAAAEBAAMAAAABAAwAAAECAAMAAAADAAADAgEDAAMAAAABAAEAAAEGAAMAAAABAAIAAAEKAAMAAAABAAEAAAERAAQAAAABAAAACAESAAMAAAABAAEAAAEVAAMAAAABAAMAAAEWAAMAAAABAAwAAAEXAAQAAAABAAACQAEcAAMAAAABAAEAAAEpAAMAAAACAAAAAQE+AAUAAAACAAADOAE/AAUAAAAGAAADCAAAAAAACAAIAAgAUeuFAIAAAACo9cMCAAAAAEzMzQEAAAAATMzNAIAAAABMzM0CAAAAAPXCjxAAAAAAoBo3AgAAAAAKhysAIAAA',
};
const leggi = (k) => T.leggi(Buffer.from(TIFF[k], 'base64'));
const scarto = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

test('#1266 la stessa sfumatura, senza compressione (big endian), LZW a 16 bit con predittore e Deflate: stessi colori', () => {
  const rif = leggi('senzaCompressioneMM');
  assert.equal(rif.width, 16);
  assert.equal(rif.height, 12);
  assert.equal(rif.channels, 3);
  assert.deepEqual([...rif.data.subarray(0, 3)], [255, 0, 0]);
  assert.deepEqual([...rif.data.subarray(rif.data.length - 3)], [0, 0, 255]);
  for (const k of ['lzw16', 'deflate']) {
    const r = leggi(k);
    assert.equal(r.channels, 3, k);
    assert.ok(scarto(r.data, rif.data) <= 1, k);
  }
});

test('#1266 grigi in PackBits e colori a tavolozza si leggono', () => {
  const g = leggi('packbitsGrigio');
  assert.equal(g.channels, 1);
  assert.equal(g.data.length, 16 * 12);
  assert.ok(g.data[0] > g.data[g.data.length - 1], 'dal rosso (più chiaro) al blu (più scuro)');
  const p = leggi('tavolozza');
  assert.equal(p.channels, 3);
  assert.ok(p.data[0] > 200 && p.data[2] < 60, 'in alto rosso');
  assert.ok(p.data[p.data.length - 1] > 200 && p.data[p.data.length - 3] < 60, 'in basso blu');
});

test('#1266 quello che non si legge torna col perché, mai un\'immagine sbagliata', () => {
  assert.match(leggi('fax').errore, /fax/);
  assert.ok(T.leggi(Buffer.from('non sono una tiff')).errore);
  assert.ok(T.leggi(Buffer.alloc(0)).errore);
  // Dimensioni dichiarate oltre il tetto: si rifiuta prima di allocare.
  const b = Buffer.from(TIFF.senzaCompressioneMM, 'base64');
  const enorme = Buffer.from(b);
  const ifd = enorme.readUInt32BE(4);
  for (let i = 0; i < enorme.readUInt16BE(ifd); i++) {
    const e = ifd + 2 + i * 12;
    if (enorme.readUInt16BE(e) === 256) { enorme.writeUInt16BE(4, e + 2); enorme.writeUInt32BE(100000, e + 8); }
    if (enorme.readUInt16BE(e) === 257) { enorme.writeUInt16BE(4, e + 2); enorme.writeUInt32BE(100000, e + 8); }
  }
  assert.ok(T.leggi(enorme).errore);
});
