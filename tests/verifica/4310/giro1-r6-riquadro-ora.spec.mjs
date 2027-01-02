import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome } from './aiuti.mjs';

test('r6: il clic sull\'ora nell\'elenco del «+» apre il suo riquadro vicino a dove si è cliccato', async ({ app }) => {
  const page = await apriHome(app);
  await page.locator('#altroPiu').click();
  const voce = page.locator('#altroFuori [data-id="ora"]');
  const v = await voce.boundingBox();
  await voce.click();
  const b = await page.locator('.dash-sis-box').boundingBox();
  const lontano = Math.max(b.x - (v.x + v.width), v.x - (b.x + b.width), b.y - (v.y + v.height), v.y - (b.y + b.height), 0);
  const griglia = await page.locator('#altro').boundingBox();
  // Accanto alla voce dell'elenco, o accanto all'ora nella griglia: tutte e due vanno bene.
  expect(lontano < 80 || b.x + b.width > griglia.x - 80, `riquadro a ${Math.round(b.x)},${Math.round(b.y)}`).toBe(true);
});
