// Verifica #2815, giro 1: lo zoom di un sito si ricorda nelle schede nuove, da ogni strada.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const pagina = (n) => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title>
<script>window.__dprIniziale = window.devicePixelRatio;</script></head>
<body><h1 id="h${n}">pagina ${n}</h1><p>testo da ingrandire</p></body></html>`;

const execAction = (app, action) =>
  app.evaluate(({ BrowserWindow }, { action }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    return globalThis.SN_EXECUTE_FILO_ACTION(action, { sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
  }, { action });

async function percentOf(app, page) {
  const url = await page.evaluate(() => location.href);
  const f = await app.evaluate(({ webContents }, u) => {
    for (const wc of webContents.getAllWebContents()) {
      let here = '';
      try { here = wc.getURL(); } catch (_) {}
      if (here === u) return wc.getZoomFactor();
    }
    return null;
  }, url);
  return f == null ? null : Math.round(f * 100);
}

const pronta = (p) => p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });

async function barraIncognito(app) {
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return w.url().includes('incognito=1'); } catch (_) { return false; } });
    return !!p;
  }, { timeout: 15000 }).toBe(true);
  return p;
}

async function apriInIncognito(app, barra, url) {
  const aperta = await barra.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === url)), { timeout: 15000 }).toBe(true);
  await pronta(page);
  return page;
}

test('tasti: Ctrl+= su una pagina, la scheda nuova sullo stesso sito nasce allo stesso zoom', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await a.locator('h1').click();
  await a.keyboard.press('Control+=');
  await a.keyboard.press('Control+=');
  await expect.poll(() => percentOf(app, a)).toBeGreaterThan(100);
  const z = await percentOf(app, a);
  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(z);
});

test('rotella: Ctrl+rotella, la scheda nuova sullo stesso sito nasce allo stesso zoom', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await a.locator('h1').click();
  await a.mouse.move(200, 200);
  await a.keyboard.down('Control');
  await a.mouse.wheel(0, -300);
  await a.keyboard.up('Control');
  await expect.poll(() => percentOf(app, a)).toBeGreaterThan(100);
  await a.waitForTimeout(500);
  const z = await percentOf(app, a);
  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(z);
});

test('riquadro dello zoom: il numero battuto vale anche per la scheda nuova', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await a.mouse.click(200, 200, { button: 'middle' });
  await expect(a.locator('#__filo-zoom-badge')).toBeVisible();
  await a.locator('#__filo-zoom-percent').click();
  await a.keyboard.press('Control+a');
  await a.keyboard.type('175');
  await a.keyboard.press('Enter');
  await expect.poll(() => percentOf(app, a)).toBe(175);
  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(175);
});

test('Ctrl+0 dopo la chat: la scheda nuova torna al 100%', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  await a.locator('h1').click();
  await a.keyboard.press('Control+0');
  await expect.poll(() => percentOf(app, a)).toBe(100);
  const b = await testServer.openReady(openTab, pagina(2));
  await b.waitForTimeout(800);
  expect(await percentOf(app, b)).toBe(100);
});

test('tasto destro «Dimensione reale»: la scheda nuova torna al 100%', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  await a.locator('h1').click({ button: 'right' });
  const m = menuDi(a);
  const icona = m.voce('Dimensione reale (ora 150%)').first();
  await m.scegli(icona);
  await m.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Dimensione reale' }).click();
  await expect.poll(() => percentOf(app, a)).toBe(100);
  const b = await testServer.openReady(openTab, pagina(2));
  await b.waitForTimeout(800);
  expect(await percentOf(app, b)).toBe(100);
});

test('stessa scheda: cambiando sito si prende lo zoom dell\'altro, tornando si ritrova il proprio', async ({ app, openTab, testServer }) => {
  const altro = await testServer.openReady(openTab, pagina(9), { pubblico: true });
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 125 });
  await expect.poll(() => percentOf(app, altro)).toBe(125);

  const a = await testServer.openReady(openTab, pagina(1));
  await expect.poll(() => percentOf(app, a)).toBe(100);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);

  await a.goto(testServer.html(pagina(3), { pubblico: true }));
  await pronta(a);
  await expect.poll(() => percentOf(app, a)).toBe(125);
  await a.goto(testServer.html(pagina(4)));
  await pronta(a);
  await expect.poll(() => percentOf(app, a)).toBe(150);
});

test('niente salto: la scheda nuova nasce già zoomata, non al 100% e poi ingrandita', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  const base = await a.evaluate(() => window.__dprIniziale);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(150);
  const iniziale = await b.evaluate(() => window.__dprIniziale);
  expect(Math.round((iniziale / base) * 100), 'la pagina ha visto il 100% mentre si caricava').toBe(150);
});

test('schede già aperte sullo stesso sito seguono lo zoom', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  const b = await testServer.openReady(openTab, pagina(2));
  await a.bringToFront();
  await a.locator('h1').click();
  await a.keyboard.press('Control+=');
  await expect.poll(() => percentOf(app, a)).toBeGreaterThan(100);
  const z = await percentOf(app, a);
  await expect.poll(() => percentOf(app, b), { timeout: 4000 }).toBe(z);
});

test('incognito a parte: lo zoom normale non entra in incognito e viceversa', async ({ app, shell, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);

  await shell.evaluate(() => window.filoShell.openIncognito());
  const barra = await barraIncognito(app);
  const i1 = await apriInIncognito(app, barra, testServer.html(pagina(5)));
  await i1.waitForTimeout(800);
  expect(await percentOf(app, i1), 'lo zoom del profilo normale è entrato in incognito').toBe(100);

  await i1.locator('h1').click();
  await i1.keyboard.press('Control+=');
  await expect.poll(() => percentOf(app, i1)).toBeGreaterThan(100);
  const zi = await percentOf(app, i1);
  const i2 = await apriInIncognito(app, barra, testServer.html(pagina(6)));
  await expect.poll(() => percentOf(app, i2)).toBe(zi);

  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(150);
});

test('pagina di Filo: la cronologia zoomata si riapre zoomata', async ({ app, openTab }) => {
  const a = await openTab('filo://history/history.html');
  await a.waitForLoadState('domcontentloaded');
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  const b = await openTab('filo://history/history.html?due=1');
  await b.waitForLoadState('domcontentloaded');
  await expect.poll(() => percentOf(app, b)).toBe(150);
});

test('editor: lo zoom del foglio non diventa zoom della finestra nella scheda nuova', async ({ app, openTab }) => {
  const a = await openTab('filo://editor/editor.html');
  await a.waitForLoadState('domcontentloaded');
  await a.waitForTimeout(1500);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => a.evaluate(() => document.getElementById('doc').style.zoom)).toBe('1.5');
  const b = await openTab('filo://editor/editor.html?due=1');
  await b.waitForLoadState('domcontentloaded');
  await b.waitForTimeout(1500);
  expect(await percentOf(app, b)).toBe(100);
});

const idDellaScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs?.tabs?.find((tt) => { try { return tt.view?.webContents?.getURL() === u; } catch (_) { return false; } });
    if (t) return t.id;
  }
  return null;
}, url);

test('riapri la scheda chiusa: torna allo zoom del sito', async ({ app, openTab, testServer, shell }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  const b = await testServer.openReady(openTab, pagina(2));
  await expect.poll(() => percentOf(app, b)).toBe(150);
  const url = b.url();
  await shell.evaluate((id) => window.filoShell.tabs.close(id), await idDellaScheda(app, url));
  await a.waitForTimeout(500);
  await shell.evaluate(() => window.filoShell.tabs.riapriChiusa());
  let r = null;
  await expect.poll(async () => {
    r = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
    return !!r;
  }, { timeout: 10000 }).toBe(true);
  await expect.poll(() => percentOf(app, r)).toBe(150);
});

test('primo fotogramma: la scheda nuova non si disegna al 100%', async ({ app, openTab, testServer }) => {
  const html = (n) => pagina(n).replace('</head>', `<script>requestAnimationFrame(() => { window.__dprFotogramma = window.devicePixelRatio; });
document.addEventListener('DOMContentLoaded', () => { window.__dprDom = window.devicePixelRatio; });</script></head>`);
  const a = await testServer.openReady(openTab, html(1));
  const base = await a.evaluate(() => window.__dprFotogramma);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  const b = await testServer.openReady(openTab, html(2));
  await expect.poll(() => percentOf(app, b)).toBe(150);
  const v = await b.evaluate(() => ({ dom: window.__dprDom, fotogramma: window.__dprFotogramma }));
  console.log('dpr base', base, 'nuova', JSON.stringify(v));
  expect(Math.round((v.fotogramma / base) * 100), 'primo fotogramma al 100%').toBe(150);
});

test('scheda già aperta sullo stesso sito: un link al suo interno salta allo zoom dell\'altra', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  const b = await testServer.openReady(openTab, pagina(2));
  expect(await percentOf(app, b)).toBe(100);
  await a.locator('h1').click();
  await a.keyboard.press('Control+=');
  await expect.poll(() => percentOf(app, a)).toBeGreaterThan(100);
  await a.waitForTimeout(800);
  expect(await percentOf(app, b)).toBe(100);
  await b.goto(testServer.html(pagina(3)));
  await pronta(b);
  await b.waitForTimeout(800);
  console.log('b dopo un link sullo stesso sito', await percentOf(app, b));
  expect(await percentOf(app, b), 'la scheda letta al 100% è saltata allo zoom dell\'altra').toBe(100);
});

test('annulla dal filo uno zoom di un sito chiuso: la scheda nuova torna al 100%', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const a = await testServer.openReady(openTab, pagina(1));
  await a.locator('h1').click();
  for (let i = 0; i < 2; i++) await a.keyboard.press('Control+Equal');
  await expect.poll(async () => (await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').length, { timeout: 10_000 }).toBe(1);
  const z = await percentOf(app, a);
  expect(z).toBeGreaterThan(100);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), await idDellaScheda(app, a.url()));

  const casa = await openTab('filo://newtab/');
  const righe = casa.locator('.dash-cambio', { hasText: 'zoom di' });
  await expect(righe).toHaveCount(1);
  await righe.hover();
  await righe.locator('.dash-cambio-annulla', { hasText: 'annulla' }).click();
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: 'tests/.shots/2815-annulla-sito-chiuso.png' });
  const classi = await righe.getAttribute('class');
  console.log('riga dopo annulla', classi, await righe.innerText());

  const b = await testServer.openReady(openTab, pagina(2));
  await b.waitForTimeout(800);
  expect(await percentOf(app, b), 'lo zoom annullato dal filo è ancora ricordato').toBe(100);
});

test('in fretta: Ctrl+= e subito una scheda nuova sullo stesso sito', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await a.locator('h1').click();
  await a.keyboard.press('Control+=');
  await a.keyboard.press('Control+=');
  await a.keyboard.press('Control+=');
  const b = await testServer.openReady(openTab, pagina(2));
  const z = await percentOf(app, a);
  expect(z).toBeGreaterThan(100);
  await expect.poll(() => percentOf(app, b)).toBe(z);
});

test('stessa scheda verso un sito mai zoomato: 100%; indietro: lo zoom di prima', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentOf(app, a)).toBe(150);
  await a.goto(testServer.html(pagina(3), { pubblico: true }));
  await pronta(a);
  await a.waitForTimeout(600);
  expect(await percentOf(app, a), 'il sito mai zoomato ha preso lo zoom del sito di prima').toBe(100);
  await a.goBack();
  await pronta(a);
  await expect.poll(() => percentOf(app, a)).toBe(150);
  await a.goForward();
  await pronta(a);
  await a.waitForTimeout(600);
  expect(await percentOf(app, a)).toBe(100);
});
