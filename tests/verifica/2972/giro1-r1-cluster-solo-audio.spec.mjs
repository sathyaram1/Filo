// Verifica #2972 giro 1, rilievo 1: lo schermo col microfono che comincia con un pezzo di solo audio (il primo
// fotogramma arriva dopo l'audio, come sotto carico) ha il video sul disco: alla riapertura deve finire nei Download,
// non sparire con la cartella di lavoro.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync } from 'node:fs';

const id = (n) => { const b = []; let x = n; while (x > 0) { b.unshift(x & 0xff); x = Math.floor(x / 256); } return Buffer.from(b); };
const misura = (n) => { const b = Buffer.alloc(8); b[0] = 0x01; b.writeUIntBE(n, 2, 6); return b; };
const IGNOTA = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
const el = (n, ...parti) => { const d = Buffer.concat(parti.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))); return Buffer.concat([id(n), misura(d.length), d]); };
const ignoto = (n, ...parti) => Buffer.concat([id(n), IGNOTA, ...parti]);
const u = (n, byte = 1) => { const b = Buffer.alloc(byte); b.writeUIntBE(n, 0, byte); return b; };
const blocco = (traccia, tempo) => { const b = Buffer.alloc(4); b[0] = 0x80 | traccia; b.writeInt16BE(tempo, 1); b[3] = 0x80; return el(0xa3, b, Buffer.from('xx')); };

// Come lo scrive Chromium: segmento e cluster di misura ignota; il primo cluster ha solo l'audio del microfono.
function schermoColMicrofono() {
  const testa = el(0x1a45dfa3, el(0x4282, 'webm'));
  const info = el(0x1549a966, el(0x2ad7b1, u(1_000_000, 3)));
  const tracce = el(0x1654ae6b,
    el(0xae, el(0xd7, u(1)), el(0x83, u(1)), el(0x86, 'V_VP8')),
    el(0xae, el(0xd7, u(2)), el(0x83, u(2)), el(0x86, 'A_OPUS')));
  const c1 = ignoto(0x1f43b675, el(0xe7, u(0)), blocco(2, 0), blocco(2, 20));
  const c2 = ignoto(0x1f43b675, el(0xe7, u(100)), blocco(1, 0), blocco(2, 0), blocco(1, 33));
  return Buffer.concat([testa, ignoto(0x18538067, info, tracce, c1, c2)]);
}

test('r1 lo schermo che comincia con un pezzo di solo audio si ritrova nei Download alla riapertura', async ({ app }) => {
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const n = await app.evaluate(async ({ app: a }, b64) => {
    const rq = process.mainModule.require;
    const fs = rq('node:fs');
    const p = rq('node:path');
    const lavoro = p.join(a.getPath('userData'), 'registrazioni', 'prova-2972');
    fs.mkdirSync(lavoro, { recursive: true });
    fs.writeFileSync(p.join(lavoro, 'schermo.webm'), Buffer.from(b64, 'base64'));
    return rq(p.join(a.getAppPath(), 'src', 'main', 'registrazione.js')).recupera();
  }, schermoColMicrofono().toString('base64'));
  const salvati = (() => { try { return readdirSync(dir).filter((f) => f.endsWith('.webm')); } catch (_) { return []; } })();
  expect(salvati.map((f) => f.split(' ')[1]), 'il video dello schermo è sparito con la cartella di lavoro').toEqual(['schermo']);
  expect(n).toBe(1);
});
