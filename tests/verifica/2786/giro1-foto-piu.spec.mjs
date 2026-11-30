// Verifica #2786 giro 1 (esplorazione): il «+» aperto, fotografato, con la posizione del Profilo e della X.
import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('il «+» aperto: cosa si vede', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, '2786-piu-aperto.png') });
  const box = (s) => page.locator(s).first().boundingBox().catch(() => null);
  const info = {
    pannello: await box('#altroFuori'),
    profilo: await box('#altroFuori .dash-altro-app[data-id="profilo"]'),
    x: await box('#altroFuori .dash-pannello-x'),
    colonna: await box('#right'),
    scroll: await page.locator('#right').evaluate((r) => ({ top: r.scrollTop, h: r.scrollHeight, c: r.clientHeight })),
  };
  console.log('INFO', JSON.stringify(info));
  await page.locator('#altroFuori .dash-altro-app[data-id="profilo"]').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: join(SHOTS, '2786-piu-aperto-scorso.png') });
});
