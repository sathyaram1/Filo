import { test } from './fixtures/electron.mjs';
import { captureCompositeElectron } from './agent/driver.mjs';

const premi = (app, k, modifiers = []) => app.evaluate(({ BrowserWindow }, x) => {
  const w = BrowserWindow.getAllWindows().find((y) => y._filoTabs);
  const tm = w._filoTabs;
  w.focus();
  const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
  wc.focus();
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: x.k, modifiers: x.modifiers });
}, { k, modifiers });

for (const tema of ['light', 'dark']) {
  test(`foto ${tema}`, async ({ app, shell, openTab, testServer }) => {
    await shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { theme: t } }), tema);
    const page = await openTab(`${testServer.html('<title>Giornale</title><body style="font:16px sans-serif;margin:0"><h1 style="background:#246;color:#fff;margin:0;padding:24px">Il giornale di prova</h1><p style="padding:0 24px">Un articolo qualunque con un po\' di testo.</p>')}?articolo=12&pagina=3`);
    await page.waitForSelector('h1');
    await page.waitForTimeout(800);
    await captureCompositeElectron(app, `tests/.shots/confronto-${tema}-prima-del-tasto.png`);
    await premi(app, 'L', ['control']);
    await page.waitForTimeout(2500);
    await captureCompositeElectron(app, `tests/.shots/confronto-${tema}-dopo-il-tasto.png`);
  });
}
