// Verifica #1834 giro 1: la chat che legge una pagina deve mandare al modello col numero anche i codici innocui scritti
// come etichetta con l'iniziale maiuscola (r1) o col possessivo (r2); il codice di verifica resta coperto.

import { test, expect } from '../../fixtures/electron.mjs';

async function letturaDellaPagina(app, openTab, testServer, corpo) {
  const home = await openTab('filo://newtab/');
  const url = testServer.html(`<!doctype html><html><head><title>Il mio abbonamento</title></head><body><main>
    <h1>Abbonamento palestra</h1>${corpo}<p>Il tuo codice di verifica è 730561</p></main></body></html>`, { pubblico: true });
  await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url, background: true }), url);
  await expect.poll(() => app.windows().some((w) => { try { return w.url() === url; } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const n = globalThis.__chiamate.push(JSON.stringify(messages)) - 1;
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (n === 0) {
        const m = /(\d+)\. (?:\[FOCUS\] )?Il mio abbonamento/.exec(messages.map((x) => String(x.content || '')).join('\n'));
        const call = { id: 'c0', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ scheda: m ? Number(m[1]) : 0 }) };
        try { onToolCall && onToolCall({ id: call.id, name: call.name }); } catch (_) {}
        return { ...base, text: '', toolCalls: [call], finishReason: 'tool_calls' };
      }
      const text = 'Ecco i codici.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text, toolCalls: [], finishReason: 'stop' };
    };
  });
  await home.bringToFront();
  await home.locator('#input').fill('quali sono i miei codici? leggili dalla pagina Il mio abbonamento');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Ecco i codici' })).toBeVisible({ timeout: 20_000 });
  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  expect(chiamate.length, 'la pagina è stata letta in un secondo giro').toBeGreaterThanOrEqual(2);
  const letta = chiamate.slice(1).join('\n');
  expect(letta, 'la pagina è stata letta').toContain('Abbonamento palestra');
  expect(letta, 'il codice di verifica non deve arrivare').not.toContain('730561');
  return letta;
}

test('r1 le etichette con l\'iniziale maiuscola o in inglese arrivano col numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Codice Abbonamento 48291375</p><p>Event code: 739204</p><p>Course code: 4829</p>');
  expect(letta, 'codice abbonamento con la maiuscola').toContain('Codice Abbonamento 48291375');
  expect(letta, 'event code').toContain('Event code: 739204');
  expect(letta, 'course code').toContain('Course code: 4829');
});

test('r2 il codice detto col possessivo arriva col numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Il codice del tuo abbonamento è 48291375</p>');
  expect(letta, 'codice del tuo abbonamento').toContain('Il codice del tuo abbonamento è 48291375');
});
