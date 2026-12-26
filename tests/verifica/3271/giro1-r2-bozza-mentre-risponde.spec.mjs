// #3271 giro 1, rilievo 2 — la bozza scritta mentre Filo sta ancora rispondendo non viene mai preparata: a risposta
// finita il testo è fermo nel campo e nessuno lo rilegge finché non si tocca un altro tasto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

async function prepara(app, { chatMs }) {
  await app.evaluate(async (_e, { chatMs }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const P = globalThis.__prova = { chat: 0, corsia: [] };
    globalThis.SN_PROVIDER_OPENROUTER.decisions = async ({ model, questions, state }) => {
      P.corsia.push(String((state && state.messaggio) || ''));
      const answers = Object.fromEntries(Object.keys(questions || {}).map((n) => [n, { type: 'noul', noul: n === 'i_nessuna' ? 0.95 : 0.02 }]));
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      P.chat += 1;
      await new Promise((r) => setTimeout(r, chatMs));
      try { onDelta && onDelta('Eccomi.'); } catch (_) {}
      return { ...base, text: 'Eccomi.' };
    };
  }, { chatMs });
}

test('r2 la bozza scritta mentre Filo risponde è pronta quando la risposta finisce', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { chatMs: 4_000 });
  await page.locator('#input').fill('ciao');
  await page.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__prova.chat)).toBe(1);
  await page.locator('#input').fill('tema scuro');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#input')).toHaveValue('tema scuro');
  // Molto più della pausa dopo cui una bozza parte.
  await expect.poll(() => app.evaluate(() => globalThis.__prova.corsia), { timeout: 4_000 }).toContain('tema scuro');
});
