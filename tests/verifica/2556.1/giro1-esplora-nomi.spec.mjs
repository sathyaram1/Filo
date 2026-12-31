import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = resolve('tests/.shots/v');
mkdirSync(SHOTS, { recursive: true });
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const destra = (page) => page.locator('#tieni .dash-carta').evaluateAll((els) => els.map((n) => n.dataset.chiave).join(','));
const premi = (app, keyCode, modifiers) => app.evaluate(({ BrowserWindow }, o) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  wc.focus();
  wc.sendInputEvent({ type: 'keyDown', ...o }); wc.sendInputEvent({ type: 'keyUp', ...o });
}, { keyCode, modifiers });

test('nomi nel menu', async ({ app }) => {
  test.setTimeout(120_000);
  await homeIntera(app);
  const page = await home(app); await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  const menu = menuDi(page);
  const guarda = async (q) => {
    await page.locator('#altroPiu').click({ button: 'right' });
    await expect(menu.principale).toBeVisible();
    const n = await menu.locator('.sn-menu-row-btn').count();
    for (let i = 0; i < n; i++) {
      const b = menu.locator('.sn-menu-row-btn').nth(i);
      if (!(await b.isVisible())) continue;
      await b.hover(); await page.waitForTimeout(200);
      console.log(q, i, '| nome:', JSON.stringify(await menu.nome.innerText()), '| title:', await b.getAttribute('title'), '| aria:', await b.getAttribute('aria-label'), '| verbo', await b.getAttribute('data-sn-verbo'));
      await menu.superficie.screenshot({ path: join(SHOTS, `nomi-${q}-${i}.png`) });
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  };
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await page.waitForTimeout(400);
  await guarda('mia');
  const mia = await destra(page);
  const voce = menu.locator('.sn-menu-row-btn[aria-label^="Disposizione di partenza"], .sn-menu-row-btn[aria-label^="Rimetti le carte"]').first();
  await page.locator('#altroPiu').click({ button: 'right' });
  await voce.click({ button: 'right' }); await page.waitForTimeout(300);
  console.log('tasto destro sulla voce:', (await menu.sottomenu.innerText()).replace(/\n+/g, ' | '));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  // combinazione data a "back"
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { back: 'Alt+J', putBack: 'Alt+U' } }, { scelta: true }); });
  console.log('salvate', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).combinazioni)));
  await page.locator('#altroPiu').hover();
  await premi(app, 'J', ['alt']); await page.waitForTimeout(800);
  console.log('Alt+J (Torna) sul +: destra', await destra(page), 'era', mia, page.url());
  await page.locator('#dashFlash').getByText('Annulla').click({ timeout: 1500 }).catch(() => console.log('nessun annulla'));
  await page.waitForTimeout(500);
  await page.locator('#altroPiu').click({ button: 'right' }); await voce.click(); await page.waitForTimeout(400);
  await guarda('azzerata');
  await page.locator('#tieni .dash-carta[data-chiave="mazzi"] .dash-carta-togli').click({ force: true });
  await page.waitForTimeout(400);
  await guarda('mezzo');
  const t0 = Date.now(); await page.mouse.move(600, 300); await page.mouse.move(610, 310);
  await page.locator('#altroPiu').click({ button: 'right' }); await voce.click();
  const t1 = Date.now(); await page.mouse.move(600, 300); await page.mouse.move(610, 330);
  while (await page.locator('#dashFlash.vista').count() && Date.now() - t1 < 40000) await page.waitForTimeout(200);
  console.log('avviso', Date.now() - t1);
});
