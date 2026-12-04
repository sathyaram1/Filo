// Verifica #1810, giro 2: la sezione Pagine visitate di Sicurezza, chiara e scura, per il confronto con main.

import { test, expect } from '../../fixtures/electron.mjs';

for (const tema of ['light', 'dark']) {
  test(`sezione pagine visitate, tema ${tema}`, async ({ openTab, shell }) => {
    await shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { theme: t } }), tema);
    const page = await openTab('filo://security/security.html');
    await expect(page.locator('#sec-visite-oggi')).not.toHaveText('');
    await page.locator('#sec-visite').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `tests/.shots/1810-g2-sicurezza-${tema}.png` });
  });
}
