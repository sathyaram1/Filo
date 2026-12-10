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

  // Riportato al 100% coi tasti, la scheda dopo nasce al 100%, e quella già aperta sul sito lo segue (#2815.2).
  await b.page.bringToFront();
  await b.page.locator('body').click();
  await b.page.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, b.url)).toBe(100);
  const c = await apri(openTab, testServer, 4);
  await expect.poll(() => percentualeSu(app, c.url)).toBe(100);
  await expect.poll(() => percentualeSu(app, a.url)).toBe(100);
  expect(await percentualeSu(app, altro.url)).toBe(100);
});

// #2815.2 — Senza il fix la seconda scheda restava al 100% e saltava al 110% al primo collegamento seguito.
test('due schede sullo stesso sito: lo zoom dato a una passa subito all\'altra, e un collegamento non la fa saltare', async ({ app, openTab, testServer }) => {
  const a = await apri(openTab, testServer, 1);
  const b = await apri(openTab, testServer, 2);
  const altro = await apri(openTab, testServer, 3, { pubblico: true });
  await a.page.bringToFront();
  await a.page.locator('body').click();
  const t0 = Date.now();
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(110);
  await expect.poll(() => percentualeSu(app, b.url), { timeout: 3_000 }).toBe(110);
  // L'attesa si misura: la scheda accanto segue in un attimo, non al prossimo caricamento.
  expect(Date.now() - t0).toBeLessThan(3_000);
  expect(await percentualeSu(app, altro.url)).toBe(100);

  const dopo = testServer.html(PAGINA(4));
  await b.page.goto(dopo);
  await expect(b.page.locator('#p4')).toBeVisible();
  await b.page.waitForTimeout(500);
  expect(await percentualeSu(app, dopo)).toBe(110);
});

// #2815.2 — Senza il fix l'annullo diceva «non riuscito» e la scheda nuova sul sito si riapriva al 120%.
test('annullato dalla home con le schede del sito chiuse, il sito si riapre alla dimensione di prima', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const a = await apri(openTab, testServer, 1);
  await a.page.bringToFront();
  await a.page.locator('body').click();
  await a.page.keyboard.press('Control+=');
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(120);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').length, { timeout: 10_000 }).toBe(1);
  const idA = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id;
  }, a.url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), idA);

  const casa = await openTab('filo://newtab/');
  const riga = casa.locator('.dash-cambio', { hasText: 'zoom di' }).first();
  await riga.hover();
  await riga.locator('.dash-cambio-annulla', { hasText: 'annulla' }).click();
  await expect(riga).toHaveClass(/dash-cambi-annullato/);
  const b = await apri(openTab, testServer, 2);
  await b.page.waitForTimeout(500);
  expect(await percentualeSu(app, b.url)).toBe(100);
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

// #2815.3 — Senza il fix la scheda riaperta tornava al 110% con il sito al 100%, e al primo collegamento saltava al 100%.
test('una scheda chiusa e riaperta dopo che il sito ha cambiato zoom prende quello del sito', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const tm = (codice, arg) => app.evaluate(({ BrowserWindow }, [c, a]) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    // eslint-disable-next-line no-new-func
    return new Function('tm', 'a', c)(t, a);
  }, [codice, arg]);
  const a = await apri(openTab, testServer, 1);
  await a.page.bringToFront();
  await a.page.locator('body').click();
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(110);
  const b = await apri(openTab, testServer, 2);
  await expect.poll(() => percentualeSu(app, b.url)).toBe(110);
  const idA = await tm('return tm.tabs.find((t) => t.view && t.view.webContents.getURL() === a).id;', a.url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), idA);
  await expect.poll(() => percentualeSu(app, a.url)).toBe(null);

  await b.page.bringToFront();
  await b.page.locator('body').click();
  await b.page.keyboard.press('Control+0');
  await expect.poll(() => percentualeSu(app, b.url)).toBe(100);
  // La strada di Ctrl/Cmd+Shift+T, della barra dei menu e della ricerca del filo.
  await tm('return tm.riapriChiusa().then(() => true);');
  await expect.poll(() => percentualeSu(app, a.url), { timeout: 10_000 }).toBe(100);
  // Lo zoom salvato con la scheda arrivava a caricamento finito: si guarda anche dopo.
  await new Promise((r) => setTimeout(r, 1500));
  expect(await percentualeSu(app, a.url)).toBe(100);

  const dopo = testServer.html(PAGINA(4));
  await tm('const t = tm.tabs.find((x) => x.view && x.view.webContents.getURL() === a[0]); return tm.navigate(t.id, a[1]);', [a.url, dopo]);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).toBe(100);
  await new Promise((r) => setTimeout(r, 800));
  expect(await percentualeSu(app, dopo)).toBe(100);
});

// #2815.3 — Lo zoom dato a un sito passa anche alle sue schede aperte in un'altra finestra normale, che ha la stessa memoria.
test('due finestre normali sullo stesso sito: lo zoom dato in una passa subito alla scheda dell\'altra', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  // La seconda finestra nasce prima della scheda del sito: nascendo dopo ne ripristinerebbe una copia.
  const b = testServer.html(PAGINA(2));
  const altro = testServer.html(PAGINA(3), { pubblico: true });
  await app.evaluate(async ({ BrowserWindow }, urls) => {
    const rq = process.mainModule.require;
    const prima = new Set(BrowserWindow.getAllWindows().map((w) => w.id));
    const win = rq(rq('node:path').join(process.cwd(), 'src/main/window.js')).createMainWindow();
    const fine = Date.now() + 15_000;
    while (!(!prima.has(win.id) && win._filoTabs && win._filoTabs.tabs.length > 0)) {
      if (Date.now() > fine) throw new Error('la seconda finestra non ha schede');
      await new Promise((r) => setTimeout(r, 150));
    }
    for (const u of urls) win._filoTabs.openTab(u, { activate: true });
  }, [b, altro]);
  await expect.poll(() => percentualeSu(app, b), { timeout: 10_000 }).toBe(100);
  await expect.poll(() => percentualeSu(app, altro), { timeout: 10_000 }).toBe(100);
  const a = await apri(openTab, testServer, 1);
  expect(await app.evaluate(({ BrowserWindow }, [ua, ub]) => {
    const dove = (u) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs && !w._filoIncognito
      && w._filoTabs.tabs.some((t) => t.view && t.view.webContents.getURL() === u)).map((w) => w.id);
    const [fa, fb] = [dove(ua), dove(ub)];
    return fa.length === 1 && fb.length === 1 && fa[0] !== fb[0] ? true : JSON.stringify(BrowserWindow.getAllWindows()
      .map((w) => [w.id, !!w._filoIncognito, w._filoTabs ? w._filoTabs.tabs.map((t) => (t.view ? t.view.webContents.getURL() : `-${t.url}`)) : null]));
  }, [a.url, b]), 'le due schede del sito stanno in due finestre normali').toBe(true);

  await a.page.bringToFront();
  await a.page.locator('body').click();
  const t0 = Date.now();
  await a.page.keyboard.press('Control+=');
  await expect.poll(() => percentualeSu(app, a.url)).toBe(110);
  await expect.poll(() => percentualeSu(app, b), { timeout: 3_000 }).toBe(110);
  expect(Date.now() - t0).toBeLessThan(3_000);
  expect(await percentualeSu(app, altro)).toBe(100);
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
  // La scheda normale aperta sullo stesso sito non segue una memoria che non è la sua.
  expect(await percentualeSu(app, a.url)).toBe(150);
  const i2 = testServer.html(PAGINA(8));
  await apriInIncognito(i2);
  await expect.poll(() => percentualeSu(app, i2), { timeout: 10_000 }).toBe(200);

  const n2 = await apri(openTab, testServer, 9);
  await expect.poll(() => percentualeSu(app, n2.url)).toBe(150);
});
