import { test, expect } from '../../fixtures/electron.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=1&redirect_uri=x';
const GOOGLE_HTML = '<title>Accedi - Account Google</title><h1 id="h" style="font-size:40px">Accesso</h1>';

test('esplora: dalla finestrella di accesso le voci di Filo che aprono qualcosa', async ({ app, openTab, testServer }) => {
  await serviSiti(app, { 'accounts.google.com/o/oauth2/v2/auth': GOOGLE_HTML }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  const page = await testServer.openReady(openTab, `<button id="b" style="width:220px;height:60px" onclick="window.open(${JSON.stringify(GOOGLE).replace(/"/g, '&quot;')},'login','width=420,height=520')">Accedi</button>`);
  await page.locator('#b').click();
  const altra = testServer.html('<h1>altra</h1>');
  const esito = await app.evaluate(async ({ BrowserWindow }, { altra: u }) => {
    let pw = null;
    for (let i = 0; i < 100 && !pw; i++) {
      pw = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && !w.isDestroyed() && /accounts\.google/.test(w.webContents.getURL()));
      if (!pw) await new Promise((r) => setTimeout(r, 100));
    }
    if (!pw) return { nessuna: true };
    const wc = pw.webContents;
    for (let i = 0; i < 100; i++) {
      try { if (await wc.executeJavaScriptInIsolatedWorld(999, [{ code: 'typeof chrome' }]) === 'object') break; } catch (_) {}
      await new Promise((r) => setTimeout(r, 100));
    }
    const focus = pw.isFocused();
    const visibile = pw.isVisible();
    const r = await wc.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.runtime.sendMessage({ type: 'open_new_tab', url: ${JSON.stringify(u)} })` }]);
    pw.blur?.();
    const focus2 = pw.isFocused();
    const r2 = await wc.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.runtime.sendMessage({ type: 'open_new_tab', url: ${JSON.stringify(u)} })` }]);
    return { focus, visibile, r, focus2, r2 };
  }, { altra });
  console.log(JSON.stringify(esito));
  expect(esito.r).toBeTruthy();
});
