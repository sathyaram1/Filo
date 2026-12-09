// Verifica #981, giro 1: «Ispeziona» sull'elemento giusto, F12 dalla barra, scheda chiusa, ricarica con la console aperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { bersaglioDi } from '../../helpers/schede.mjs';
import { menuDi, quandoConta } from '../../helpers/menuContestuale.mjs';

const HTML = `<!doctype html><html><head><title>Sito di prova</title></head><body style="padding:40px;font:16px sans-serif">
  <h1 id="titolo">Una pagina da ispezionare</h1><div style="height:1400px"></div>
  <p id="giu" style="font-size:22px;background:#eee;padding:20px">Paragrafo in basso.</p><div style="height:600px"></div>
  <script>window.DELLA_PAGINA = 42;</script></body></html>`;

const accendi = (app, enabled) => app.evaluate((_e, v) => globalThis.__filoHandlers.applySettingsUpdate({ strumentiSviluppo: { enabled: v } }), enabled);

async function nellaScheda(app, page, fn, arg) {
  const id = await bersaglioDi(page);
  return app.evaluate((electron, { id, sorgente, arg }) => {
    const wc = electron.webContents.getAllWebContents().find((w) => { try { return w.getOrCreateDevToolsTargetId() === id; } catch (_) { return false; } });
    // eslint-disable-next-line no-new-func
    return wc ? new Function('wc', 'arg', 'electron', `return (${sorgente})(wc, arg, electron);`)(wc, arg, electron) : '__senza_scheda__';
  }, { id, sorgente: fn.toString(), arg });
}

const finestreStrumenti = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w.isDestroyed() && /^devtools:/.test(w.webContents.getURL())).length);
const aperti = (app, page) => nellaScheda(app, page, (wc, _a, electron) => electron.BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w._filoStrumentiDi === wc && /^devtools:/.test(w.webContents.getURL())));
const premi = (app, page, keyCode) => nellaScheda(app, page, (wc, a) => {
  wc.sendInputEvent({ type: 'keyDown', keyCode: a });
  wc.sendInputEvent({ type: 'keyUp', keyCode: a });
  return true;
}, keyCode);

let seq = 900000;
async function console_(app, page, expression) {
  const m = { id: seq++, method: 'Runtime.evaluate', params: { expression, includeCommandLineAPI: true, returnByValue: true } };
  const r = await nellaScheda(app, page, async (wc, msg) => {
    const dt = wc.devToolsWebContents;
    if (!dt) return { assenti: true };
    return dt.executeJavaScript(`new Promise((ok) => {
      const api = window.InspectorFrontendAPI;
      const orig = api.dispatchMessage;
      const fine = (x) => { api.dispatchMessage = orig; ok(x); };
      api.dispatchMessage = function (s) {
        try { const o = JSON.parse(s); if (o.id === ${msg.id}) { fine(o); } } catch (_) {}
        return orig.apply(this, arguments);
      };
      InspectorFrontendHost.sendMessageToBackend(${JSON.stringify(JSON.stringify(msg))});
      setTimeout(() => fine({ scaduto: true }), 4000);
    })`);
  }, m);
  return r?.result?.result?.value;
}

test('«Ispeziona» sul paragrafo in basso, con la pagina ingrandita e scorsa, seleziona quel paragrafo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await nellaScheda(app, page, (wc) => { wc.setZoomFactor(1.5); return true; });
  await page.locator('#giu').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.locator('#giu').click({ button: 'right' });
  const menu = menuDi(page);
  const voce = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
  await quandoConta(app, page, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  await quandoConta(app, page, voce);
  await menu.locator(voce).click();
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => console_(app, page, '$0 && ($0.id || $0.tagName)'), { timeout: 15_000 }).toBe('giu');
});

test('F12 con la barra dell\'indirizzo a fuoco apre gli strumenti del sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.webContents.focus();
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
  });
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
});

test('la console resta sulla pagina dopo una ricarica', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => console_(app, page, 'window.DELLA_PAGINA'), { timeout: 10_000 }).toBe(42);
  await page.reload();
  await page.waitForLoadState('load');
  await expect.poll(() => console_(app, page, 'document.title + "|" + window.DELLA_PAGINA'), { timeout: 10_000 }).toBe('Sito di prova|42');
});

test('chiusa la scheda, la finestra degli strumenti si chiude', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await page.close();
  await expect.poll(() => finestreStrumenti(app), { timeout: 10_000 }).toBe(0);
});
