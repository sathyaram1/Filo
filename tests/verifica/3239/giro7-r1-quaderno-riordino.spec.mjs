// Una nota tolta dal quaderno appena finito il riordino: la riga in vista porta ancora il posto di prima.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 togliere una nota subito dopo il riordino la toglie davvero', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts }) => ({
      model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop',
      text: JSON.stringify({ sposta: [{ riga: 'R1', argomento: 'Cibo' }] }),
    });
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: 'È vegetariano' });
  });
  const page = await openTab('filo://quaderno/quaderno.html');
  await expect(page.locator('.qd-testo', { hasText: /^È vegetariano$/ })).toHaveCount(1, { timeout: 8_000 });
  const detto = await page.evaluate(async () => {
    await chrome.runtime.sendMessage({ type: 'filo_compact_memory' });
    document.querySelector('.qd-tasto[title="Togli dalla memoria"]').click();
    await new Promise((r) => setTimeout(r, 1500));
    return document.querySelector('#esito').textContent;
  });
  expect(detto).toContain('Tolta');
});
