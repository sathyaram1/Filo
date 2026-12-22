// Esplorazione (si cancella): quante volte il «+» trascinato sulla ricerca sposta un altro tasto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ordine = (page) => page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"]').evaluateAll((ns) => ns.map((n) => n.dataset.id).join());
for (let i = 0; i < 8; i++) {
  test(`trascina ${i}`, async ({ app }) => {
    await homeIntera(app);
    const page = await home(app);
    await page.reload();
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    const t = (id) => page.locator(`#altro .dash-altro-app[data-tasto="1"][data-id="${id}"]`);
    await t('impostazioni').dragTo(page.locator('#altroPiu'));
    await expect.poll(() => ordine(page)).toBe('cerca,perDopo,scaricamenti,cronologia,bacheca,profilo');
    await page.locator('#altroPiu').click();
    await expect(page.locator('#altroFuori')).toBeVisible();
    await page.evaluate(() => { window.__d = []; document.addEventListener('dragstart', (e) => window.__d.push(String(e.target.outerHTML || e.target.nodeName).slice(0, 120)), true); });
    await page.locator('#altroPiu').dragTo(t('cerca'));
    console.log('PRESO', i, await ordine(page), await page.evaluate(() => JSON.stringify(window.__d)));
    expect(await ordine(page)).toBe('cerca,perDopo,scaricamenti,cronologia,bacheca,profilo');
  });
}
