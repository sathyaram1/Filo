// Verifica #1719 giro 1, rilievo 2: col <video> o un <iframe> a schermo intero la conferma di «Salva per dopo» si vede ma
// non risponde al clic: il clic va al video sotto.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';

const altS = (app) => premi(app, 'tab', 'S', ['alt']);

async function aSchermoIntero(app, page, id) {
  await app.evaluate(({ BrowserWindow }, x) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(x)}).requestFullscreen().catch(()=>{}); true`, true);
  }, id);
  await page.waitForFunction((x) => document.fullscreenElement?.id === x, id, { timeout: 8000 });
}

async function confermaCliccabile(app, page) {
  const pill = page.locator('.sn-save-confirm');
  await expect(pill, 'la conferma non è comparsa').toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(600);
  const sopra = await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!s && (s === el || el.contains(s));
  });
  expect(sopra, 'al centro della conferma il clic va all\'elemento a schermo intero').toBe(true);
  const r = await pill.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await expect.poll(() => app.windows().some((w) => { try { return /highlight=/.test(w.url()); } catch (_) { return false; } }),
    { timeout: 8000, message: 'il clic sulla conferma non apre la lista' }).toBe(true);
}

test('r2 col <video> a schermo intero (tasto del lettore) la conferma di Alt+S risponde al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Video</title></head><body style="margin:0"><video id="v" controls width="320" height="180" style="background:#111"></video></body></html>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'v');
  await altS(app);
  await confermaCliccabile(app, page);
});

test('r2 con un <iframe> a schermo intero (video incorporato) la conferma di Alt+S risponde al clic', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#000"></body></html>');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Incorporato</title></head><body style="margin:0"><iframe id="f" src="${dentro}" allowfullscreen width="480" height="270"></iframe></body></html>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'f');
  await altS(app);
  await confermaCliccabile(app, page);
});
