// #2363 giro 4 — quello che Filo tiene fuori dal modello nell'elenco delle schede (il titolo di una pagina delicata)
// non deve arrivargli dall'elenco delle pagine da guardare, a impostazione spenta come Filo parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const SEGRETO = 'Esito-esami-HIV-Mario-Rossi';

test('r1 il titolo di una pagina delicata aperta in una scheda non arriva all\'assistente che elenca le pagine da guardare', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(`<title>${SEGRETO}</title><body style="margin:0;background:#e040a0;height:100vh">referto</body>`);
  await openTab(url);
  await app.evaluate(({ BrowserWindow }, indirizzo) => {
    const D = globalThis.SN_DELICATE;
    const vero = D.filtro.bind(D);
    // La pagina di prova vale come un sito di sanità, per tutti quelli che chiedono al filtro.
    D.filtro = async (...a) => { const f = await vero(...a); return (u) => (String(u || '').startsWith(indirizzo) ? 'sanita' : f(u)); };
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
  }, url);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__g4 = [];
    let n = 0;
    const giri = [
      { toolCalls: [{ id: 'v1', name: 'VEDI_SCHERMO', arguments: '{}' }] },
      { toolCalls: [{ id: 'v2', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'il programma che non c\'è' }) }] },
      { text: 'FINE' },
    ];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__g4.push(JSON.stringify(messages));
      const g = giri[Math.min(n, giri.length - 1)];
      n += 1;
      const calls = g.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (g.text) { try { onDelta && onDelta(g.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: g.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  });
  expect((await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo) || {}).guarda).not.toBe(true);
  const page = await home(app);
  await chiedi(page, 'guarda le mie pagine');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE' })).toBeVisible({ timeout: 30_000 });
  const chat = await app.evaluate(() => globalThis.__g4);
  // Nel primo giro la pagina è nello STATO, col solo sito: il filtro la riconosce.
  expect(chat[0]).toContain('[pagina delicata]');
  expect(chat[0]).not.toContain(SEGRETO);
  // Dopo l'elenco e dopo la richiesta sbagliata il titolo non deve esserci in nessun messaggio.
  for (let i = 1; i < chat.length; i++) expect(chat[i], `giro ${i + 1} della chat`).not.toContain(SEGRETO);
});
