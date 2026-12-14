// Più modifiche al mazzo in fretta (#1859.2): tre + nei risultati della chat cliccati prima che il contatore si aggiorni
// entrano tutti, e una modifica arrivata da un'altra strada (un'altra scheda) non si perde al clic dopo.
// LLM e Scryfall finti nel main; i messaggi passano dal cammino IPC vero della pagina.

import { test, expect } from './fixtures/electron.mjs';
import { mazziFinti } from './helpers/mazziFinti.mjs';

const CARTE = ['bolt-1', 'shock-1', 'crasher-1'];

async function mock(app) {
  await app.evaluate(async () => {
    const carta = (id, name, cmc, type_line) => ({
      id, name, cmc, type_line, mana_cost: '{R}', colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg` }, prices: { eur: '0.50' },
      legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${id}`,
    });
    const BY_ID = {
      'bolt-1': carta('bolt-1', 'Lightning Bolt', 1, 'Instant'),
      'shock-1': carta('shock-1', 'Shock', 1, 'Instant'),
      'crasher-1': carta('crasher-1', 'Embercleave Crasher', 4, 'Creature — Ogre'),
    };
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      let body = null;
      if (u.pathname === '/cards/search') body = { data: Object.values(BY_ID), has_more: false };
      else if (BY_ID[u.pathname.replace('/cards/', '')]) body = BY_ID[u.pathname.replace('/cards/', '')];
      else if (u.pathname === '/symbology') body = { data: [] };
      if (!body) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => body };
    });
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const risposta = (attempts, text) => ({ text, model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      if (JSON.stringify(messages).includes('preparare la dashboard')) return risposta(attempts, '{"message":"","suggestions":[]}');
      const prompt = String(messages[messages.length - 1].content || '');
      if (/CARTE CANDIDATE/.test(prompt)) {
        return risposta(attempts, JSON.stringify({ keep: (prompt.match(/^\d+(?=\. )/gm) || []).map(Number) }));
      }
      return risposta(attempts, JSON.stringify({ reply: 'Ecco delle carte rosse.', query: 'c:r' }));
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const r = await globalThis.SN_PROVIDERS.completeWithFallback({ attempts, messages });
      if (onDelta) onDelta(r.text);
      return r;
    };
  });
  await mazziFinti(app);
}

async function mazzoConRisultati(page) {
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  const deckId = decodeURIComponent((await page.evaluate(() => location.hash)).replace('#/deck/', ''));
  await page.fill('#chatInput', 'carte rosse');
  await page.press('#chatInput', 'Enter');
  const bubble = page.locator('.dk-msg-bot').last();
  await expect(bubble.locator('.dk-cardlist .dk-row')).toHaveCount(3);
  return { deckId, bubble };
}

const salvate = (page, id) => page.evaluate(async (deckId) => {
  const r = await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DECKS_GET, id: deckId });
  return r.deck.carte.map((c) => c.scryfall_id).sort();
}, id);

// Tre clic nello stesso istante: nessuno aspetta il salvataggio dell'altro, come chi clicca più in fretta del disco.
const cliccaInsieme = (page, ids) => page.evaluate((list) => {
  const bubble = [...document.querySelectorAll('.dk-msg-bot')].pop();
  for (const id of list) bubble.querySelector(`[data-add="${id}"]`).click();
}, ids);

test('tre + cliccati in fretta nei risultati della chat aggiungono tre carte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mock(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const { deckId, bubble } = await mazzoConRisultati(page);

  await cliccaInsieme(page, CARTE);
  await expect(page.locator('#deckCount')).toHaveText('3/100 carte');
  for (const id of CARTE) {
    await expect(page.locator(`#deckList .dk-row[data-card-id="${id}"]`)).toBeVisible();
    await expect(bubble.locator(`[data-add="${id}"]`)).toHaveAttribute('data-in', '1');
  }
  expect(await salvate(page, deckId)).toEqual([...CARTE].sort());

  // Anche togliendo in fretta ogni clic conta.
  await cliccaInsieme(page, ['bolt-1', 'crasher-1']);
  await expect(page.locator('#deckCount')).toHaveText('1/100 carte');
  expect(await salvate(page, deckId)).toEqual(['shock-1']);
});

test('una carta aggiunta da un\'altra scheda resta quando qui se ne aggiunge un\'altra', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mock(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const { deckId, bubble } = await mazzoConRisultati(page);

  // L'altra scheda: legge il mazzo salvato, aggiunge e salva, senza che questa pagina lo sappia.
  await page.evaluate(async (id) => {
    const { MSG } = window.SN_MSG;
    const r = await chrome.runtime.sendMessage({ type: MSG.DECKS_GET, id });
    const next = window.SN_DECKS.addCard(r.deck, 'shock-1').deck;
    await chrome.runtime.sendMessage({ type: MSG.DECKS_UPDATE, deck: next, base: r.deck.versione });
  }, deckId);

  await bubble.locator('[data-add="bolt-1"]').click();
  await expect(page.locator('#deckCount')).toHaveText('2/100 carte');
  await expect(page.locator('#deckList .dk-row[data-card-id="shock-1"]')).toBeVisible();
  expect(await salvate(page, deckId)).toEqual(['bolt-1', 'shock-1']);
});
