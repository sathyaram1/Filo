// Sonda: non resta nel ramo.
import { test } from '../../fixtures/electron.mjs';
test('sonda larghezza', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>D</title>x');
  await app.evaluate(({ BrowserWindow }, url) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const a = tm.activeId; for (let i = 0; i < 12; i++) tm.openTab(`${url}?n=${i}`, { activate: false }); tm.activate(a); }, page.url());
  await shell.waitForTimeout(3000);
  console.log(await app.evaluate(({ BrowserWindow, screen }) => JSON.stringify([BrowserWindow.getAllWindows().find((w) => w._filoTabs).getBounds(), screen.getPrimaryDisplay().bounds, screen.getPrimaryDisplay().scaleFactor])));
  console.log(await shell.evaluate(() => JSON.stringify([innerWidth, ...[...document.querySelectorAll('.tab')].slice(-2).map((t) => [t.getBoundingClientRect().width, getComputedStyle(t.querySelector('.close')).display])])));
});
