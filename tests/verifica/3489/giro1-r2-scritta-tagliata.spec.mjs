import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

// Su un foglio quasi bianco i pixel rossi sono solo quelli della freccia e della scritta.
const rossi = (p) => p.evaluate(async () => {
  const i = document.getElementById('foto'); await i.decode();
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let k = 0; k < d.length; k += 4) if (d[k] - d[k + 1] > 60 && d[k] - d[k + 2] > 60) n++;
  return n;
});

test('r2: la scritta di una freccia che parte vicino al bordo resta intera nella copia', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await A.modello(app, {});
  const t = await openTab('filo://foto/foto.html');
  const dir = A.cartella();
  const b64 = await t.evaluate(() => { const c = document.createElement('canvas'); c.width = 1000; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#f2f2ee'; x.fillRect(0, 0, 1000, 700); x.fillStyle = '#333'; for (let i = 1; i < 9; i++) x.fillRect(80, i * 75, 300 + i * 50, 4); return c.toDataURL('image/png').split(',')[1]; });
  writeFileSync(join(dir, 'f.png'), Buffer.from(b64, 'base64'));
  const p = await A.apriFoto(app, join(dir, 'f.png'));
  const b = await p.locator('#foto').boundingBox();
  const at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
  const conta = async (da, a) => {
    await A.strumento(p, 'segna').click();
    await A.tira(p, at(...da), at(...a));
    await p.keyboard.type('totale sbagliato'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
    await A.ferma(p); await p.waitForTimeout(500);
    const n = await rossi(p);
    await A.premi(app, 'Z', ['control']); await A.premi(app, 'Z', ['control']); await A.ferma(p); await p.waitForTimeout(500);
    expect(await rossi(p), 'annullata la freccia, il foglio è pulito').toBe(0);
    return n;
  };
  const inMezzo = await conta([0.5, 0.45], [0.7, 0.55]);
  const daSinistra = await conta([0.08, 0.45], [0.28, 0.55]);
  const daDestra = await conta([0.92, 0.45], [0.72, 0.55]);
  console.log({ inMezzo, daSinistra, daDestra });
  expect({ daSinistra: daSinistra > inMezzo * 0.9, daDestra: daDestra > inMezzo * 0.9 }).toEqual({ daSinistra: true, daDestra: true });
});
