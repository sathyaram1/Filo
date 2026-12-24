// Esplorazione del giro 2: stampa cosa succede, non asserisce. Si cancella prima della consegna.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif">
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <p><a id="altro" href="https://esempio.it/due">un altro</a></p>
  </body></html>`;

test('menu chiuso con Esc col puntatore vero fermo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+K' } }, { scelta: true }); });
  await Gesti.finestraASchermo(app);
  const p = await Gesti.sulloSchermo(app, page, page, '#altro');
  const premi = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'K', modifiers: ['alt'] });
  });
  const leggi = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const pulisci = () => app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  await pulisci();
  Gesti.clic(p, 50, 3);
  const menu = menuDi(page);
  await expect(menu.icona('share')).toBeVisible();
  await menu.tastiera.press('Escape');
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  await premi();
  await page.waitForTimeout(1000);
  console.log('puntatore vero, dopo Esc:', await leggi(), await shell.locator('#shell-notifs > .shell-notif').allTextContents());
  await pulisci();
  await premi();
  await page.waitForTimeout(1000);
  console.log('di nuovo:', await leggi());
});
