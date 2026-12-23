// L'aspetto della chat dei Mazzi mentre Filo lavora e a risposta arrivata, nei due temi (#1372): le schermate in
// tests/.shots/ si guardano, e la stessa prova gira anche su main per il prima e il dopo (spec-su-main). Il modello
// finto regge le due forme della chat: con gli strumenti (cerca, poi risponde) e senza (il modulo di una volta).

import { test, expect } from './fixtures/electron.mjs';

async function finti(app) {
  await app.evaluate(async () => {
    const carta = (id, name, cmc) => ({
      id, name, cmc, mana_cost: `{${cmc}}`, type_line: 'Instant', colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg` }, prices: { eur: '0.50' }, legalities: { commander: 'legal' },
      scryfall_uri: `https://scryfall.com/card/${id}`,
    });
    const CARTE = [carta('c1', 'Lightning Bolt', 1), carta('c2', 'Shock', 2), carta('c3', 'Fireblast', 3)];
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      const body = u.pathname === '/cards/search' ? { data: CARTE, has_more: false, total_cards: 3 }
        : u.pathname === '/symbology' ? { data: [] } : null;
      return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404, json: async () => ({}) };
    });
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__cancello = new Promise((r) => { globalThis.__apri = r; });
    const esito = (attempts, text, toolCalls = []) => ({
      text, toolCalls, model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [],
      finishReason: toolCalls.length ? 'tool_calls' : 'stop',
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const p = String(messages[messages.length - 1].content || '');
      const keep = (p.match(/^\d+(?=\. )/gm) || []).map(Number);
      return esito(attempts, JSON.stringify({ keep }));
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, tools, onReasoning, onToolCall, onDelta }) => {
      const ultimo = messages[messages.length - 1];
      if (ultimo.role !== 'tool') {
        if (onReasoning) onReasoning('Cerco carte rosse economiche che fanno danni diretti, poi scelgo le migliori per il mazzo.');
        await globalThis.__cancello;
      }
      const testo = 'Ecco tre carte che fanno danni: parti da [[Lightning Bolt]].';
      if (!Array.isArray(tools) || !tools.length) {
        const r = esito(attempts, JSON.stringify({ reply: testo, query: 'o:damage', title: 'carte che fanno danni' }));
        if (onDelta) onDelta(r.text);
        return r;
      }
      if (ultimo.role !== 'tool') {
        const calls = [{ id: 'c1', name: 'cerca_carte', arguments: JSON.stringify({ query: 'o:damage', titolo: 'carte che fanno danni' }) }];
        if (onToolCall) onToolCall({ id: 'c1', name: 'cerca_carte' });
        return esito(attempts, '', calls);
      }
      if (onDelta) onDelta(testo);
      return esito(attempts, testo);
    };
  });
}

async function fotografa(page, nome) {
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.locator('#colChat').screenshot({ path: `tests/.shots/decks-chat-aspetto-${nome}-${tema}.png` });
  }
}

test('la colonna della chat mentre Filo lavora e a risposta arrivata, chiara e scura', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await finti(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await page.fill('#chatInput', 'carte che fanno danni');
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('#chatStop')).toBeVisible();
  await page.waitForTimeout(1200);
  await fotografa(page, 'attesa');
  await app.evaluate(() => globalThis.__apri());
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-cardlist .dk-row')).toHaveCount(3);
  await page.waitForTimeout(1200);
  await fotografa(page, 'risposta');
});
