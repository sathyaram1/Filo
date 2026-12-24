// #2557 giro 2 — esplorazione (si cancella).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><p><a id="posta" href="mailto:mario@esempio.test">scrivimi</a></p><video id="v" src="/clip.mp4" controls width="200" height="100"></video><p id="p">una frase <a href="/relativo">rel</a> e <b>poi</b></p><input id="campo" style="width:420px"><input id="email" type="email"><input id="num" type="number"><textarea id="ta">già scritto <b>x</b></textarea><div id="ricco" contenteditable="true" style="min-height:60px;border:1px solid"></div><div id="nudo" contenteditable="plaintext-only" style="min-height:40px;border:1px solid"></div></body></html>';
const leggi = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

async function tempi(app, page, nome) {
  for (let i = 0; i < 3; i++) {
    await page.locator('#campo').click({ button: 'right' });
    await expect(menuDi(page).incolla).toBeVisible();
    const strato = menuDi(page).superficie;
    const t0 = Date.now();
    await menuDi(page).incolla.click({ button: 'right' });
    await expect(strato.locator('text=Svuota cronologia')).toBeVisible({ timeout: 20_000 });
    const t1 = Date.now() - t0;
    const lag = await strato.evaluate(() => new Promise((ok) => { const a = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => ok(Math.round(performance.now() - a)))); }));
    console.log(nome, 'pannello ms', t1, 'due fotogrammi', lag);
    await strato.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await strato.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}

test('tempi del pannello', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(() => globalThis.__filoAppunti.aggiungi({ type: 'text', text: 'a' }, { da: 'filo' }));
  await tempi(app, page, 'una voce');
  const n = await app.evaluate(async ({ nativeImage }) => {
    // Schermate 4K come quelle vere: larghe zone piatte e righe di «testo».
    for (let k = 0; k < 20; k++) {
      const w = 3840; const h = 2160;
      const b = Buffer.alloc(w * h * 4, 245);
      let x = 12345 + k * 777;
      for (let y = 60; y < h; y += 40) for (let r = y; r < y + 20 && r < h; r++) for (let c = 100; c < w - 400; c++) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        if ((x >> 16) & 4) { const i = (r * w + c) * 4; b[i] = b[i + 1] = b[i + 2] = 40; }
      }
      await globalThis.__filoAppunti.aggiungi({ type: 'image', dataUrl: nativeImage.createFromBitmap(b, { width: w, height: h }).toDataURL(), description: '' }, { da: 'programma' });
    }
    const v = await globalThis.__filoAppunti.leggi();
    return [v.length, Math.round(v.reduce((s, e) => s + (e.dataUrl || '').length, 0) / 1e6)];
  });
  console.log('piena', n);
  await tempi(app, page, 'piena');
});

test('posta e video', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#posta').click({ button: 'right' });
  await page.waitForTimeout(500);
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-g2-posta.png' });
  await menuDi(page).scegli('Condividi');
  await page.waitForTimeout(500);
  console.log('POSTA', await leggi(app), await htmlNegliAppunti(app));
  for (const id of ['#email', '#num', '#nudo', '#ta']) {
    await page.locator(id).click({ button: 'right' });
    await menuDi(page).incolla.click();
    await page.waitForTimeout(300);
    console.log(id, await page.locator(id).evaluate((e) => e.value ?? e.innerHTML));
  }
  await page.locator('#v').click({ button: 'right' });
  await page.waitForTimeout(500);
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-g2-video.png' });
});
