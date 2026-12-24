// #2557 giro 2 — la cronologia aperta dal menu di «Incolla» con venti schermate 4K dentro.
// Oggi la prima apertura prende 3-4 secondi, le successive 0,3: il margine del tetto è largo da tutti e due i lati.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><input id="campo" style="width:420px"></body></html>';

test('r4 la prima apertura della cronologia non fa aspettare', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, PAGINA);
  const quante = await app.evaluate(async ({ nativeImage, app: a }) => {
    const { join } = process.mainModule.require('node:path');
    const A = process.mainModule.require(join(a.getAppPath(), 'src/main/services/cronologiaAppunti.js'));
    const [w, h] = [3840, 2160];
    const nuove = [];
    for (let k = 0; k < 20; k++) {
      const b = Buffer.alloc(w * h * 4, 245);
      let x = 12345 + k * 777;
      // Righe di puntini fitti, come il testo di uno schermo: il PNG pesa quanto una schermata vera.
      for (let y = 60; y < h; y += 40) for (let r = y; r < y + 20 && r < h; r++) for (let c = 100; c < w - 400; c++) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        if ((x >> 16) & 4) b.fill(40, (r * w + c) * 4, (r * w + c) * 4 + 3);
      }
      nuove.push({ type: 'image', dataUrl: nativeImage.createFromBitmap(b, { width: w, height: h }).toDataURL(), description: '', ts: Date.now() });
    }
    await A.cambia(() => nuove);
    return (await A.leggi()).length;
  });
  expect(quante).toBe(20);
  await page.locator('#campo').click({ button: 'right' });
  await expect(menuDi(page).incolla).toBeVisible();
  const da = Date.now();
  await menuDi(page).incolla.click({ button: 'right' });
  await expect(menuDi(page).superficie.locator('text=Svuota cronologia')).toBeVisible({ timeout: 20_000 });
  expect(Date.now() - da).toBeLessThan(1_500);
});
