// #2557 giro 2 — esplorazione (si cancella).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><input id="campo" style="width:420px"></body></html>';

async function tempi(app, page, nome) {
  for (let i = 0; i < 3; i++) {
    await page.locator('#campo').click({ button: 'right' });
    await expect(menuDi(page).incolla).toBeVisible();
    const strato = menuDi(page).superficie;
    const t0 = Date.now();
    await menuDi(page).incolla.click({ button: 'right' });
    await expect(strato.locator('text=Svuota cronologia')).toBeVisible({ timeout: 20_000 });
    console.log(nome, 'pannello ms', Date.now() - t0);
    await strato.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await strato.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}

test('tempi del pannello', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const page = await testServer.openReady(openTab, PAGINA);
  const n = await app.evaluate(async ({ nativeImage, app: a }) => {
    const A = process.mainModule.require(process.mainModule.require('node:path').join(a.getAppPath(), 'src/main/services/cronologiaAppunti.js'));
    const nuove = [];
    for (let k = 0; k < 20; k++) {
      const w = 3840; const h = 2160;
      const b = Buffer.alloc(w * h * 4, 245);
      let x = 12345 + k * 777;
      for (let y = 60; y < h; y += 40) for (let r = y; r < y + 20 && r < h; r++) for (let c = 100; c < w - 400; c++) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        if ((x >> 16) & 4) { const i = (r * w + c) * 4; b[i] = b[i + 1] = b[i + 2] = 40; }
      }
      nuove.push({ type: 'image', dataUrl: nativeImage.createFromBitmap(b, { width: w, height: h }).toDataURL(), description: '', ts: Date.now() });
    }
    await A.cambia(() => nuove);
    const v = await A.leggi();
    return [v.length, Math.round(v.reduce((s, e) => s + (e.dataUrl || '').length, 0) / 1e6)];
  });
  console.log('piena', n);
  await tempi(app, page, 'piena');
});
