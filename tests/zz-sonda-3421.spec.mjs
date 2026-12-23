import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

for (const foto of [false, true]) test(`piu trascinato, foto ${foto}`, async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  const ordine = () => page.evaluate(() => [...document.querySelectorAll('.dash-altro-griglia.vista .dash-altro-app')].map((n) => { const r = n.getBoundingClientRect(); return `${n.dataset.id || n.id || n.className} ${Math.round(r.left)},${Math.round(r.top)}`; }).join(' | '));
  await page.locator('.dash-altro-app[data-id="impostazioni"]').dragTo(page.locator('#altroPiu'));
  await expect(page.locator('#altroPiu')).toHaveText(/1/);
  await page.evaluate(() => {
    window.__ev = [];
    const t0 = performance.now();
    for (const t of ['mousedown', 'mouseup', 'click', 'dragstart', 'dragend', 'drop', 'scroll']) {
      document.addEventListener(t, (e) => {
        const c = e.target.closest && e.target.closest('.dash-altro-app, .dash-altro-cella');
        window.__ev.push(`${Math.round(performance.now() - t0)} ${t} ${Math.round(e.clientX || 0)},${Math.round(e.clientY || 0)} ${c ? c.dataset.id || c.id || c.className : e.target.className || e.target.nodeName}`);
      }, true);
    }
  });
  console.log('PRIMA', await ordine());
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  if (foto) await page.screenshot({ path: 'tests/.shots/zz.png' });
  await page.locator('#altroPiu').dragTo(page.locator('.dash-altro-app[data-id="cerca"]'));
  console.log('DOPO', await ordine());
  console.log('EV', JSON.stringify(await page.evaluate(() => window.__ev)));
});
