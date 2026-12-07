// Verifica #1822.1 giro 2 — la pagina d'arrivo non deve avere il gesto per Filo che l'utente ha dato alla pagina di prima.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const TOGLI = `chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)`;

// Dal mondo del preload della prima pagina arrivata su sito-pubblico.test, appena i content script ci sono.
function dallArrivo(app) {
  return app.evaluate(async ({ BrowserWindow }, codice) => {
    const fine = Date.now() + 15000;
    let wc = null;
    while (Date.now() < fine && !wc) {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
          const x = t.view && t.view.webContents;
          if (!x || !String(x.getURL() || '').startsWith('http://sito-pubblico.test')) continue;
          try { if (await x.executeJavaScriptInIsolatedWorld(999, [{ code: 'typeof chrome' }]) === 'object') wc = x; } catch (_) {}
        }
      }
      if (!wc) await new Promise((ok) => setTimeout(ok, 15));
    }
    if (!wc) return { nonArrivata: true };
    return { risposta: await wc.executeJavaScriptInIsolatedWorld(999, [{ code: codice }]) };
  }, TOGLI);
}

// Con un clic solo la stessa prova è verde: il gesto lo porta il secondo clic, caduto sulla pagina di prima.
test('r1 il secondo clic sul collegamento, dato mentre la pagina d\'arrivo carica, non le dà il gesto per Filo', async ({ app, openTab, testServer }) => {
  // Un sito lento a rispondere: l'utente clicca di nuovo (doppio clic, o impazienza) sulla pagina che vede ancora.
  const lento = createServer((_req, res) => {
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<h1>arrivo</h1>'); }, 1500);
  });
  await new Promise((r) => lento.listen(0, '127.0.0.1', r));
  try {
    const arrivo = `http://sito-pubblico.test:${lento.address().port}/arrivo`;
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:60px">vai</a>`);
    const box = await page.locator('#l').boundingBox();
    const x = box.x + box.width / 2; const y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await new Promise((ok) => setTimeout(ok, 400));
    await page.mouse.click(x, y);
    const esito = await dallArrivo(app);
    expect(esito.nonArrivata, 'la pagina d\'arrivo non si è caricata').toBeFalsy();
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)),
      'il sito d\'arrivo ha cancellato il dizionario col clic dato alla pagina di prima').toEqual(['Sathya', 'Filo']);
  } finally {
    try { lento.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => lento.close(r));
  }
});
