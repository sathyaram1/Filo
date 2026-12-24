// #3436 giro 2 — un foglio con la sola immagine non è bianco: una bozza dalla home non lo sostituisce.

import { test, expect } from '../../fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const testi = (app) => app.evaluate(async (_e, k) => JSON.stringify(((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => f.content)), CHIAVE);

test('r2 foglio con la sola immagine, poi una bozza dalla home: l\'immagine resta', async ({ app, openTab }) => {
  let h = null;
  await expect.poll(() => { h = app.windows().find((x) => x.url().startsWith('filo://newtab') && !x.url().includes('incognito')); return !!h; }, { timeout: 15000 }).toBe(true);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1200);
  await page.click('#doc');
  await page.evaluate((src) => {
    const d = document.getElementById('doc');
    d.innerHTML = `<p><img src="${src}"></p>`;
    d.dispatchEvent(new Event('input', { bubbles: true }));
  }, IMG);
  await page.keyboard.press('Control+s');
  await expect.poll(() => testi(app)).toContain('image');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    win._filoTabs.activate(win._filoTabs.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
  });
  await h.fill('#input', 'Caro condominio,');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => testi(app), { timeout: 10000 }).toContain('Caro condominio');
  await page.waitForTimeout(500);
  expect(await testi(app)).toContain('image');
});
