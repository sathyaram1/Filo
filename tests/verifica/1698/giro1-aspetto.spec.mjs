// Verifica #1698 giro 1: la pagina Modelli coi predefiniti accesi, tema chiaro e scuro, per il confronto con main.

import { test, expect } from '../../fixtures/electron.mjs';

const OPTIONS_URL = 'filo://options/options.html';

for (const theme of ['light', 'dark']) {
  test(`pagina Modelli coi predefiniti accesi, tema ${theme}`, async ({ app, openTab }) => {
    await app.evaluate(async (_e, t) => globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: true, theme: t, modelliScelti: { filo_chat: 'gemma', translate_selection: 'deepseek' },
    }), theme);
    const page = await openTab(OPTIONS_URL);
    await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `tests/.shots/verifica-1698-modelli-${theme}.png`, fullPage: true });
  });
}
