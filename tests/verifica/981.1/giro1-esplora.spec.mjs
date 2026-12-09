// Verifica #981.1 giro 1: esplorazione delle strade di «Ispeziona» e dei tasti che il lavoro non prova.

import { test, expect } from '../../fixtures/electron.mjs';
import { bersaglioDi } from '../../helpers/schede.mjs';
import { menuDi, quandoConta, stratoAperto } from '../../helpers/menuContestuale.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';

const accendi = (app, enabled) => app.evaluate((_e, v) => globalThis.__filoHandlers.applySettingsUpdate({ strumentiSviluppo: { enabled: v } }), enabled);

async function nellaScheda(app, page, fn, arg) {
  const id = await bersaglioDi(page);
  return app.evaluate((electron, { id, sorgente, arg }) => {
    const wc = electron.webContents.getAllWebContents().find((w) => { try { return w.getOrCreateDevToolsTargetId() === id; } catch (_) { return false; } });
    // eslint-disable-next-line no-new-func
    return wc ? new Function('wc', 'arg', 'electron', `return (${sorgente})(wc, arg, electron);`)(wc, arg, electron) : '__senza_scheda__';
  }, { id, sorgente: fn.toString(), arg });
}
const aperti = (app, page) => nellaScheda(app, page, (wc, _a, electron) => electron.BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w._filoStrumentiDi === wc && /^devtools:/.test(w.webContents.getURL())));
async function dagliStrumenti(app, page, msg) {
  return nellaScheda(app, page, async (wc, m) => {
    const dt = wc.devToolsWebContents;
    if (!dt) return { assenti: true };
    return dt.executeJavaScript(`new Promise((ok) => {
      const api = window.InspectorFrontendAPI;
      const orig = api.dispatchMessage;
      const fine = (x) => { api.dispatchMessage = orig; ok(x); };
      api.dispatchMessage = function (s) {
        try { const o = JSON.parse(s); if (o.id === ${m.id}) { fine(o); } } catch (_) {}
        return orig.apply(this, arguments);
      };
      InspectorFrontendHost.sendMessageToBackend(${JSON.stringify(JSON.stringify(m))});
      setTimeout(() => fine({ scaduto: true }), 4000);
    })`);
  }, msg);
}
const selezionato = async (app, page) => (await dagliStrumenti(app, page, { id: 900500 + Math.floor(Math.random() * 1000),
  method: 'Runtime.evaluate', params: { expression: '$0 ? $0.id : ""', includeCommandLineAPI: true, returnByValue: true } }))
  ?.result?.result?.value;

const VOCE = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
async function ispeziona(app, superficie) {
  const menu = menuDi(superficie);
  await quandoConta(app, superficie, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  await quandoConta(app, superficie, VOCE);
  await menu.locator(VOCE).click();
}

const HTML = `<!doctype html><title>Sito</title><body style="padding:40px;font:16px sans-serif">
  <h1 id="titolo">Titolo</h1><input id="campo" value="scrivi qui">
  <div style="height:500px"></div><p id="lontano" style="margin-left:300px;width:200px;background:#eee">Più giù</p></body>`;

test('tastiera dopo un tasto destro altrove: Ispeziona non sceglie l\'elemento di prima', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await page.locator('#titolo').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#campo').focus();
  await page.keyboard.press('Shift+F10');
  await expect(menuDi(page).locator('.sn-menu[role=menu]')).toBeVisible();
  await ispeziona(app, page);
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(1500);
  const s = await selezionato(app, page);
  console.log('[esplora] tastiera, scelto:', JSON.stringify(s));
  expect(s).not.toBe('titolo');
});

test('con la pagina ingrandita Ispeziona sceglie l\'elemento cliccato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await nellaScheda(app, page, (wc) => { wc.setZoomFactor(1.5); return true; });
  await page.waitForTimeout(500);
  await page.locator('#lontano').scrollIntoViewIfNeeded();
  await page.locator('#lontano').click({ button: 'right' });
  await ispeziona(app, page);
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => selezionato(app, page), { timeout: 15_000 }).toBe('lontano');
});

const FINTA = 'https://login.sito-finto.it/login';
const FINTA_HTML = '<title>Accedi</title><body style="padding:40px"><h1 id="t">Accedi</h1><input id="pw" type="password"></body>';
const bottone = (u) => `<title>Negozio</title><button id="b" style="width:220px;height:60px"
  onclick="window.open(${JSON.stringify(u).replace(/"/g, '&quot;')},'login','width=420,height=520')">Accedi con…</button>`;
async function apriFinestrella(app, openTab, testServer, acceso = true) {
  await serviSiti(app, { 'login.sito-finto.it/login': FINTA_HTML }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  await accendi(app, acceso);
  const page = await testServer.openReady(openTab, bottone(FINTA));
  await page.click('#b');
  await expect.poll(() => app.windows().some((p) => p.url().includes('sito-finto')), { timeout: 10_000 }).toBe(true);
  const popup = app.windows().find((p) => p.url().includes('sito-finto'));
  await popup.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  return popup;
}

test('finestrella: dal menu aperto da tastiera Ispeziona apre i suoi strumenti', async ({ app, openTab, testServer }) => {
  const popup = await apriFinestrella(app, openTab, testServer);
  await popup.locator('#pw').focus();
  await popup.keyboard.press('Shift+F10');
  let strato = null;
  await expect.poll(async () => Boolean(strato = await stratoAperto(app)), { timeout: 10_000 }).toBe(true);
  await ispeziona(app, strato);
  await expect.poll(() => aperti(app, popup), { timeout: 10_000 }).toBe(true);
});

test('finestrella con gli strumenti spenti: niente Ispeziona e F12 non apre niente', async ({ app, openTab, testServer }) => {
  const popup = await apriFinestrella(app, openTab, testServer, false);
  await popup.locator('#t').click({ button: 'right' });
  let strato = null;
  await expect.poll(async () => Boolean(strato = await stratoAperto(app)), { timeout: 10_000 }).toBe(true);
  const menu = menuDi(strato);
  await quandoConta(app, strato, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  await strato.waitForTimeout(500);
  await expect(menu.locator(VOCE)).toHaveCount(0);
  await strato.keyboard.press('Escape');
  await nellaScheda(app, popup, (wc) => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'F12' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'F12' }); return true; });
  await popup.waitForTimeout(800);
  expect(await aperti(app, popup)).toBe(false);
});

test('finestrella: F12 col fuoco nel suo menu aperto apre i suoi strumenti', async ({ app, openTab, testServer }) => {
  const popup = await apriFinestrella(app, openTab, testServer);
  await popup.locator('#t').click({ button: 'right' });
  let strato = null;
  await expect.poll(async () => Boolean(strato = await stratoAperto(app)), { timeout: 10_000 }).toBe(true);
  await quandoConta(app, strato, '.sn-menu-row-overflow');
  const r = await app.evaluate(({ webContents }) => {
    const w = webContents.getAllWebContents().find((x) => /^filo:\/\/menu\//.test(x.getURL()) && x.isFocused());
    if (!w) return 'nessuno strato col fuoco';
    w.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
    w.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
    return 'ok';
  });
  console.log('[esplora] F12 nello strato:', r);
  await popup.waitForTimeout(1500);
  console.log('[esplora] aperti dopo F12 nello strato:', await aperti(app, popup));
});
