// #1821 giro 1, r4 (#1310.1): col limite di spesa del mese già finito (per esempio dopo un riavvio di Filo, o speso
// dalla chat) la pagina Sicurezza deve dire che il giudizio AI è fermo, anche se in questa sessione nessun sito dubbio
// l'ha ancora fatto partire.

import { test, expect } from '../../fixtures/electron.mjs';

test('r4 limite del mese già finito, nessun sito dubbio aperto da quando Filo è partito: la pagina Sicurezza dice che il giudizio AI è fermo', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    // Il limite conta la chiave propria: qui l'utente ha la sua.
    if (globalThis.SN_WALLET_MAIN) globalThis.SN_WALLET_MAIN.keySource = async () => 'own';
    await globalThis.SN_STORAGE.updateSettings({ monthlyLimitEur: 1 });
    await globalThis.SN_COSTS.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 3, keySource: 'own' }, usdToEur: 1 });
  });
  expect(await app.evaluate(async () => globalThis.SN_COSTS.isOverLimit(1))).toBe(true);
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse-llm', { timeout: 8000 });
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeVisible({ timeout: 5000 });
});
