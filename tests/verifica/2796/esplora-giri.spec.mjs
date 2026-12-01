// Esplorazione del giro 1 di #2796: quanti giri e quanto tempo prende il modello finto che ripete la conferma.
import { test, expect } from '../../fixtures/electron.mjs';

test('esplora: modello che ripete la conferma', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let chat;
  for (let i = 0; i < 100 && !chat; i++) {
    chat = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (!chat) await new Promise((r) => setTimeout(r, 100));
  }
  await chat.waitForLoadState('domcontentloaded');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__t = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall }) => {
      globalThis.__t.push(Date.now());
      const calls = [{ id: `a${globalThis.__t.length}`, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) }];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      try { onDelta && onDelta('Ti chiedo conferma.'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Ti chiedo conferma.', toolCalls: calls, reasoningDetails: [], finishReason: 'tool_calls' };
    };
  });
  await chat.bringToFront();
  const t0 = Date.now();
  await chat.locator('#input').fill('non aggiornarti da solo');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ti chiedo conferma.' })).toBeVisible({ timeout: 90_000 });
  const t = await app.evaluate(() => globalThis.__t);
  const testo = await chat.locator('.dash-bubble-filo').last().innerText();
  console.log('ESPLORA giri', t.length, 'bolla dopo ms', Date.now() - t0, 'intervalli', t.map((x, i) => (i ? x - t[i - 1] : x - t0)).join(','));
  console.log('ESPLORA bolla', JSON.stringify(testo));
});
