// Verifica #1859.2 giro 1: più aggiunte in fretta al mazzo aperto, con clic veri, dal carosello e da due schede.

import { test, expect } from '../../fixtures/electron.mjs';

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
}

// Ogni scrittura su disco rallentata: il clic dopo arriva sempre prima che la precedente sia salvata.
async function discoLento(app, ms) {
  await app.evaluate(async (_e, attesa) => {
    const store = globalThis.SN_DECK_STORE;
    const cs = globalThis.chrome && globalThis.chrome.storage && globalThis.chrome.storage.local;
    if (!cs || cs.__lento) return;
    const set = cs.set.bind(cs);
    cs.set = async (...a) => { await new Promise((r) => setTimeout(r, attesa)); return set(...a); };
    cs.__lento = true;
    return !!store;
  }, ms);
}

async function chiediCarte(page) {
  await page.fill('#chatInput', 'carte rosse');
  await page.press('#chatInput', 'Enter');
  const bubble = page.locator('.dk-msg-bot').last();
  await expect(bubble.locator('.dk-cardlist .dk-row')).toHaveCount(3);
  return bubble;
}

async function nuovoMazzo(page) {
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  return decodeURIComponent((await page.evaluate(() => location.hash)).replace('#/deck/', ''));
}

const salvate = (page, id) => page.evaluate(async (deckId) => {
  const r = await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DECKS_GET, id: deckId });
  return r.deck.carte.map((c) => c.scryfall_id).sort();
}, id);

test('tre + cliccati col mouse a disco lento entrano tutti, e restano dopo la ricarica', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mock(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await nuovoMazzo(page);
  const bubble = await chiediCarte(page);
  await discoLento(app, 400);

  const t0 = Date.now();
  for (const id of CARTE) await bubble.locator(`[data-add="${id}"]`).click({ noWaitAfter: true });
  await expect(page.locator('#deckCount')).toHaveText('3/100 carte', { timeout: 15_000 });
  console.log(`[misura] tre aggiunte a disco lento salvate e mostrate in ${Date.now() - t0} ms`);
  expect(await salvate(page, deckId)).toEqual([...CARTE].sort());

  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#deckCount')).toHaveText('3/100 carte');
});

test('carosello: Invio, destra, Invio, destra, Invio di fila aggiungono tre carte', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mock(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await nuovoMazzo(page);
  const bubble = await chiediCarte(page);
  await discoLento(app, 300);

  await bubble.locator('.dk-cardlist .dk-row').first().click({ position: { x: 10, y: 5 } });
  // L'immagine finta non si carica: il carosello è aperto quando il tasto dice cosa farà e la posizione è 1/3.
  await expect(page.locator('#carouselToggle')).toHaveText('+ aggiungi');
  await expect(page.locator('#carouselPos')).toHaveText('1/3');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Enter');
    if (i < 2) await page.keyboard.press('ArrowRight');
  }
  await expect(page.locator('#deckCount')).toHaveText('3/100 carte', { timeout: 15_000 });
  expect(await salvate(page, deckId)).toEqual([...CARTE].sort());
});

test('lo stesso mazzo aperto in due schede: un + in ognuna, quasi insieme, tiene le due carte', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await mock(app);
  const a = await openTab('filo://decks/decks.html');
  await a.waitForLoadState('domcontentloaded');
  const deckId = await nuovoMazzo(a);
  const bubbleA = await chiediCarte(a);

  const b = await openTab(`filo://decks/decks.html#/deck/${encodeURIComponent(deckId)}`);
  await b.waitForLoadState('domcontentloaded');
  await expect(b.locator('#screenBuilder')).toBeVisible();
  const bubbleB = b.locator('.dk-msg-bot').last();
  await expect(bubbleB.locator('.dk-cardlist .dk-row')).toHaveCount(3);
  await discoLento(app, 300);

  await Promise.all([
    bubbleA.locator('[data-add="bolt-1"]').click({ noWaitAfter: true }),
    bubbleB.locator('[data-add="shock-1"]').click({ noWaitAfter: true }),
  ]);
  await expect.poll(() => salvate(a, deckId), { timeout: 15_000 }).toEqual(['bolt-1', 'shock-1']);
  // Un terzo + dalla prima scheda non cancella la carta messa dalla seconda.
  await bubbleA.locator('[data-add="crasher-1"]').click();
  await expect(a.locator('#deckCount')).toHaveText('3/100 carte', { timeout: 15_000 });
  expect(await salvate(a, deckId)).toEqual([...CARTE].sort());
});
