import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';

async function lancia(page, comando, quanti) {
  const input = page.locator('#input');
  await input.fill(comando);
  await input.press('Enter');
  await expect.poll(async () => (await page.locator('.dash-term-cmd').count()) === quanti
    || (await page.locator(CONFIRM_HOST).count()) > 0, { timeout: 10_000 }).toBe(true);
  if ((await page.locator(CONFIRM_HOST).count()) > 0) {
    await page.evaluate(() => window.SN_CONFIRM_UI._test.scrollToEnd());
    await clickConfirm(page, 'ok');
  }
  await expect(page.locator('.dash-term-cmd')).toHaveCount(quanti, { timeout: 10_000 });
}

test('esplora: Stop sul primo, il secondo in coda', async ({ app }) => {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!page; }).toBe(true);
  await expect(page.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  await lancia(page, '/sleep 5; echo primo-892', 1);
  await lancia(page, '/echo secondo-892', 2);
  await page.locator('.dash-term').nth(0).locator('.dash-term-stop').click();
  await page.waitForTimeout(12000);
  console.log('PRIMO:', await page.locator('.dash-term').nth(0).innerText());
  console.log('SECONDO:', await page.locator('.dash-term').nth(1).innerText());
  await page.screenshot({ path: 'tests/.shots/892-6-esplora-stop.png' }).catch(() => {});
});
