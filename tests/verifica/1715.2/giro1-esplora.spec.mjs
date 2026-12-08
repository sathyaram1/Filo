// Verifica #1715.2 giro 1: pagina riscritta che si tiene l'Esc, finestra normale (fuori dallo schermo intero).

import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto } from '../../helpers/menuContestuale.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';
import { statoDi, conta, paginaDelloStrato, tastoSullaScheda } from '../../helpers/riquadri.mjs';

const sito = (extra = '') => `<!doctype html><html><head><script>
  window.__log = [];
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    window.__log.push('down');
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  window.addEventListener('keyup', function (e) {
    if (e.key !== 'Escape') return;
    window.__log.push('up');
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
</script></head><body style="margin:0;height:1200px">
<p id="t">parola dentro una frase</p><p id="vuoto" style="margin-top:300px">spazio vuoto qui</p>${extra}
</body></html>`;

const riscritta = (extra = '') => `<!doctype html><html><body><p>prima della riscrittura</p><script>
  setTimeout(function () {
    document.open();
    document.write(${JSON.stringify(sito(extra)).replace(/<\//g, '<\\/')});
    document.close();
  }, 300);
</script></body></html>`;

async function esc(app, attesa = 900) {
  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await new Promise((r) => setTimeout(r, attesa));
}

async function schermoIntero(app) {
  return app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.contentFullscreen);
}

async function pronta(testServer, openTab, extra = '') {
  const page = await testServer.openReady(openTab, riscritta(extra));
  await expect(page.locator('#t')).toHaveText('parola dentro una frase', { timeout: 8000 });
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await new Promise((r) => setTimeout(r, 300));
  return page;
}

async function apriMenu(page) {
  await page.locator('#t').click({ button: 'right' });
  await expect.poll(() => menuAperto(page), { timeout: 8000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 300));
}

const log = (page) => page.evaluate(() => window.__log.slice());

test('A menu aperto, finestra normale: il primo Esc lo chiude, il dopo va al sito in ordine', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  expect(await schermoIntero(app)).toBe(false);
  await apriMenu(page);
  await esc(app);
  expect(await menuAperto(page), 'il primo Esc doveva chiudere il menu').toBe(false);
  await page.evaluate(() => { window.__log = []; });
  await esc(app);
  expect(await log(page)).toEqual(['down', 'up']);
});

test('B niente aperto: l Esc va al sito, giù prima di su', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await esc(app);
  expect(await log(page)).toEqual(['down', 'up']);
});

test('C QR della pagina, finestra normale: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await premiNellaBarra(app, 'qrCode');
  await expect(page.locator('.sn-qr-overlay')).toBeVisible({ timeout: 8000 });
  await new Promise((r) => setTimeout(r, 300));
  await esc(app);
  await expect(page.locator('.sn-qr-overlay')).toHaveCount(0);
});

test('D menu chiuso con un clic fuori: l Esc dopo va al sito in ordine', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await apriMenu(page);
  await page.locator('#vuoto').click();
  await expect.poll(() => menuAperto(page), { timeout: 8000 }).toBe(false);
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate(() => { window.__log = []; });
  await esc(app);
  expect(await log(page)).toEqual(['down', 'up']);
});

test('E due Esc in fretta col menu aperto: il menu si chiude e il sito ne riceve uno', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await apriMenu(page);
  await page.evaluate(() => { window.__log = []; });
  await esc(app, 0);
  await esc(app, 900);
  expect(await menuAperto(page)).toBe(false);
  expect(await log(page)).toEqual(['down', 'up']);
});

test('F menu aperto e la pagina si riscrive ancora: l Esc dopo va al sito in ordine', async ({ app, openTab, testServer }) => {
  const extra = `<script>window.riscrivi = function () { var h = document.documentElement.outerHTML; document.open(); document.write(h); document.close(); };</script>`;
  const page = await pronta(testServer, openTab, extra);
  await apriMenu(page);
  await page.evaluate(() => setTimeout(() => window.riscrivi(), 50));
  await new Promise((r) => setTimeout(r, 1500));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await page.evaluate(() => { window.__log = []; });
  await esc(app);
  expect(await log(page)).toEqual(['down', 'up']);
});

test('G menu aperto e la pagina naviga altrove: sulla pagina nuova l Esc va al sito in ordine', async ({ app, openTab, testServer }) => {
  const dopo = testServer.html(sito());
  const page = await pronta(testServer, openTab);
  await apriMenu(page);
  await page.evaluate((u) => setTimeout(() => { location.href = u; }, 50), dopo);
  await page.waitForURL(dopo, { timeout: 8000 });
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await new Promise((r) => setTimeout(r, 500));
  await esc(app);
  expect(await log(page)).toEqual(['down', 'up']);
});

async function menuNelRiquadro({ app, openTab, testServer }, { riscrive, fuocoSullaPagina }) {
  const dentro = testServer.html('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="r" style="margin:30px">parola dentro il riquadro</p></body>', { pubblico: true });
  const extra = `<button id="b">pulsante</button><iframe id="f" src="${dentro}" style="display:block;width:600px;height:260px;border:0"></iframe>`;
  let page;
  if (riscrive) page = await pronta(testServer, openTab, extra);
  else if (riscrive === null) {
    page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;height:1200px"><p id="t">parola</p>${extra}</body>`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  } else {
    page = await testServer.openReady(openTab, sito(extra));
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  }
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#r');
  await riquadro.locator('#r').click({ button: 'right' });
  await expect.poll(() => menuAperto(riquadro), { timeout: 8000 }).toBe(true);
  if (fuocoSullaPagina) await page.evaluate(() => document.getElementById('b').focus());
  await new Promise((r) => setTimeout(r, 300));
  const dove = await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    return { fuocoSullaPagina: wc.focusedFrame === wc.mainFrame, gestoNelRiquadro: !!wc._filoActiveFrame && wc._filoActiveFrame !== wc.mainFrame };
  });
  console.log('DOVE', JSON.stringify(dove));
  if (fuocoSullaPagina) await page.keyboard.press('Escape');
  else await riquadro.locator('#r').press('Escape');
  await new Promise((r) => setTimeout(r, 1200));
  expect(await menuAperto(riquadro), 'il primo Esc doveva chiudere il menu nel riquadro').toBe(false);
}

test('H menu nel riquadro incorporato col fuoco sulla pagina, pagina riscritta, finestra normale: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  await menuNelRiquadro({ app, openTab, testServer }, { riscrive: true, fuocoSullaPagina: true });
});

test('H2 menu nel riquadro incorporato col fuoco sulla pagina, pagina NON riscritta, finestra normale: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  await menuNelRiquadro({ app, openTab, testServer }, { riscrive: false, fuocoSullaPagina: true });
});

test('H3 menu nel riquadro incorporato, fuoco dove lo lascia il clic, pagina riscritta, finestra normale: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  await menuNelRiquadro({ app, openTab, testServer }, { riscrive: true, fuocoSullaPagina: false });
});

test('H4 controllo: pagina qualunque senza gestore, menu nel riquadro, fuoco dove lo lascia il clic: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  await menuNelRiquadro({ app, openTab, testServer }, { riscrive: null, fuocoSullaPagina: false });
});

test('H5 controllo: pagina qualunque senza gestore, menu nel riquadro, fuoco sulla pagina: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  await menuNelRiquadro({ app, openTab, testServer }, { riscrive: null, fuocoSullaPagina: true });
});

test('H6 controllo: pagina qualunque, menu nel riquadro, Esc alla vista che ha la tastiera', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="r" style="margin:30px">parola dentro il riquadro</p></body>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;height:1200px"><p id="t">parola</p><iframe id="f" src="${dentro}" style="display:block;width:600px;height:260px;border:0"></iframe></body>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#r');
  await riquadro.locator('#r').click({ button: 'right' });
  await expect.poll(() => menuAperto(riquadro), { timeout: 8000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 300));
  const url = await app.evaluate(({ webContents }) => {
    const f = webContents.getFocusedWebContents();
    const u = f && f.getURL();
    if (f) { f.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); f.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); }
    return u;
  });
  console.log('FUOCO', url);
  await new Promise((r) => setTimeout(r, 1200));
  const dopoVista = await menuAperto(riquadro);
  let dopoPw = null;
  if (dopoVista) { await riquadro.locator('#r').press('Escape'); await new Promise((r) => setTimeout(r, 800)); dopoPw = await menuAperto(riquadro); }
  console.log('ESITI', JSON.stringify({ dopoVista, dopoPw }));
  expect(dopoVista).toBe(false);
});

for (const riscrive of [true, false]) test(`L risposta sulla parola, riscritta=${riscrive}, finestra normale, tastiera tornata alla pagina: Esc la chiude`, async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash', [C.ACTIONS.FOLLOWUP || 'followup']: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = { ...orig, complete: async () => ({ text: 'The word.', usage: {} }), streamComplete: async ({ onDelta }) => { onDelta('The word.'); return { text: 'The word.', usage: {} }; } };
  });
  let p;
  if (riscrive) p = await pronta(testServer, openTab);
  else { p = await testServer.openReady(openTab, sito()); await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 }); }
  await p.locator('#t').dblclick();
  await app.evaluate(({ BrowserWindow }) => globalThis.__filoShortcuts.dispatch('translate-selection', BrowserWindow.getAllWindows().find((w) => w._filoTabs)));
  await expect.poll(async () => (await statoDi(app, p, '.sn-popup-body'))?.testo || '', { timeout: 15_000 }).toContain('The word');
  const strato = await paginaDelloStrato(app, p);
  const v = await p.locator('#vuoto').boundingBox();
  await strato.mouse.click(v.x + 5, v.y + v.height / 2);
  await new Promise((r) => setTimeout(r, 400));
  await expect.poll(() => conta(app, p, '.sn-popup')).toBe(1);
  await tastoSullaScheda(app, p, 'Escape');
  await expect.poll(() => conta(app, p, '.sn-popup'), { timeout: 3000 }).toBe(0);
});

test('J contagocce, pagina riscritta, finestra normale: il primo Esc lo chiude', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await premiNellaBarra(app, 'colorPicker');
  await expect(page.locator('.sn-color-overlay')).toBeVisible({ timeout: 8000 });
  await page.mouse.move(100, 100, { steps: 3 });
  await new Promise((r) => setTimeout(r, 300));
  await esc(app);
  await expect(page.locator('.sn-color-overlay')).toHaveCount(0, { timeout: 2000 });
});

test('K ritaglio dello schermo, pagina riscritta, finestra normale: il primo Esc rinuncia', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return t.tabs.find((x) => x.id === t.activeId).view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: 'SN_ACTIONS.takePartialScreenshot(); true' }], true);
  });
  await expect(page.locator('.sn-region-overlay')).toBeAttached({ timeout: 10_000 });
  await new Promise((r) => setTimeout(r, 300));
  await esc(app);
  await expect(page.locator('.sn-region-overlay')).toHaveCount(0, { timeout: 2000 });
});

test('I menu aperto e sito con un suo riquadro modale che chiude con Esc: il primo Esc chiude solo il menu di Filo', async ({ app, openTab, testServer }) => {
  const page = await pronta(testServer, openTab);
  await apriMenu(page);
  await page.evaluate(() => { window.__log = []; });
  await esc(app);
  expect(await menuAperto(page)).toBe(false);
  expect(await log(page), 'l Esc che chiude il menu di Filo non arriva al sito').toEqual([]);
});
