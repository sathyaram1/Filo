// #2767, #2763.2 — FILO RICORDA LO ZOOM DI UN SITO.
// Portata una pagina al 120% coi tasti, un'altra pagina dello stesso sito in una scheda nuova nasce al 120%; il 100%
// rimesso si ricorda allo stesso modo, un altro sito resta al 100%, e l'incognito ha una memoria sua.
// Senza il fix: la scheda nuova nasce al 100% (lo zoom del webFrame vale per la sola scheda).

import { test, expect } from './fixtures/electron.mjs';

const PAGINA = (n) => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1 id="p${n}">pagina ${n}</h1><p>testo da leggere ingrandito</p></body></html>`;

// La percentuale della scheda su `url`, letta dal main: è quella che l'utente vede.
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

test('Ctrl + su un sito: una scheda nuova dello stesso sito nasce ingrandita, e il 100% rimesso si ricorda', async ({ app, openTab, testServer }) => {
  const a = await apri(openTab, testServer, 1);
  await a.page.bringToFront();
  await a.page.locator('body').click();
  await a.page.keyboard.press('Control+=');
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(120);

  const b = await apri(openTab, testServer, 2);
  await expect.poll(() => percentualeSu(app, b.url)).toBe(120);
  // Un altro sito non ne sa niente.
  const altro = await apri(openTab, testServer, 3, { pubblico: true });
  await expect.poll(() => percentualeSu(app, altro.url)).toBe(100);
  expect(await percentualeSu(app, b.url)).toBe(120);

  // Riportato al 100% coi tasti, la scheda dopo nasce al 100%; quella già aperta non si muove sotto gli occhi.
  await b.page.bringToFront();
  await b.page.locator('body').click();
  await b.page.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, b.url)).toBe(100);
  const c = await apri(openTab, testServer, 4);
  await expect.poll(() => percentualeSu(app, c.url)).toBe(100);
  expect(await percentualeSu(app, a.url)).toBe(120);
});

test('nella stessa scheda: andato su un altro sito e tornato, lo zoom del sito torna', async ({ app, openTab, testServer }) => {
  const a = await apri(openTab, testServer, 1);
  const esito = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.applicaZoom({ percentuale: 150 }, tm.tabs.find((t) => t.id === tm.activeId));
  });
  expect(esito && esito.percentuale).toBe(150);
  await expect.poll(() => percentualeSu(app, a.url)).toBe(150);

  const altrove = testServer.html(PAGINA(5), { pubblico: true });
  await a.page.goto(altrove);
  await expect.poll(() => percentualeSu(app, altrove)).toBe(100);
  const ritorno = testServer.html(PAGINA(6));
  await a.page.goto(ritorno);
  await expect.poll(() => percentualeSu(app, ritorno)).toBe(150);
});

test('una scheda riaperta o duplicata col suo zoom non muove le altre schede dello stesso sito', async ({ app, openTab, testServer }) => {
  const d = await apri(openTab, testServer, 1, { pubblico: true });
  expect(await percentualeSu(app, d.url)).toBe(100);
  // La strada di «Duplica» e della scheda riaperta: lo zoom arriva con la scheda, non dalla memoria del sito.
  const copia = testServer.html(PAGINA(2), { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return Promise.resolve(tm.openTab(u, { activate: true, restoreZoomLevel: 2, allowDuplicate: true })).then(() => true);
  }, copia);
  await expect.poll(() => percentualeSu(app, copia), { timeout: 10_000 }).toBe(144);
  expect(await percentualeSu(app, d.url)).toBe(100);
});

test('l\'incognito ha una memoria sua: non prende lo zoom delle finestre normali e non lo lascia a loro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const a = await apri(openTab, testServer, 1);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.applicaZoom({ percentuale: 150 }, tm.tabs.find((t) => t.id === tm.activeId));
  });
  await expect.poll(() => percentualeSu(app, a.url)).toBe(150);

  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) =>
    !!BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)), { timeout: 10_000 }).toBe(true);
  const apriInIncognito = (url) => app.evaluate(({ BrowserWindow }, u) =>
    Promise.resolve(BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u, { activate: true })).then(() => true), url);

  const i1 = testServer.html(PAGINA(7));
  await apriInIncognito(i1);
  await expect.poll(() => percentualeSu(app, i1), { timeout: 10_000 }).toBe(100);
  // Ingrandita lì dentro, la scheda incognito dopo la ritrova; quella normale no.
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs;
    return tm.applicaZoom({ percentuale: 200 }, tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u));
  }, i1);
  await expect.poll(() => percentualeSu(app, i1)).toBe(200);
  const i2 = testServer.html(PAGINA(8));
  await apriInIncognito(i2);
  await expect.poll(() => percentualeSu(app, i2), { timeout: 10_000 }).toBe(200);

  const n2 = await apri(openTab, testServer, 9);
  await expect.poll(() => percentualeSu(app, n2.url)).toBe(150);
});
