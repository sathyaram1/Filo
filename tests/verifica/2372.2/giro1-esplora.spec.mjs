// Esplorazione (si cancella): il «+» trascinato piano col mouse sulla ricerca.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ordine = (page) => page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"]').evaluateAll((ns) => ns.map((n) => n.dataset.id).join());
for (const [passi, attesa] of [[1, 0], [1, 1500], [12, 1500], [40, 1500]]) {
  test(`trascina passi ${passi} attesa ${attesa}`, async ({ app }) => {
    await homeIntera(app);
    const page = await home(app);
    await page.reload();
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    const t = (id) => page.locator(`#altro .dash-altro-app[data-tasto="1"][data-id="${id}"]`);
    await t('impostazioni').dragTo(page.locator('#altroPiu'));
    await expect.poll(() => ordine(page)).toBe('cerca,perDopo,scaricamenti,cronologia,bacheca,profilo');
    await page.locator('#altroPiu').click();
    await expect(page.locator('#altroFuori')).toBeVisible();
    await page.waitForTimeout(attesa);
    await page.evaluate(() => { window.__d = []; for (const ev of ['mousedown', 'dragstart']) document.addEventListener(ev, (e) => window.__d.push(`${ev}:${e.target.dataset?.id || e.target.closest?.('button')?.id || e.target.nodeName}@${e.clientX},${e.clientY}`), true); });
    const a = await page.locator('#altroPiu').boundingBox();
    const b = await t('cerca').boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: passi });
    await page.mouse.move(b.x + b.width / 2 + 1, b.y + b.height / 2);
    await page.mouse.up();
    await page.waitForTimeout(300);
    console.log('PRESO', passi, attesa, await ordine(page), await page.evaluate(() => JSON.stringify(window.__d)), JSON.stringify(a));
  });
}
