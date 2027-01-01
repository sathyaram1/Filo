import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { apri } from './aiuti.mjs';

test('r9 — la parola trovata con Ctrl+F si legge bene', async ({ app }) => {
  await home(app);
  const p = await apri(app, [{ testi: [[72, 700, 14, 'La buona fede del terzo']] }]);
  await p.keyboard.press('Control+f');
  await p.keyboard.type('fede');
  await expect(p.locator('.pdf-risultato').first()).toBeVisible();
  await p.waitForTimeout(600);
  const clip = await p.evaluate(() => {
    const n = [...document.querySelectorAll('.textLayer span')].find((x) => x.textContent.includes('fede')).firstChild;
    const g = document.createRange();
    const i = n.data.indexOf('fede');
    g.setStart(n, i); g.setEnd(n, i + 4);
    const b = g.getBoundingClientRect();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  const foto = (await p.screenshot({ clip })).toString('base64');
  // Il colore più frequente è lo sfondo, il più scuro sono le lettere.
  const contrasto = await p.evaluate(async (b64) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b64}`;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const conta = new Map();
    let buio = 1;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
      buio = Math.min(buio, l);
      conta.set(l, (conta.get(l) || 0) + 1);
    }
    return ([...conta].sort((a, b) => b[1] - a[1])[0][0] + 0.05) / (buio + 0.05);
  }, foto);
  expect(contrasto, 'contrasto fra le lettere e il colore che le segna').toBeGreaterThan(4.5);
});
