// Confronto ramo/main per due sonde di #1715.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  return { schermoIntero: !!tm.contentFullscreen, dellaPagina: !!tm.pageFullscreen };
});
const nellaPagina = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((x) => x.id === tm.activeId).view.webContents.executeJavaScript(c, true);
}, codice);
const BOX = '<html><body style="margin:0"><div id="box" style="width:100px;height:100px;background:#09f"></div></body></html>';

for (const [nome, attesa] of [['lento', 1500], ['subito', 0]]) {
  test(`F11 poi video dentro e fuori (${nome}): resta lo schermo intero di F11`, async ({ app, openTab, testServer }) => {
    await testServer.openReady(openTab, BOX);
    await premi(app, 'scheda', 'F11');
    await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
    await pausa(800);
    const r = await nellaPagina(app, `document.getElementById("box").requestFullscreen().then(() => new Promise((ok) => setTimeout(ok, ${attesa}))).then(() => document.exitFullscreen()).then(() => "ok", (e) => String(e))`);
    expect(r).toBe('ok');
    await pausa(2000);
    expect((await stato(app)).schermoIntero, 'lo schermo intero chiesto con F11 resta').toBe(true);
  });
}

test('F11 col menu della pagina aperto: foto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;padding:40px;height:1400px;font:16px sans-serif"><p id="t" style="margin-top:300px">parola dentro una frase</p></body>');
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  const w = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).getBounds());
  await page.screenshot({ path: 'tests/.shots/1715-menu-prima.png' });
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await pausa(1000);
  await page.screenshot({ path: 'tests/.shots/1715-menu-dopo.png' });
  expect(await menuDi(page).locator('.sn-menu').count(), `finestra ${JSON.stringify(w)}`).toBe(0);
});
