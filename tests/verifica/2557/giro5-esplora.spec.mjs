import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const dice = (k, v) => console.log(`>> ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const PAGINA = `<!doctype html><html><body style="padding:24px"><p id="p">una frase da copiare qui</p><input id="semplice" type="text" style="width:420px">
<textarea id="area" style="width:420px;height:80px"></textarea></body></html>`;

test('menu e copia con la cronologia piena di schermate', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.waitForTimeout(1500);
  // Il ciclo del main: il salto più lungo fra due tic.
  await app.evaluate(() => { let u = performance.now(); globalThis.__salto = 0; setInterval(() => { const o = performance.now(); globalThis.__salto = Math.max(globalThis.__salto, o - u); u = o; }, 5); });
  const salto = async (nome, fa, ms = 1500) => { await app.evaluate(() => { globalThis.__salto = 0; }); await fa(); await page.waitForTimeout(ms); dice(`salto main ${nome}`, await app.evaluate(() => Math.round(globalThis.__salto))); };
  const menu = async (nome) => {
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      await page.locator('#semplice').click({ button: 'right' });
      await expect(menuDi(page).incolla).toBeVisible();
      dice(`menu ${nome} ms`, Date.now() - t0);
      await page.keyboard.press('Escape');
      await menuDi(page).tastiera?.press?.('Escape').catch(() => {});
      await page.locator('#p').click();
      await page.waitForTimeout(700);
    }
  };
  await menu('vuota');
  await salto('copia vuota', () => app.evaluate(({ clipboard }) => clipboard.writeText(`a ${Math.random()}`)));
  const mb = await app.evaluate(async () => {
    const A = globalThis.__filoAppunti || globalThis.process.mainModule.require('./src/main/services/cronologiaAppunti.js');
    globalThis.__filoAppunti = A;
    const crypto = globalThis.process.getBuiltinModule('node:crypto');
    const { nativeImage } = globalThis.process.mainModule.require('electron');
    const voci = [];
    for (let i = 0; i < 28; i++) {
      const lato = 660;
      const img = nativeImage.createFromBitmap(crypto.randomBytes(lato * lato * 4), { width: lato, height: lato });
      voci.push({ type: 'image', dataUrl: img.toDataURL(), description: `schermata ${i}`, da: 'programma', ts: Date.now() - i });
    }
    const r = await A.importa(voci);
    return [r.length, r.reduce((n, v) => n + v.dataUrl.length, 0) / 1e6];
  });
  dice('voci e MB', mb);
  await page.waitForTimeout(3000);
  await menu('piena');
  await salto('copia piena', () => app.evaluate(({ clipboard }) => clipboard.writeText(`b ${Math.random()}`)));
  await salto('copia piena 2', () => app.evaluate(({ clipboard }) => clipboard.writeText(`c ${Math.random()}`)));
});

test('2 MB: Ctrl+V del browser e Incolla', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.writeText('parola '.repeat(300000)));
  await page.waitForTimeout(1500);
  const lungo = () => page.locator('#area').evaluate((e) => e.value.length);
  let t0 = Date.now();
  await page.locator('#area').click();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).paste(), page.url());
  await expect.poll(lungo, { timeout: 60000 }).toBeGreaterThan(2_000_000);
  dice('ctrlV 2MB', Date.now() - t0);
  await page.locator('#area').evaluate((e) => { e.value = ''; });
  t0 = Date.now();
  await page.locator('#area').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect.poll(lungo, { timeout: 60000 }).toBeGreaterThan(2_000_000);
  dice('incolla 2MB', Date.now() - t0);
});
