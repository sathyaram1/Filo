// Verifica #2556, giro 8: a menu aperto la combinazione scelta dall'utente arriva al sito.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r2 a menu del tasto destro aperto il sito non riceve la combinazione', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J' } }, { scelta: true }); });
  const page = await testServer.openReady(openTab, `<!doctype html><title>S</title><body style="margin:40px"><a id="v" href="https://esempio.it/x">va</a>
    <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push(e.key), true);</script></body>`);
  await page.locator('#v').click({ button: 'right' });
  await expect(menuDi(page).piu).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'J', modifiers: ['alt'] });
  });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.tasti)).toEqual([]);
});
