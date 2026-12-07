// Verifica #1801.2 giro 2, rilievo 1: nella chat della home i numeri con tre decimali che i modelli veri scrivono
// nel conto (il prezzo della benzina copiato dalla domanda, il miglio nautico, le calorie) danno un trattino.
// Il testo del modello finto è quello che hanno scritto DeepSeek V4 Flash e Qwen3 235B col prompt del ramo.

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

const RISPOSTA = '40 litri a 1,879 € al litro fanno [[calc: 40*1.879]] €; 12 miglia nautiche sono [[calc: 12*1.852]] km; '
  + '250 kcal sono [[calc: 250*4.184]] kJ. Fine.';

test('r1 nella chat della home benzina a 1,879 €, miglia nautiche e calorie danno il risultato, non un trattino', async ({ app, shell }) => {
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
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, RISPOSTA);
  await page.locator('#input').fill('40 litri di benzina a 1,879 € al litro quanto fanno? e 12 miglia nautiche in km, 250 kcal in kJ?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € al litro fanno 75,16 €; 12 miglia nautiche sono 22,224 km; 250 kcal sono 1046 kJ. Fine.');
});
