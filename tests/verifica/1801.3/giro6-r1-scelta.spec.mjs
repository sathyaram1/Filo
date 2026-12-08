// #1801.3 giro 6 — nell'Aiuto il testo di una scelta proposta dal modello non è una parola dell'utente: «$3.459» copiato
// dalla pagina in una scelta resta in dubbio (trattino), non diventa tremila dollari sicuri.
import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const RISPOSTE = [
  JSON.stringify({ text: 'Sulla pagina ci sono due prezzi: quale vuoi convertire?', status: 'continue', choices: [
    { label: 'Benzina regolare', prompt: 'Converti in euro $3.459 al gallone' },
    { label: 'Diesel', prompt: 'Converti in euro $3.899 al gallone' },
  ] }),
  JSON.stringify({ text: '$3.459 al gallone sono circa [[calc: 3.459/1.0815 | eur da USD]] € al gallone.', status: 'done' }),
];

test('r1 nell\'Aiuto una scelta proposta dal modello col prezzo della pagina non dà tremila euro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_e, risposte) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    let n = 0;
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const text = sistema.includes('# Protocollo di risposta') ? risposte[Math.min(n++, risposte.length - 1)] : '{}';
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  }, RISPOSTE);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Gas prices</title><h1>Gas this week</h1><p>Regular gas averages $3.459 per gallon, diesel $3.899.</p>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto costa la benzina in euro?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const scelta = aiuto.locator('.sn-sidebar-choice', { hasText: 'Benzina regolare' });
  await expect(scelta).toBeVisible({ timeout: 20_000 });
  await scelta.click();
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'al gallone sono circa' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).not.toContainText('3.198');
  await expect(bolla).toContainText('$3.459 al gallone sono circa — €');
});
