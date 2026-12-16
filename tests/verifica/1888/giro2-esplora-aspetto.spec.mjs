// Verifica #1888 giro 2, esplorazione: elenco e dettaglio della Cronologia AI in tema chiaro e scuro, con testi insoliti.

import { test, expect } from '../../fixtures/electron.mjs';

test('aspetto di elenco e dettaglio, chiaro e scuro', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const H = globalThis.SN_HISTORY;
    await H.append({ action: 'translate_selection', model: 'm', input: { selection: '<b>grassetto</b> 🙂' }, output: '<img src=x onerror="window.__xss=1"> bold', costEur: 0 });
    await H.append({ action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'anacoluto', sentence: `Nel capitolo terzo ${'la valle si apre lenta, '.repeat(30)}e qui compare anacoluto, che non conosco.`, conversazione: 'conv-aspetto-1888' }, output: 'Un anacoluto è una frase che cambia costruzione a metà.', costEur: 0.0012, conversazione: 'conv-aspetto-1888' });
    await H.append({ action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'anacoluto', sentence: 'x', turniDopo: [{ role: 'user', content: 'Mi fai un esempio?' }] }, output: 'Io, la mia casa, non la vendo.', costEur: 0.0008, conversazione: 'conv-aspetto-1888' });
  });
  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item')).toHaveCount(3, { timeout: 20_000 });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await page.reload();
    await expect(page.locator('.sn-history-item')).toHaveCount(3, { timeout: 20_000 });
    await page.locator('.sn-history-item').nth(1).hover();
    await page.screenshot({ path: `tests/.shots/giro2-1888-elenco-${tema}.png` });
    await page.locator('.sn-history-item', { hasText: 'Io, la mia casa' }).locator('.sn-history-output').click();
    const d = page.locator('#dettaglio');
    if (await d.count()) {
      await expect(d.locator('.sn-history-turno').first()).toBeVisible({ timeout: 5000 }).catch(() => {});
      await page.screenshot({ path: `tests/.shots/giro2-1888-dettaglio-${tema}.png` });
      await page.keyboard.press('Escape');
      await page.locator('.sn-history-item', { hasText: 'bold' }).locator('.sn-history-meta').click();
      await page.waitForTimeout(800);
      await page.screenshot({ path: `tests/.shots/giro2-1888-dettaglio-html-${tema}.png` });
      expect(await page.evaluate(() => window.__xss || 0)).toBe(0);
      await page.keyboard.press('Escape');
    }
  }
});
