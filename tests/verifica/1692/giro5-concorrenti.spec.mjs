// Esplorazione del giro 5 di #1692: due turni insieme da due schede home.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

async function davanti(shell, page, i) {
  await shell.evaluate(async (k) => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.filter((x) => String(x.url).startsWith('filo://newtab'))[k];
    await window.filoShell.tabs.activate(t.id);
  }, i);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('mentre A aspetta la risposta B scrive: le due risposte si vedono in tutte e due', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.', ritardoMs: 4000 }, { text: 'Anche i delfini.' }]);
  await davanti(shell, a, 0);
  await chiedi(a, 'come cacciano le orche?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chiedi(a, 'e le balene?');
  await davanti(shell, b, 1);
  await chiedi(b, 'e i delfini?');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 15_000 });
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 15_000 });
  const testi = (p) => p.locator('#bubbles .dash-bubble-user, #bubbles .dash-bubble-filo').allInnerTexts();
  await expect.poll(async () => (await testi(b)).some((t) => t.includes('Le balene filtrano')), { timeout: 10_000 }).toBe(true);
  await davanti(shell, a, 0);
  await expect.poll(async () => (await testi(a)).some((t) => t.includes('Anche i delfini')), { timeout: 10_000 }).toBe(true);
  await ripristina(app);
});
