import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>zoom</title></head>
<body><h1>una pagina qualunque</h1><p>testo da ingrandire</p></body></html>`;

const execAction = (app, action) =>
  app.evaluate(({ BrowserWindow }, { action }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return globalThis.SN_EXECUTE_FILO_ACTION(action, { sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
  }, { action });

async function percentOf(app, page) {
  const url = await page.evaluate(() => location.href);
  return app.evaluate(({ webContents }, u) => {
    const out = [];
    for (const wc of webContents.getAllWebContents()) {
      let here = '';
      try { here = wc.getURL(); } catch (_) {}
      if (here === u) out.push(Math.round(wc.getZoomFactor() * 100));
    }
    return { u, out };
  }, url);
}

const tutti = (app) => app.evaluate(({ webContents }) => webContents.getAllWebContents().map((wc) => {
  let u = ''; try { u = wc.getURL(); } catch (_) {}
  return `${u} ${Math.round(wc.getZoomFactor() * 100)}`;
}));

for (const via of ['chat', 'tasti']) {
  test(`sonda ${via}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    if (via === 'chat') await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
    else { await page.locator('h1').click(); for (let i = 0; i < 3; i++) await page.keyboard.press('Control+='); }
    await page.waitForTimeout(800);
    console.log(via, 'prima', JSON.stringify(await percentOf(app, page)));
    const seconda = await testServer.openReady(openTab, PAGINA.replace('<h1>', '<h1 id="due">'));
    await seconda.waitForTimeout(1500);
    console.log(via, 'seconda', JSON.stringify(await percentOf(app, seconda)), 'h1#due', await seconda.locator('h1#due').count());
    // stessa scheda, stesso sito: naviga a un'altra pagina dello stesso host
    await page.goto(testServer.html(PAGINA.replace('<h1>', '<h1 id="tre">')));
    await page.waitForTimeout(1500);
    console.log(via, 'stessa scheda nuova pagina', JSON.stringify(await percentOf(app, page)));
    console.log(via, 'tutti', JSON.stringify(await tutti(app)));
    expect(1).toBe(1);
  });
}
