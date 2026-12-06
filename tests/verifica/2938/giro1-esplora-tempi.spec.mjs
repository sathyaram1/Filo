// Esplorazione: quanto passa fra Invio nell'Aiuto e la chiamata al modello, alla prima e alla seconda domanda.
import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const SITO = '<!doctype html><title>Sito</title><body style="margin:0;padding:40px;font:16px sans-serif"><h1>Un sito</h1><p>Testo.</p></body>';

test('tempi fra Invio e chiamata', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__aiuto = { chiamate: 0, rilascia: null, alle: [] };
    const risponde = async ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: 'ok' };
      globalThis.__aiuto.chiamate += 1;
      globalThis.__aiuto.alle.push(Date.now());
      await new Promise((r) => { globalThis.__aiuto.rilascia = r; });
      return { ...base, text: JSON.stringify({ text: 'Risposta.', status: 'done' }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  });
  const page = await testServer.openReady(openTab, SITO);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#nav .ico[data-id="help"]').click();
  const strato = await paginaDellAiuto(app, page);
  await expect(strato.locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  await comandaBarra(app, 'chiudi');
  const tempi = [];
  for (const [i, testo] of ['prima domanda', 'seconda domanda', 'terza'].entries()) {
    const ta = strato.locator('.sn-sidebar textarea');
    await ta.click();
    await ta.fill(testo);
    const t0 = await app.evaluate(() => Date.now());
    await strato.keyboard.press('Enter');
    await expect.poll(() => app.evaluate(() => globalThis.__aiuto.chiamate), { timeout: 8_000 }).toBe(i + 1);
    const t1 = await app.evaluate(() => globalThis.__aiuto.alle.at(-1));
    tempi.push(t1 - t0);
    await app.evaluate(() => { const r = globalThis.__aiuto.rilascia; globalThis.__aiuto.rilascia = null; r(); });
    await expect(strato.locator('.sn-sidebar-msg-assistant')).toHaveCount(i + 1, { timeout: 8_000 });
  }
  console.log('TEMPI_MS', JSON.stringify(tempi));
});
