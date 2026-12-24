import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const voci = (app) => app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).map((v) => ({ t: v.type, x: v.text, da: v.da, html: v.html })));
const PAGINA = '<!doctype html><html><body style="padding:40px"><p id="p">una frase del sito</p><div id="ricco" contenteditable="true" style="border:1px solid;min-height:60px">vedi <a href="https://x.test/">qui</a> ora</div><input id="campo" style="width:420px"></body></html>';

test('cambio scheda subito dopo Ctrl+C', async ({ app, openTab, testServer }) => {
  const altra = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    BrowserWindow.getFocusedWindow = () => w;
  });
  await page.waitForTimeout(1500);
  await page.locator('#p').selectText();
  await app.evaluate(async ({ webContents, BrowserWindow }, { u, a }) => {
    webContents.getAllWebContents().find((w) => w.getURL() === u).copy();
    await new Promise((r) => setTimeout(r, 300));
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w._filoTabs.activate(w._filoTabs.tabs.find((t) => t.view.webContents.getURL() === a).id);
  }, { u: page.url(), a: altra.url() });
  await altra.waitForTimeout(2500);
  console.log(page.url(), altra.url(), 'CTRLC', JSON.stringify(await voci(app)));
});

test('taglia', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#ricco').click();
  await page.locator('#ricco').selectText();
  await page.locator('#ricco').click({ button: 'right', position: { x: 12, y: 10 } });
  await menuDi(page).icona('cut').click();
  await page.waitForTimeout(800);
  console.log('TAGLIA', await app.evaluate(async ({ clipboard }) => [await clipboard.readText(), await clipboard.has('text/html')]), JSON.stringify(await voci(app)));
});

test('rapido', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.writeText('<b>x</b> 😀 ' + 'parola '.repeat(60000)));
  await page.locator('#campo').click({ button: 'right' });
  const t = Date.now();
  await menuDi(page).incolla.click();
  await expect.poll(() => page.locator('#campo').inputValue().then((v) => v.length), { timeout: 20000 }).toBeGreaterThan(400000);
  console.log('LUNGO ms', Date.now() - t);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  await page.locator('#ricco').evaluate((e) => { e.innerHTML = 'fermo'; });
  await page.locator('#ricco').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await page.waitForTimeout(600);
  console.log('VUOTI', await page.locator('#ricco').innerHTML(), await page.locator('.sn-toast').allTextContents());
});
