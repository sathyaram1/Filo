// Verifica #1698 giro 1, rilievo 4: coi predefiniti accesi il campo della chiave dice di quale servizio è.

import { test, expect } from '../../fixtures/electron.mjs';

test('r4 coi predefiniti accesi il campo della chiave OpenRouter si chiama col suo servizio', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true }));
  const page = await openTab('filo://options/options.html');
  await expect(page.locator('#apiKey')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('label[for="apiKey"]')).toContainText('OpenRouter');
});
