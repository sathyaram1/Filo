// Esplorazione: l'Aiuto della pagina e la chat dell'editor coi cambi di riserva.

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';

async function aiutoRiserva(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-01-01', rates: { INR: 92.4, USD: 1.0815 }, stale: true });
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{}' };
      const text = JSON.stringify({
        text: 'Tre tè da 12,50 € fanno [[calc: 3*12.5 | eur]] €; 3000 rupie sono [[calc: 3000/92.4 | eur]] €. Fine.',
        status: 'done',
      });
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  });
}

const ATTESO = 'Tre tè da 12,50 € fanno 37,50 €; 3000 rupie sono 32,47 € (stima, cambio non aggiornato). Fine.';

test('Aiuto della pagina coi cambi di riserva', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoRiserva(app);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Negozio</title><h1>Tè, 3000 rupie</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto costano tre tè?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText(ATTESO);
});

test('chat dell\'editor coi cambi di riserva', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoRiserva(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanto costano tre tè?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText(ATTESO);
});
