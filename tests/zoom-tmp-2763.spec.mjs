import { test, expect } from './fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>zoom</title></head>
<body><h1>una pagina qualunque</h1><p>testo da ingrandire</p></body></html>`;

const execAction = (app, action) =>
  app.evaluate(({ BrowserWindow }, { action }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return globalThis.SN_EXECUTE_FILO_ACTION(action, { sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
  }, { action });

async function info(app, page) {
  const url = await page.evaluate(() => location.href);
  return app.evaluate(({ webContents }, u) => webContents.getAllWebContents().map((wc) => {
    let here = ''; try { here = wc.getURL(); } catch (_) {}
    return { id: wc.id, here, z: Math.round(wc.getZoomFactor() * 100), mine: here === u };
  }).filter((x) => /^http/.test(x.here)), url);
}

test('vecchio caso', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await page.waitForTimeout(500);
  console.log('PRIMA', JSON.stringify(await info(app, page)));
  const seconda = await testServer.openReady(openTab, PAGINA.replace('<h1>', '<h1 id="due">'));
  console.log('SAME PAGE OBJ', seconda === page, await seconda.evaluate(() => location.href));
  await page.waitForTimeout(1500);
  console.log('DOPO', JSON.stringify(await info(app, seconda)));
});
