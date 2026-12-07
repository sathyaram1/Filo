// Verifica #1801.2 giro 2, rilievo 2: coi cambi di ieri e la fonte che non risponde, una valuta che non è fra i
// cambi (il dong) la chat la converte col tasso trovato sul web, come le chiedono le istruzioni: quel conto non usa
// nessun cambio non aggiornato e non va chiamato stima.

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

const RISPOSTA = 'Al cambio di oggi trovato sul web 2.500.000 dong sono [[calc: 2500000/30500 | eur da VND]] €. Fine.';

test('r2 coi cambi di ieri il dong convertito col tasso di oggi trovato sul web non si dichiara stima', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async (_e, text) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    await globalThis.chrome.storage.local.set({ sn_fx_rates: {
      base: 'EUR', date: '2026-12-06',
      rates: { INR: 92.41, USD: 1.0815, CZK: 24.32 },
      fetchedAt: Date.now() - 25 * 60 * 60 * 1000,
      req: 'https://api.frankfurter.dev/v1/latest?base=EUR',
    } });
    const vera = globalThis.fetch;
    globalThis.fetch = (url, o) => (String(url).includes('frankfurter')
      ? Promise.reject(new Error('rete bloccata')) : vera(url, o));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, RISPOSTA);
  await page.locator('#input').fill('quanto fanno 2.500.000 dong in euro?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('2.500.000 dong sono 81,97 €. Fine.');
  await expect(bolla).not.toContainText('stima');
});
