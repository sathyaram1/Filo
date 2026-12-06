// Verifica di #1715, giro 3, rilievo 1 (seconda porta): su una pagina riscritta e occupata due Esc ravvicinati diventano uno.

import { test, expect } from '../../fixtures/electron.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTA = "window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { window.__esc = (window.__esc||0)+1; e.stopImmediatePropagation(); e.preventDefault(); } }, true);";
const esc = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
});

test('r2 pagina riscritta e occupata, due Esc a un decimo di secondo: arrivano al sito tutti e due', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<!doctype html><html><body><p>prima</p><script>
    setTimeout(() => {
      document.open();
      document.write('<!doctype html><html><body style="margin:0;height:1200px"><p id="t">parola dentro una frase riscritta</p></body></html>');
      document.close();
      ${CONTA}
    }, 300);
  </script></body></html>`));
  await page.waitForFunction(() => !!document.getElementById('t'), null, { timeout: 8000 });
  await pausa(800);
  await page.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 700) { /* pagina occupata */ } }, 0); });
  await esc(app);
  await pausa(120);
  await esc(app);
  await pausa(2000);
  expect(await page.evaluate(() => window.__esc || 0)).toBe(2);
});
