// Esplorazione del giro 1 di #2506: le schermate di Automazioni (classi e modelli per fase), sul ramo e su main.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

test('schermate di Automazioni', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0 } });
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await page.waitForTimeout(1500);
  await page.setViewportSize({ width: 1300, height: 900 }).catch(() => {});
  const ramo = (await page.locator('#mgClassiBlock').count()) ? 'ramo' : 'main';
  if (ramo === 'ramo') await page.locator('#mgClassiBlock').screenshot({ path: `tests/.shots/2506-esplora-classi-${ramo}.png` });
  await page.locator('#mgRoleModelsBlock').screenshot({ path: `tests/.shots/2506-esplora-modelli-${ramo}.png` });
  await page.screenshot({ path: `tests/.shots/2506-esplora-pagina-${ramo}.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  if (ramo === 'ramo') await page.locator('#mgClassiBlock').screenshot({ path: `tests/.shots/2506-esplora-classi-${ramo}-scuro.png` });
  await page.locator('#mgRoleModelsBlock').screenshot({ path: `tests/.shots/2506-esplora-modelli-${ramo}-scuro.png` });
  expect(true).toBe(true);
});
