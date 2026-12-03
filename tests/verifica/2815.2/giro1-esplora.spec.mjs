// Verifica #2815.2 giro 1: esplorazione dello zoom che segue il sito.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = (n, extra = '') => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1 id="p${n}">pagina ${n}</h1>${extra}<p>testo</p></body></html>`;

const percentualeSu = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === u) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);

async function apri(openTab, testServer, n, opts) {
  const page = await testServer.openReady(openTab, PAGINA(n), opts);
  await expect(page.locator(`#p${n}`)).toBeVisible();
  return { page, url: await page.evaluate(() => location.href) };
}

const tm = (app, codice, arg) => app.evaluate(({ BrowserWindow }, [c, a]) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  // eslint-disable-next-line no-new-func
  return new Function('tm', 'a', c)(t, a);
}, [codice, arg]);

test('zoom dalla chat su una scheda: quella in secondo piano sullo stesso sito segue', async ({ app, openTab, testServer }) => {
  const a = await apri(openTab, testServer, 1);
  const b = await apri(openTab, testServer, 2);
  await a.page.bringToFront();
  await tm(app, 'return tm.applicaZoom({ percentuale: 175 }, tm.tabs.find((t) => t.view && t.view.webContents.getURL() === a)).then(() => true);', a.url);
  await expect.poll(() => percentualeSu(app, a.url)).toBe(175);
  await expect.poll(() => percentualeSu(app, b.url), { timeout: 3_000 }).toBe(175);
});

test('annulla e poi rifai dalla home con le schede chiuse', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const a = await apri(openTab, testServer, 1);
  await a.page.bringToFront();
  await a.page.locator('body').click();
  await a.page.keyboard.press('Control+=');
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(120);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').length, { timeout: 10_000 }).toBe(1);
  const idA = await tm(app, 'return tm.tabs.find((t) => t.view && t.view.webContents.getURL() === a).id;', a.url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), idA);

  const casa = await openTab('filo://newtab/');
  const riga = casa.locator('.dash-cambio', { hasText: 'zoom di' }).first();
  await riga.hover();
  await riga.locator('.dash-cambio-annulla', { hasText: 'annulla' }).click();
  await expect(riga).toHaveClass(/dash-cambi-annullato/);
  await casa.screenshot({ path: 'tests/.shots/verifica-2815.2-annullato.png' });
  await riga.hover();
  await riga.locator('.dash-cambio-annulla', { hasText: 'rifai' }).click();
  await expect(riga).not.toHaveClass(/dash-cambi-annullato/);
  await casa.screenshot({ path: 'tests/.shots/verifica-2815.2-rifatto.png' });
  const b = await apri(openTab, testServer, 2);
  await expect.poll(() => percentualeSu(app, b.url), { timeout: 5_000 }).toBe(120);
});

test('una scheda chiusa e riaperta dopo che il sito ha cambiato zoom: prende lo zoom del sito e non salta al collegamento', async ({ app, openTab, testServer, shell }) => {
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

  await b.page.bringToFront();
  await b.page.locator('body').click();
  await b.page.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, b.url)).toBe(100);

  await tm(app, 'return tm.riapriChiusa().then(() => true);');
  await expect.poll(() => percentualeSu(app, a.url), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 1500));
  const riaperta = await percentualeSu(app, a.url);
  const altra = await percentualeSu(app, b.url);
  // Collegamento seguito nella scheda riaperta.
  const dopo = testServer.html(PAGINA(4));
  await tm(app, 'const t = tm.tabs.find((x) => x.view && x.view.webContents.getURL() === a[0]); return tm.navigate(t.id, a[1]);', [a.url, dopo]);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const dopoLink = await percentualeSu(app, dopo);
  console.log('riaperta', riaperta, 'altra', altra, 'dopo il collegamento', dopoLink);
  expect(riaperta, 'la scheda riaperta ha la dimensione delle altre schede del sito').toBe(altra);
  expect(dopoLink, 'il collegamento non cambia la dimensione').toBe(riaperta);
});
