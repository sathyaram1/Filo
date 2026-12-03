// Verifica #2815.2 giro 1, rilievo 1: una scheda riaperta torna col suo zoom vecchio invece di quello del sito,
// resta diversa dalle altre schede del sito e ci salta al primo collegamento.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = (n) => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1 id="p${n}">pagina ${n}</h1><p>testo</p></body></html>`;

const percentualeSu = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === u) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);

async function apri(openTab, testServer, n) {
  const page = await testServer.openReady(openTab, PAGINA(n));
  await expect(page.locator(`#p${n}`)).toBeVisible();
  return { page, url: await page.evaluate(() => location.href) };
}

const tm = (app, codice, arg) => app.evaluate(({ BrowserWindow }, [c, a]) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  // eslint-disable-next-line no-new-func
  return new Function('tm', 'a', c)(t, a);
}, [codice, arg]);

test('r1 una scheda chiusa e riaperta dopo che il sito ha cambiato zoom prende quello del sito e non salta al collegamento', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const a = await apri(openTab, testServer, 1);
  await a.page.bringToFront();
  await a.page.locator('body').click();
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(110);
  const b = await apri(openTab, testServer, 2);
  await expect.poll(() => percentualeSu(app, b.url)).toBe(110);
  const idA = await tm(app, 'return tm.tabs.find((t) => t.view && t.view.webContents.getURL() === a).id;', a.url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), idA);
  await expect.poll(() => percentualeSu(app, a.url)).toBe(null);

  // Il sito torna al 100% dall'altra scheda, poi la prima si riapre (la strada di Ctrl+Shift+T).
  await b.page.bringToFront();
  await b.page.locator('body').click();
  await b.page.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, b.url)).toBe(100);
  await tm(app, 'return tm.riapriChiusa().then(() => true);');
  await expect.poll(() => percentualeSu(app, a.url), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 1500));
  const riaperta = await percentualeSu(app, a.url);

  const dopo = testServer.html(PAGINA(4));
  await tm(app, 'const t = tm.tabs.find((x) => x.view && x.view.webContents.getURL() === a[0]); return tm.navigate(t.id, a[1]);', [a.url, dopo]);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const dopoLink = await percentualeSu(app, dopo);

  expect({ riaperta, dopoLink }, 'la scheda riaperta è alla dimensione del sito e il collegamento non la cambia')
    .toEqual({ riaperta: 100, dopoLink: 100 });
  expect(dopoLink, 'il collegamento non cambia la dimensione della scheda riaperta').toBe(riaperta);
});
