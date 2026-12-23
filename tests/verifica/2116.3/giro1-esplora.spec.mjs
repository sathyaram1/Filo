// Esplorazione, da cancellare: la pagina che non finisce di caricare, anche su main.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

for (const tag of ['iframe', 'img', 'niente']) {
  test(`esplora ${tag}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const s = createServer(() => {});
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://sito-pubblico.test:${s.address().port}/x`;
    const page = await openTab(testServer.html(`<!doctype html><title>A</title><h1>Articolo</h1>${tag === 'niente' ? '' : `<${tag} src="${u}"></${tag}>`}`));
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
    await app.evaluate(() => {
      globalThis.__rete = { payload: [] };
      globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__rete.payload.push(p); return { id: 'fb', seq: 1, failed: [] }; };
    });
    await new Promise((r) => setTimeout(r, 2000));
    await app.evaluate(({ BrowserWindow }, url) => {
      for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) {
        if (t.view?.webContents?.getURL() === url) t.view.webContents.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.TOP_FRAME_COMMAND, surface: 'feedback' });
      }
    }, page.url());
    const strato = await paginaDelloStrato(app, page);
    await strato.locator('.sn-fb-text').fill('Il video non parte');
    await strato.locator('.sn-fb-clear').click();
    const da = Date.now();
    await strato.locator('.sn-fb-send').click();
    await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 30_000, intervals: [50] }).toBe(1);
    console.log(`CASO ${tag} ms=${Date.now() - da} immagini=${await app.evaluate(() => globalThis.__rete.payload[0].images.length)}`);
    s.closeAllConnections(); s.close();
  });
}
