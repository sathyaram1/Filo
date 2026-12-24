// Verifica #3431 giro 1: il giudice di design aspetta almeno tre minuti qualunque numero ci sia in «Timeout dei giudici»;
// la spiegazione di quell'impostazione deve dirlo, perché oggi promette di valere per ogni giudice.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 «Timeout dei giudici» dice che il giudice di design ha un minimo suo', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest);
  const spiega = page.locator('.mg-auto-block', { has: page.locator('#mgJudgeTimeout') }).locator('.mg-auto-block-desc');
  await expect(spiega).toHaveCount(1);
  expect((await spiega.textContent()).replace(/\s+/g, ' ')).toMatch(/giudice di design/i);
});
