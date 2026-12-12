// Verifica #2970 giro 1, rilievo 2: in Gestione il trattino vuol dire «mai assegnata»; lo 0 scelto dall'owner non deve
// dirsi col trattino nemmeno nel titolo dei pallini.

import { test, expect } from '../../fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';
const ieri = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
const fb = (over) => Object.assign({ seq: 1, subSeq: 0, name: 'titolo', text: 'testo', status: 'aligned', statusPublic: 'open', createdAt: ieri, images: [] }, over);

test('r2 lo 0 scelto si legge 0, non col trattino della priorità mai assegnata', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_FEEDBACK_THREAD);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); },
    [fb({ _id: 'mai', seq: 2617 }), fb({ _id: 'zero', seq: 2618, priority: 0, priorityManual: true })]);
  await page.evaluate(() => window.__mgTest.setTab('inbox'));

  const mai = page.locator('.mg-item[data-id="mai"] .mg-priority');
  const zero = page.locator('.mg-item[data-id="zero"] .mg-priority');
  await expect(mai).toHaveAttribute('title', /mai assegnata/);
  const titoloZero = await zero.getAttribute('title');
  expect(titoloZero, 'il titolo dello 0 scelto').not.toMatch(/[—–-]\s*$/);
  expect(titoloZero).toMatch(/Priorità: 0/);
});
