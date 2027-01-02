// #1589.1 — la chat che legge una pagina manda al modello i codici che non aprono niente col loro numero, e una password
// corta non taglia le parole che la contengono; il codice di verifica e la password restano coperti.

import { test, expect } from './fixtures/electron.mjs';

test('la chat legge la pagina: il codice abbonamento arriva col numero, «casalinga» intera, OTP e password coperti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const home = await openTab('filo://newtab/');
  const url = testServer.html(`<!doctype html><html><head><title>Il mio abbonamento</title></head><body><main>
    <h1>Abbonamento palestra</h1><p>Codice abbonamento 48291375</p><p>Codice evento 739204</p>
    <p>Il codice del tuo corso è 5519</p><p>Password del wifi: casa</p><p>La casalinga del piano di sopra ha le chiavi.</p>
    <p>CODICE ABBONAMENTO: 60317725</p><p>Event code: 582914</p><p>Telegram code: 91746</p>
    <p>Codice abbonamento annuale: 60317728</p><p>Il codice del corso di inglese è 5523</p>
    <p>Ecco il codice per la registrazione: 640218, scade tra 10 minuti</p><p>Codice Firma: 640219</p><p>Il tuo codice Libero è 640220</p>
    <p>Your Bank of America code is 640221</p><p>Il codice per il portale è 640222</p>
    <p>Il tuo codice di verifica è 730561</p></main></body></html>`, { pubblico: true });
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
        const m = /(\d+)\. (?:\([^)]*\) )?(?:\[FOCUS\] )?Il mio abbonamento/.exec(messages.map((x) => String(x.content || '')).join('\n'));
        const call = { id: 'c0', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ scheda: m ? Number(m[1]) : 0 }) };
        try { onToolCall && onToolCall({ id: call.id, name: call.name }); } catch (_) {}
        return { ...base, text: '', toolCalls: [call], finishReason: 'tool_calls' };
      }
      const text = 'Il tuo codice abbonamento è 48291375.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text, toolCalls: [], finishReason: 'stop' };
    };
  });
  await home.bringToFront();
  await home.locator('#input').fill('qual è il mio codice abbonamento? leggilo dalla pagina Il mio abbonamento');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: '48291375' })).toBeVisible({ timeout: 20_000 });

  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  expect(chiamate.length, 'la pagina è stata letta in un secondo giro').toBeGreaterThanOrEqual(2);
  const letta = chiamate.slice(1).join('\n');
  expect(letta, 'la pagina è stata letta').toContain('Abbonamento palestra');
  expect(letta, 'il codice abbonamento deve arrivare col numero').toContain('Codice abbonamento 48291375');
  expect(letta, 'il codice evento deve arrivare col numero').toContain('Codice evento 739204');
  expect(letta, 'il codice detto col possessivo deve arrivare col numero').toContain('Il codice del tuo corso è 5519');
  expect(letta, 'l\'etichetta tutta maiuscola deve arrivare col numero').toContain('CODICE ABBONAMENTO: 60317725');
  expect(letta, 'l\'etichetta inglese a inizio riga deve arrivare col numero').toContain('Event code: 582914');
  expect(letta, 'l\'etichetta di più parole deve arrivare col numero').toContain('Codice abbonamento annuale: 60317728');
  expect(letta, 'il complemento di più parole deve arrivare col numero').toContain('Il codice del corso di inglese è 5523');
  expect(letta, 'il codice per la registrazione non deve arrivare').not.toContain('640218');
  expect(letta, 'il codice di firma non deve arrivare').not.toContain('640219');
  expect(letta, 'il codice di un servizio col nome comune non deve arrivare').not.toContain('640220');
  expect(letta, 'il codice di una banca nel messaggio classico non deve arrivare').not.toContain('640221');
  expect(letta, 'il codice per entrare in un portale non deve arrivare').not.toContain('640222');
  expect(letta, 'il codice di un servizio non deve arrivare').not.toContain('91746');
  expect(letta, 'la password corta non deve tagliare «casalinga»').toContain('La casalinga del piano di sopra');
  expect(letta, 'il codice di verifica non deve arrivare').not.toContain('730561');
  expect(letta, 'la password non deve arrivare').not.toMatch(/wifi:\s*casa(?![\p{L}])/u);
  expect(letta).toContain('[dato riservato]');
});
