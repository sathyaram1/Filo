import { test, expect } from '../../fixtures/electron.mjs';

test('sonda: quali azioni lascia il tema chiesto alla chat', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry, theme: 'light',
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall }) => {
      const calls = [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      onDelta && onDelta('Fatto.');
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Fatto.', toolCalls: calls, reasoningDetails: [], finishReason: 'tool_calls' };
    };
  });
  const page = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await page.locator('#input').fill('tema scuro');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(3000);
  const az = await app.evaluate(async () => { await globalThis.SN_IL_FILO.quandoFermo(); return globalThis.SN_IL_FILO.accaduti({ tipi: ['azione'] }); });
  console.log('AZIONI', JSON.stringify(az, null, 1));
});
