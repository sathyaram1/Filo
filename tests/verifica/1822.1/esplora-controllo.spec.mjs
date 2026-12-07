import { test, expect } from '../../fixtures/electron.mjs';

test('controllo: clic sul collegamento, nessun segno, nessun menu', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  const arrivo = testServer.html('<h1>arrivo</h1>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:40px">vai</a>`);
  await page.locator('#l').click();
  const esito = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const fine = Date.now() + 8000;
    let wc = null;
    while (Date.now() < fine && !wc) {
      for (const t of w._filoTabs.tabs) {
        const x = t.view && t.view.webContents;
        if (!x || !String(x.getURL() || '').startsWith('http://sito-pubblico.test')) continue;
        try { if (await x.executeJavaScriptInIsolatedWorld(999, [{ code: 'typeof chrome' }]) === 'object') wc = x; } catch (_) {}
      }
      if (!wc) await new Promise((ok) => setTimeout(ok, 15));
    }
    const dalClic = Date.now() - (wc._filoGestoVeroAlle || 0);
    const st = { alle: wc._filoGestoAlle, ui: wc._filoGestoUiAlle, ora: Date.now() };
    const r = await wc.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)` }]);
    return { dalClic, st, r };
  });
  console.log(JSON.stringify(esito));
  expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null))).toEqual(['Sathya', 'Filo']);
});
