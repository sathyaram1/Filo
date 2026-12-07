// Verifica #1801.2, giro 1, rilievo 1: coi cambi veri di ieri e la fonte che non risponde, un conto che non usa
// nessun cambio non si dichiara stima, e una conversione vera sì, anche col tasso tondo.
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

test('r1 coi cambi di ieri le rate, un conto in dollari e i fiorini a 400 hanno la nota giusta', async ({ app, shell }) => {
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
    // I cambi veri salvati ieri, come li lascia l'ultima richiesta andata a buon fine; oggi la fonte non risponde.
    await globalThis.chrome.storage.local.set({ sn_fx_rates: {
      base: 'EUR', date: '2026-12-06',
      rates: { NOK: 11.72, CZK: 24.32, HUF: 400.02, INR: 92.41, USD: 1.08 },
      fetchedAt: Date.now() - 25 * 60 * 60 * 1000,
      req: 'https://api.frankfurter.dev/v1/latest?base=EUR',
    } });
    const vera = globalThis.fetch;
    globalThis.fetch = (url, o) => (String(url).includes('frankfurter')
      ? Promise.reject(new Error('rete bloccata')) : vera(url, o));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = 'Le 12 rate da 1200 € fanno [[calc: 1200/12 | eur]] € al mese; 12 dollari per 3 fanno [[calc: 12*3 | valuta]] USD; 80000 fiorini sono [[calc: 80000/400 | eur]] €. Fine.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.locator('#input').fill('quanto fa al mese 1200 euro in 12 rate?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('fanno 100,00 € al mese; 12 dollari per 3 fanno 36,00 USD; 80000 fiorini sono 200,00 € (stima, cambio non aggiornato). Fine.');
});
