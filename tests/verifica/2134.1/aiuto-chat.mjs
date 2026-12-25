// La chat della nuova scheda con un modello e un motore di ricerca finti: `cerca` è quello che il modello chiede, i
// risultati portano `pagina`. Torna le ricerche partite, i messaggi arrivati al modello e il testo della chat.
import { expect } from '../../fixtures/electron.mjs';

export async function giroDiRicerca(app, { proxy, cerca, pagina }) {
  await app.evaluate(async (_e, { proxy, cerca, pagina }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, proxy: { datacenter: proxy },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__ricerche = [];
    globalThis.__visti = [];
    globalThis.SN_WEB_SEARCH.search = async ({ query }) => {
      globalThis.__ricerche.push(query);
      return { provider: 'finto', results: [{ title: 'Risultato', url: 'https://musica.example/t', snippet: pagina }] };
    };
    let n = 0;
    const risposta = (attempts, messages, onToolCall) => {
      const t = JSON.stringify(messages);
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (t.includes('preparare la dashboard')) return { ...base, text: '{"message":"","suggestions":[]}' };
      if (t.includes('scritto in un campo editabile')) return { ...base, text: '{"issues":[]}' };
      globalThis.__visti.push(JSON.parse(t));
      n += 1;
      if (n > 1) return { ...base, text: 'Finito il giro.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const c = { id: 'r1', name: 'CERCA_WEB', arguments: JSON.stringify({ query: cerca }) };
      try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {}
      return { ...base, text: '', toolCalls: [c], reasoningDetails: [], finishReason: 'tool_calls' };
    };
    const P = globalThis.SN_PROVIDERS;
    P.completeWithFallback = async ({ attempts, messages }) => risposta(attempts, messages, null);
    P.streamCompleteWithFallback = async ({ attempts, messages, onToolCall }) => risposta(attempts, messages, onToolCall);
  }, { proxy, cerca, pagina });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://newtab')), { timeout: 10_000 }).toBe(true);
  const page = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await expect(page.locator('#input')).toBeVisible();
  await page.locator('#input').fill('cercami quella cosa');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Finito il giro.' })).toBeVisible({ timeout: 20_000 });
  const { ricerche, visti } = await app.evaluate(() => ({ ricerche: globalThis.__ricerche, visti: JSON.stringify(globalThis.__visti) }));
  return { page, ricerche, visti };
}
