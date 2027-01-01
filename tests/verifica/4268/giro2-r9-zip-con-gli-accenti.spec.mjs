// #4268 giro 2, r9: uno zip fatto su un Windows italiano, con una lettera accentata in un nome, si riconosce come estratto.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { SALUTE_DIR } from './computer.mjs';

// Un archivio con una voce sola e i byte del nome dati: senza il segno UTF-8, come li scrive Esplora file.
function zipDi(nome, testo) {
  const b = Buffer.from(testo);
  const l = Buffer.alloc(30);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt32LE(zlib.crc32(b), 14); l.writeUInt32LE(b.length, 18); l.writeUInt32LE(b.length, 22); l.writeUInt16LE(nome.length, 26);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(zlib.crc32(b), 16); c.writeUInt32LE(b.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(nome.length, 28);
  const f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(1, 8); f.writeUInt16LE(1, 10); f.writeUInt32LE(46 + nome.length, 12); f.writeUInt32LE(30 + nome.length + b.length, 16);
  return Buffer.concat([l, nome, b, c, nome, f]);
}

test('r9 «città.dwg» scritto con la tabella di caratteri di Windows: lo zip si propone', async ({ app }) => {
  const dir = cartellaTemporanea('filo-salute-accenti-');
  writeFileSync(join(dir, 'rilievo.zip'), zipDi(Buffer.from([0x63, 0x69, 0x74, 0x74, 0x85, 0x2e, 0x64, 0x77, 0x67]), 'linee'));
  mkdirSync(join(dir, 'rilievo'));
  writeFileSync(join(dir, 'rilievo', 'città.dwg'), 'linee');
  const visti = await app.evaluate(async (_e, { dir, SALUTE_DIR }) => (await process.mainModule.require(`${SALUTE_DIR}/file.js`).zip(dir)).map((v) => v.nome), { dir, SALUTE_DIR });
  expect(visti).toEqual(['rilievo.zip']);
});
