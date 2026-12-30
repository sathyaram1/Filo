// #496 — Le statistiche dei feedback in Gestione le vede solo chi gestisce i feedback. I conti: tests/unit/feedbackStats.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

test('#496 — chi non gestisce i feedback non vede i numeri, e la pagina lo dice; arrivato l\'accesso li vede', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(false));
  await apriScheda(page, 'fbstats');
  await page.evaluate(() => window.__mgTest.loadFsData());
  await expect(page.locator('#mgFsDenied')).toBeVisible();
  await expect(page.locator('#mgFsBody')).toBeHidden();

  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate((quando) => window.__mgTest.setFsData({
    feedbacks: [{ _id: 'fs-1', seq: 1, subSeq: 0, clientId: 'tester@example.com', createdAt: quando, status: 'todo', text: 'testo', name: 'titolo', images: [] }],
    workerLog: [],
  }), new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  await expect(page.locator('#mgFsDenied')).toBeHidden();
  await expect(page.locator('[data-fs-id="ricevuti"] .mg-tile-n')).toHaveText('1');
});
