import { crc32, deflateSync } from 'node:zlib';
import { test, expect } from '../../fixtures/electron.mjs';
import { META } from './aiuti.mjs';

const pezzo = (tipo, dati) => {
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dati]);
  const out = Buffer.alloc(corpo.length + 8);
  out.writeUInt32BE(dati.length, 0); corpo.copy(out, 4); out.writeUInt32BE(crc32(corpo) >>> 0, corpo.length + 4);
  return out;
};
const png = (chiave, testo) => {
  const testa = Buffer.alloc(13); testa.writeUInt32BE(1, 0); testa.writeUInt32BE(1, 4); testa[8] = 8; testa[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pezzo('IHDR', testa), pezzo('tEXt', Buffer.from(`${chiave}\0${testo}`, 'latin1')), pezzo('IDAT', deflateSync(Buffer.alloc(4))), pezzo('IEND', Buffer.alloc(0))]);
};

test('r9: le immagini dei programmi che Filo riconosce come fatti con l’AI restano dichiarate anche fra le foto', () => {
  expect(META.leggi(png('parameters', 'a cat, Steps: 20')).ai, 'Stable Diffusion').toBeTruthy();
  const perse = [['invokeai_metadata', '{"model":"x"}'], ['Software', 'NovelAI']].filter(([k, t]) => !META.leggi(png(k, t)).ai).map(([k]) => k);
  expect(perse).toEqual([]);
});
