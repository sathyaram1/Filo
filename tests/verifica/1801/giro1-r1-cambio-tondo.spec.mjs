// Verifica #1801.1 giro 1, rilievo 1: coi cambi veri di un altro giorno (la cache vecchia, non la tabella di riserva)
// un tasso che si accorcia a un numero tondo fa sembrare conversione un conto in euro qualunque.

import { test, expect } from '../../fixtures/electron.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('r1 coi cambi di ieri un conto in euro che non usa cambi non si dichiara stima, anche se un tasso è tondo', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    // I cambi della BCE salvati ieri: la fonte oggi non risponde, e la cache si riusa come stima.
    globalThis.SN_FX.get = async () => ({
      base: 'EUR', date: '2026-12-01', rates: { INR: 92.41, ISK: 150.04, HUF: 400.02 }, stale: true,
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = 'La cena da 150 € divisa in quattro fa [[calc: 150/4 | eur]] € a testa, due notti a 400 € fanno [[calc: 400*2 | eur]] €.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.locator('#input').fill('dividiamo la cena da 150 euro in quattro');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'a testa' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('fa 37,50 € a testa, due notti a 400 € fanno 800,00 €.');
  await expect(bolla).not.toContainText('cambio non aggiornato');
});
