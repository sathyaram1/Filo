// Verifica #892.6, giro 1: la casella del testo di un comando in coda compare quando parte, il testo arriva a lui,
// e lo Stop sotto un comando in coda non ferma quello che gira.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

// Scritto a mano; se Filo chiede un OK lo dà: qui conta la coda, non la domanda.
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

test.skip(process.platform === 'win32', 'la casella del testo al comando esiste solo sulle shell POSIX');

test('un comando in coda: la casella compare quando parte, il testo arriva a lui e lo Stop toglie solo lui', async ({ app }) => {
  const page = await newtabPage(app);
  await lancia(page, '/sleep 4; echo primo-finito-892', 1);
  await lancia(page, '/head -n 1', 2);
  const uscite = page.locator('.dash-term');
  const casella2 = uscite.nth(1).locator('.dash-term-stdin');
  await expect(casella2, 'il secondo è in coda: niente casella').toBeHidden();

  await expect(uscite.nth(0)).toContainText('primo-finito-892', { timeout: 15_000 });
  await expect(casella2, 'partito il secondo, la casella c\'è').toBeVisible({ timeout: 10_000 });
  await casella2.fill('riga-al-secondo-892');
  await casella2.press('Enter');
  await expect(uscite.nth(1).locator('.dash-term-controls')).toHaveCount(0, { timeout: 10_000 });
  const testo1 = await uscite.nth(0).innerText();
  expect(testo1, 'sotto il primo nessuna riga scartata').not.toMatch(/non ha letto/);
  const testo2 = await uscite.nth(1).innerText();
  expect((testo2.match(/riga-al-secondo-892/g) || []).length, 'il secondo l\'ha letta e ristampata').toBeGreaterThanOrEqual(2);
  expect(testo2).not.toMatch(/non ha letto/);

  await lancia(page, '/sleep 3; echo ancora-vivo-892', 3);
  await lancia(page, '/echo mai-892', 4);
  await uscite.nth(3).locator('.dash-term-stop').click();
  await expect(uscite.nth(2)).toContainText('ancora-vivo-892', { timeout: 15_000 });
  await expect(uscite.nth(3)).not.toContainText('mai-892');
  await page.screenshot({ path: 'tests/.shots/892-6-giro1-coda.png' }).catch(() => {});
});
