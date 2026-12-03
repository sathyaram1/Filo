// Verifica #1719 giro 2: esplorazione (foto della Home con un avviso e della conferma a schermo intero).

import { test, expect } from '../../fixtures/electron.mjs';
import { captureComposite } from '../../agent/driver.mjs';

async function home(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
  return page;
}

for (const [W, H] of [[1280, 840], [960, 760], [1093, 560]]) {
  test(`foto Home ${W}x${H} con un avviso`, async ({ app, shell, avvisi }) => {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, h), [W, H]);
    const page = await home(app);
    await page.locator('#input').fill('una domanda abbastanza lunga da arrivare fino in fondo alla riga per scrivere della home');
    await shell.evaluate(() => window.filoNotify('Scaricato: Fattura_Energia_Elettrica_settembre_2026.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }, { label: 'Apri cartella', onClick: () => {} }] }));
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
    await page.waitForTimeout(1200);
    await captureComposite(app, `tests/.shots/giro2-home-${W}x${H}.png`);
  });
}

test('foto conferma a schermo intero', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Video</title></head><body style="margin:0"><div id="stage" style="width:480px;height:320px;background:#000"></div></body></html>');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript('document.getElementById("stage").requestFullscreen().catch(()=>{}); true', true);
  });
  await page.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 8000 });
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    globalThis.__filoShortcuts.dispatch('save-for-later', win);
  });
  await expect(page.locator('.sn-save-confirm')).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/giro2-schermo-intero.png' });
});
