// #1705.1: cosa fa Annulla dopo il clic su un suggerimento, sul ramo e su main (senza helper nuovi).
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('Annulla dopo il clic su un suggerimento riporta la bozza', async ({ app }) => {
  const prima = await home(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    const P = globalThis.SN_PROVIDERS;
    const r = async (o) => ({ model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop', text: JSON.stringify({ message: 'Ciao.', suggestions: [{ icon: 'note', importance: 5, text: 'Riprendi i tuoi appunti', action: { type: 'CHAT', prompt: 'riassumi la raccolta' } }] }) });
    P.completeWithFallback = r; P.streamCompleteWithFallback = r;
  });
  await prima.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_generate_dashboard', force: true }));
  await prima.reload();
  const page = await home(app);
  const campo = page.locator('#input');
  const voce = page.locator('.dash-carta[data-tipo="suggerimenti"] .dash-carta-voce', { hasText: 'Riprendi i tuoi appunti' });
  await expect(voce).toBeVisible({ timeout: 15_000 });
  await campo.click();
  await campo.pressSequentially('ricordami il pane');
  await voce.click();
  await expect(campo).toHaveValue('ricordami il pane riassumi la raccolta');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue('ricordami il pane', { timeout: 2_000 });
});
