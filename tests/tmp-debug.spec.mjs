import { test } from './fixtures/electron.mjs';
import { menuAperto } from './helpers/barra.mjs';
import { batti, CTRL_L, paginaBarraIndirizzo, statoBarraIndirizzo as stato, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  const page = { waitForTimeout: (ms) => new Promise((r) => setTimeout(r, ms)) };
  await openTab(testServer.html('<h1>x</h1>'));
  await tastieraAllaPagina(app);
  await app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.barraIndirizzo;
    globalThis.__k = [];
    const o = b._tasto.bind(b);
    b._tasto = (e, i) => { globalThis.__k.push([i.type, i.key, i.code, !!b.trattenuti]); return o(e, i); };
    const v = b._vai.bind(b);
    b._vai = (t) => { globalThis.__k.push(['VAI', t]); return v(t); };
  });
  await batti(app, [CTRL_L, ...'127.0.0.1:80/1', 'Return']);
  await page.waitForTimeout(2500);
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__k)));
  console.log(JSON.stringify(await stato(app)));
  const barra = await paginaBarraIndirizzo(app);
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L]);
  await page.waitForTimeout(500);
  await barra.locator('#indirizzo').click({ button: 'right', position: { x: 60, y: 20 } });
  const menu = await menuAperto(app);
  await menu.locator('[data-v="@action:barra-indirizzo:copy"]').click();
  await page.waitForTimeout(1000);
  console.log(JSON.stringify(await app.evaluate(({ BrowserWindow, webContents }) => ({
    fin: BrowserWindow.getAllWindows().map((w) => [w.isFocused(), w.isVisible(), w.webContents.getURL().slice(0, 40)]),
    col: String(webContents.getFocusedWebContents()?.getURL()).slice(0, 60),
    menu: BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.barraIndirizzo.menu,
  }))));
});
