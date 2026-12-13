// Esplorazione del giro 3: Automazioni intera, chiaro e scuro, con le classi e i modelli per fase.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

test('automazioni intera', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0 } });
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_CONSEGNA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgClassi .mg-role-name')).toHaveCount(3);
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await page.locator('#mgClassiBlock').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/2506-g3-classi-chiaro.png' });
  await page.locator('#mgRoleModelsBlock').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/2506-g3-modelli-chiaro.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('#mgClassiBlock').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/2506-g3-classi-scuro.png' });
  const testi = await page.locator('#mgClassi .mg-role-stima').allTextContents();
  const fasi = await page.locator('#mgRoleModelsBlock .mg-role-stima').allTextContents();
  console.log('STIME CLASSI', JSON.stringify(testi));
  console.log('STIME FASI', JSON.stringify(fasi));
});
