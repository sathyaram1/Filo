import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

// La stessa freccia con la stessa scritta, in mezzo e vicino a un bordo: nella copia i pixel rossi della scritta sono gli stessi.
const rossi = (p) => p.evaluate(async () => {
  const i = document.getElementById('foto'); await i.decode();
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - 0xe5) < 25 && Math.abs(d[k + 1] - 0x35) < 25 && Math.abs(d[k + 2] - 0x2b) < 25) n++;
  return n;
});

test('r2: la scritta di una freccia che parte vicino al bordo resta intera nella copia', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  copyFileSync(join(A.MARCHI, 'foto-gatto.jpg'), join(dir, 'g.jpg'));
  const p = await A.apriFoto(app, join(dir, 'g.jpg'));
  const b = await p.locator('#foto').boundingBox();
  const at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
  const conta = async (da, a) => {
    const prima = await rossi(p);
    await A.strumento(p, 'segna').click();
    await A.tira(p, at(...da), at(...a));
    await p.keyboard.type('totale sbagliato'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
    await A.ferma(p); await p.waitForTimeout(500);
    const n = (await rossi(p)) - prima;
    await p.screenshot({ path: `${A.SHOTS}/r2-${da[0]}.png` });
    await A.premi(app, 'Z', ['control']); await A.premi(app, 'Z', ['control']); await A.ferma(p); await p.waitForTimeout(300);
    return n;
  };
  const inMezzo = await conta([0.6, 0.4], [0.8, 0.5]);
  const aSinistra = await conta([0.08, 0.4], [0.28, 0.5]);
  const aDestra = await conta([0.92, 0.4], [0.72, 0.5]);
  expect({ aSinistra: aSinistra > inMezzo * 0.9, aDestra: aDestra > inMezzo * 0.9 }).toEqual({ aSinistra: true, aDestra: true });
});
