// Esplorazione del giro 1 di #1801.4: le porte non coperte dalle prove del ramo.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';

test('editor: 1.879 col punto dell\'utente dà 75,16 €', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const risposta = async ({ attempts, onDelta }) => {
      const text = JSON.stringify({ text: '40 litri a 1,879 € fanno [[calc: 40*1.879 | eur]] €. Fine.', status: 'done' });
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop', text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  });
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, '40 litri di benzina a 1.879 € al litro quanto fanno?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € fanno 75,16 €. Fine.');
});

test('Approfondisci con stile: seconda domanda col punto dell\'utente dà 75,16 €, e la terza resta giusta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      agentStyle: 'Rispondi breve.',
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    const risposte = {
      'e 40 litri a 1.879?': 'A 1,879 € fanno [[calc: 40*1.879 | eur]] €. Fine2.',
      'e in euro?': 'Sono [[calc: 3.459/1.0815 | eur da USD]] €. Fine3.',
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const ultima = [...messages].reverse().find((m) => m.role === 'user');
      const text = risposte[String(ultima.content)] || 'Prima risposta. Fine.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: '$3.459 per gallon', sentence: 'Regular gas averages $3.459 per gallon.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('Prima risposta. Fine.', { timeout: 15_000 });
  await page.fill('.sn-popup-input', 'e 40 litri a 1.879?');
  await page.press('.sn-popup-input', 'Enter');
  await expect(corpo).toContainText('A 1,879 € fanno 75,16 €. Fine2.', { timeout: 15_000 });
  await page.fill('.sn-popup-input', 'e in euro?');
  await page.press('.sn-popup-input', 'Enter');
  await expect(corpo).toContainText('Sono — €. Fine3.', { timeout: 15_000 });
});
