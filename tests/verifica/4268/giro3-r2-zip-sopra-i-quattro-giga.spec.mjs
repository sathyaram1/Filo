// #4268 giro 3, r2: uno zip sopra i 4 GB porta i pesi in un campo a parte (zip64); già estratto, si riconosce come gli altri.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { SALUTE_DIR } from './computer.mjs';

// Un archivio con una voce sola, piccolo ma scritto come quelli grandi.
function zip64Di(nome, testo) {
  const n = Buffer.from(nome);
  const b = Buffer.from(testo);
  const l = Buffer.alloc(30);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(45, 4); l.writeUInt32LE(zlib.crc32(b), 14); l.writeUInt32LE(b.length, 18); l.writeUInt32LE(b.length, 22); l.writeUInt16LE(n.length, 26);
  const x = Buffer.alloc(20);
  x.writeUInt16LE(1, 0); x.writeUInt16LE(16, 2); x.writeBigUInt64LE(BigInt(b.length), 4); x.writeBigUInt64LE(BigInt(b.length), 12);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(45, 4); c.writeUInt16LE(45, 6); c.writeUInt32LE(zlib.crc32(b), 16); c.writeUInt32LE(0xffffffff, 20); c.writeUInt32LE(0xffffffff, 24); c.writeUInt16LE(n.length, 28); c.writeUInt16LE(x.length, 30);
  const f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(1, 8); f.writeUInt16LE(1, 10); f.writeUInt32LE(46 + n.length + x.length, 12); f.writeUInt32LE(30 + n.length + b.length, 16);
  return Buffer.concat([l, n, b, c, n, x, f]);
}

test('r2 uno zip scritto come quelli sopra i 4 GB, già estratto, si propone', async ({ app }) => {
  const dir = cartellaTemporanea('filo-salute-zip64-');
  writeFileSync(join(dir, 'video.zip'), zip64Di('video.mp4', 'fotogrammi'));
  mkdirSync(join(dir, 'video'));
  writeFileSync(join(dir, 'video', 'video.mp4'), 'fotogrammi');
  const visti = await app.evaluate(async (_e, { dir, SALUTE_DIR }) => (await process.mainModule.require(`${SALUTE_DIR}/file.js`).zip(dir)).map((v) => v.nome), { dir, SALUTE_DIR });
  expect(visti).toEqual(['video.zip']);
});
