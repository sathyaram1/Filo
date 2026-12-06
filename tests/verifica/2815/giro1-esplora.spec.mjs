// Verifica #2815.3, giro 1: la scheda riaperta prende lo zoom del sito, e non salta al primo collegamento seguito.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = (n, link = '') => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1 id="p${n}">pagina ${n}</h1>${link ? `<a id="vai" href="${link}">avanti</a>` : ''}<p>testo</p></body></html>`;

const percentualeSu = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === u) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);

const cliccaLink = (app, url) => app.evaluate(({ webContents }, u) => {
  const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL() === u; } catch (_) { return false; } });
  return wc.executeJavaScript('document.getElementById("vai").click(); true');
}, url);

test('Ctrl+Shift+T dalla barra delle schede: la scheda riaperta prende il 100% del sito e lo tiene seguendo un link', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const dopo = testServer.html(PAGINA(9));
  const a = await testServer.openReady(openTab, PAGINA(1, dopo));
  await expect(a.locator('#p1')).toBeVisible();
  const urlA = await a.evaluate(() => location.href);
  await a.bringToFront();
  await a.locator('body').click();
  await a.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, urlA)).toBe(110);
  const b = await testServer.openReady(openTab, PAGINA(2));
  const urlB = await b.evaluate(() => location.href);
  await expect.poll(() => percentualeSu(app, urlB)).toBe(110);
  const idA = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id;
  }, urlA);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), idA);
  await expect.poll(() => percentualeSu(app, urlA)).toBe(null);
  await b.bringToFront();
  await b.locator('body').click();
  await b.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, urlB)).toBe(100);

  await shell.bringToFront();
  await shell.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await shell.keyboard.press('Control+Shift+T');
  await expect.poll(() => percentualeSu(app, urlA), { timeout: 10_000 }).toBe(100);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await percentualeSu(app, urlA)).toBe(100);
  await cliccaLink(app, urlA);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).toBe(100);
});

test('una scheda riaperta col suo zoom su un sito che la memoria non conosce non salta al primo link, e le sorelle nuove la seguono', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const dopo = testServer.html(PAGINA(9, ''), { pubblico: true });
  const riaperta = testServer.html(PAGINA(1, dopo), { pubblico: true });
  // Come dopo aver riaperto Filo: la memoria è vuota e la scheda torna dalla pila col 144% salvato.
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.riapri({ url: u, zoom: 2 }).then(() => true);
  }, riaperta);
  await expect.poll(() => percentualeSu(app, riaperta), { timeout: 10_000 }).toBe(144);
  await new Promise((r) => setTimeout(r, 800));
  const sorella = testServer.html(PAGINA(3), { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return Promise.resolve(tm.openTab(u, { activate: false })).then(() => true);
  }, sorella);
  await expect.poll(() => percentualeSu(app, sorella), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const zSorella = await percentualeSu(app, sorella);

  await cliccaLink(app, riaperta);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const zDopo = await percentualeSu(app, dopo);
  expect({ sorella: zSorella, dopoIlLink: zDopo }).toEqual({ sorella: 144, dopoIlLink: 144 });
});
