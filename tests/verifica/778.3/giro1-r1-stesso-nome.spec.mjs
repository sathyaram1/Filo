// Verifica #778.3, giro 1: una finestra di un'altra app e una scheda di Filo con lo stesso titolo. Nell'elenco che il
// modello legge la finestra dell'altra app ha il nome nudo e la scheda il «(2)": chiesta col nome nudo, Filo deve
// guardare la finestra dell'altra app (col suo OK), non la scheda di Filo in silenzio.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';

const TITOLO = 'Ricetta della pasta';

test('r1 la finestra di un\'altra app chiesta col nome che l\'elenco le ha dato non diventa la scheda di Filo con lo stesso titolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(`<title>${TITOLO}</title><body style="margin:0;background:#e040a0;height:100vh"></body>`);
  await openTab(url);
  await app.evaluate((_e, titolo) => {
    globalThis.__v_chat = [];
    globalThis.SN_SCHERMO._perProve.usaSistema({
      piattaforma: () => 'win32',
      wayland: () => false,
      permessoMac: () => 'granted',
      fonti: async ({ tipi }) => [
        { id: 'window:4242:0', nome: titolo, tipo: 'finestra', displayId: '', immagine: null },
        { id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1', immagine: null },
      ].filter((f) => tipi.includes(f.tipo === 'schermo' ? 'screen' : 'window')),
    });
  }, TITOLO);
  await app.evaluate(async (_e, titolo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      schermo: { guarda: true },
    });
    let n = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: 'Una scheda di Filo.' });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onToolCall, onDelta }) => {
      globalThis.__v_chat.push(JSON.stringify(messages));
      n += 1;
      const calls = n === 1 ? [{ id: 'l1', name: 'VEDI_SCHERMO', arguments: '{}' }]
        : n === 2 ? [{ id: 'g1', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: titolo }) }] : [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      const text = calls.length ? '' : 'Fatto.';
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, TITOLO);
  const page = await home(app);
  await chiedi(page, 'cosa dice la finestra della ricetta, quella dell\'altro programma?');
  // L'elenco che il modello ha letto: la finestra dell'altra app col nome nudo, la scheda di Filo col «(2)».
  await expect.poll(async () => (await app.evaluate(() => globalThis.__v_chat.length)), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const elenco = (await app.evaluate(() => globalThis.__v_chat))[1];
  expect(elenco).toContain(`${TITOLO} (2)`);
  // Chiesta col nome nudo: è la finestra dell'altra app, che vuole l'OK.
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  expect((await confirmState(page)).text).toContain(TITOLO);
});
