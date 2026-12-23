import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

test('piu che si muove', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.locator('.dash-altro-app[data-id="impostazioni"]').dragTo(page.locator('#altroPiu'));
  await page.waitForTimeout(800);
  const tracce = await page.evaluate(async () => {
    const dove = () => { const r = document.getElementById('altroPiu').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; };
    const out = [['prima', ...dove()]];
    document.getElementById('altroPiu').click();
    const t0 = performance.now();
    while (performance.now() - t0 < 1200) {
      const p = dove();
      const u = out[out.length - 1];
      if (u[1] !== p[0] || u[2] !== p[1]) out.push([Math.round(performance.now() - t0), ...p]);
      await new Promise((r) => requestAnimationFrame(r));
    }
    const celle = [...document.querySelectorAll('.dash-altro-griglia.vista .dash-altro-app')].map((n) => { const r = n.getBoundingClientRect(); return [n.dataset.id, Math.round(r.left), Math.round(r.top), Math.round(r.height)]; });
    return { out, celle, h: innerHeight };
  });
  console.log('PIU', JSON.stringify(tracce));
});
