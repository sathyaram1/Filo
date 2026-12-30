// #1299 — le pagine visitate davanti al modello della chat, con l'interruttore «Manda al modello le pagine visitate» in
// Preferenze (Memoria di Filo): acceso di serie le righe ci sono, spento dalla casella escono anche dai messaggi già mandati.

import { test, expect } from './fixtures/electron.mjs';

async function preparaModello(app, copione) {
  await app.evaluate(async (_e, { copione }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      theme: 'light',
    });
    globalThis.__copione = copione.slice();
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!(messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic()))) {
        return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      }
      globalThis.__chiamate.push(JSON.parse(JSON.stringify({ messages, t: Date.now() })));
      const r = globalThis.__copione.shift() || { text: 'ok' };
      try { onDelta && onDelta(r.text); } catch (_) {}
      return { ...base, text: r.text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  }, { copione });
}

async function scrivi(home, testo, risposta) {
  await home.locator('#input').fill(testo);
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 15_000 });
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
}

const testo = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''));
const richiesta = (c) => c.messages.filter((m) => m.role !== 'system').map(testo).join('\n');

test('due pagine del mini server arrivano al modello nella loro riga; spente dalle Preferenze escono, anche dai messaggi già mandati', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await preparaModello(app, [{ text: 'Ciao!' }, { text: 'Fino a novant\'anni.' }, { text: 'Pesci e foche.' }]);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await scrivi(home, 'ciao', 'Ciao!');

  for (const titolo of ['Orche che cacciano le foche', 'Le orche di Gibilterra']) {
    const p = await testServer.openReady(openTab, `<!doctype html><title>${titolo}</title><p>orche</p>`, { pubblico: true });
    await expect(p).toHaveTitle(titolo);
  }
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.titolo)), { timeout: 20_000 })
    .toEqual(expect.arrayContaining(['Orche che cacciano le foche', 'Le orche di Gibilterra']));
  await home.bringToFront();
  const t0 = Date.now();
  await scrivi(home, 'quanto vivono?', 'Fino a novant\'anni.');
  const [, due] = await app.evaluate(() => globalThis.__chiamate);
  // L'attesa si misura: le righe delle pagine non devono rallentare la partenza della richiesta.
  console.log(`[#1299] dal clic alla richiesta al modello: ${due.t - t0} ms`);
  expect(testo(due.messages.at(-1))).toMatch(/<<<DATI_PAGINA>>>\n- \d\d:\d\d(–\d\d:\d\d)? sito-pubblico\.test: 2 pagine; «Orche che cacciano le foche», «Le orche di Gibilterra»\n<<<FINE_DATI_PAGINA>>>[\s\S]*quanto vivono\?$/);

  // L'utente spegne la casella in Preferenze.
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#pagineAlModello');
  await expect(casella).toBeChecked({ timeout: 15_000 });
  await casella.scrollIntoViewIfNeeded();
  await pref.locator('#pagineAlModello').locator('xpath=ancestor::section[1]').screenshot({ path: 'tests/.shots/pagine-al-modello-preferenze.png' });
  await casella.uncheck();
  await expect.poll(() => app.evaluate(async () => globalThis.SN_FILO_CONTESTO.pagineAlModello(await globalThis.SN_STORAGE.getSettings())), { timeout: 10_000 }).toBe(false);

  await home.bringToFront();
  await scrivi(home, 'e cosa mangiano?', 'Pesci e foche.');
  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  const tre = richiesta(chiamate[chiamate.length - 1]);
  // Le schede ancora aperte restano in TAB APERTE: escono le righe delle pagine visitate.
  expect(tre).toContain('quanto vivono?');
  expect(tre).not.toContain('Pagine aperte dal messaggio prima');
  expect(tre).not.toMatch(/sito-pubblico\.test: \d+ pagin/);

  // Riaperte le Preferenze, la casella è com'è stata lasciata.
  await pref.reload();
  await expect(pref.locator('#pagineAlModello')).not.toBeChecked({ timeout: 15_000 });
});
