// Ridotto l'Aiuto, il cartellino torna sul bordo destro senza aspettare che il mouse si muova.

import { test, expect } from '../../fixtures/electron.mjs';

test('r2 ridotto l\'Aiuto, il cartellino esce dal bordo e non resta a metà pagina', async ({ app, openTab }) => {
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await expect(ed.locator('.pd-cartellino')).toBeVisible({ timeout: 6000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await ed.waitForTimeout(800);
  await ed.mouse.move(500, 300);
  await ed.waitForTimeout(300);
  await ed.locator('.sn-sidebar-collapse').click();
  await ed.waitForTimeout(1500);
  await expect(ed.locator('.pd-cartellino')).toBeVisible();
  await ed.screenshot({ path: 'tests/.shots/verifica-4300-aiuto-ridotto.png' });
  const dalBordo = await ed.evaluate(() => window.innerWidth - document.querySelector('.pd-linguetta').getBoundingClientRect().right);
  expect(dalBordo).toBeLessThan(24);
});
