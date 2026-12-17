// Verifica #1861 giro 1: «aggiungi le prime tre di prima» quando la lista sta in una chat riaperta, anche salvata
// dalla versione di prima (col ragionamento in un pezzo solo), e la bolla vecchia non perde niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';

async function mockScryfall(app) {
  await app.evaluate(() => {
    const carta = (id, name, cmc, extra = {}) => ({
      id, name, cmc, mana_cost: `{${cmc}}`, type_line: 'Instant', colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg`, art_crop: `https://cards.test/${id}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${id}`, ...extra,
    });
    const NIV = carta('niv-1', 'Niv-Mizzet, Parun', 6, { type_line: 'Legendary Creature — Dragon Wizard', colors: ['U', 'R'], color_identity: ['U', 'R'] });
    const CARTE = [carta('c3', 'Fireblast', 3), carta('c1', 'Lightning Bolt', 1), carta('c5', 'Fling', 5), carta('c2', 'Shock', 2), carta('c4', 'Firebolt', 4)];
    const BY_ID = Object.fromEntries([NIV, ...CARTE].map((c) => [c.id, c]));
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      let body = null;
      if (u.pathname === '/cards/search') body = { data: CARTE, has_more: false, total_cards: CARTE.length };
      else if (u.pathname === '/cards/named') {
        const q = String(u.searchParams.get('fuzzy') || u.searchParams.get('exact') || '').toLowerCase();
        body = Object.values(BY_ID).find((c) => c.name.toLowerCase() === q) || null;
      } else if (BY_ID[u.pathname.replace('/cards/', '')]) body = BY_ID[u.pathname.replace('/cards/', '')];
      else if (u.pathname === '/symbology') body = { data: [] };
      if (!body) return { ok: false, status: 404, json: async () => ({ object: 'error' }) };
      return { ok: true, status: 200, json: async () => body };
    });
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (args) => {
      const prompt = String(args.messages[args.messages.length - 1].content || '');
      if (/CARTE CANDIDATE/.test(prompt)) {
        const keep = (prompt.match(/^\d+(?=\. )/gm) || []).map(Number);
        return { text: JSON.stringify({ keep }), model: args.attempts[0].model, provider: args.attempts[0].provider, usage: {} };
      }
      return vero(args);
    };
  });
}

async function nuovoMazzo(page) {
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  const deckId = decodeURIComponent((await page.evaluate(() => location.hash)).replace('#/deck/', ''));
  const r = await page.evaluate(async (id) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DECKS_SET_COMMANDER, id, scryfallId: 'niv-1' }), deckId);
  expect(r && r.ok).toBe(true);
  return deckId;
}

async function scrivi(page, testo) {
  await page.fill('#chatInput', testo);
  await page.press('#chatInput', 'Enter');
}

const carteDelMazzo = (page) => page.locator('#deckList .dk-row[data-card-id]').evaluateAll((els) => els.map((e) => e.dataset.cardId).sort());

test('pagina ricaricata fra la lista e la richiesta: «le prime tre di prima» sono ancora quelle a schermo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:damage', criterio: 'fa danni', titolo: 'carte che fanno danni' } }] },
    { text: 'Eccole.' },
    { toolCalls: [{ name: 'aggiungi_carte', arguments: { carte: [{ id: '$lista1' }, { id: '$lista2' }, { id: '$lista3' }] } }] },
    { text: 'Fatto.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await nuovoMazzo(page);
  await scrivi(page, 'carte che fanno danni');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-row-name')).toHaveCount(5, { timeout: 15_000 });

  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-msg-text')).toContainText('Eccole.', { timeout: 10_000 });
  await scrivi(page, 'aggiungi le prime tre di prima');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-msg-text')).toContainText('Fatto.', { timeout: 15_000 });
  await expect.poll(() => carteDelMazzo(page)).toEqual(['c1', 'c2', 'c3']);
});

test('chat salvata dalla versione di prima: la bolla tiene testo, lista e ragionamento, e la sua lista vale per «di prima»', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { toolCalls: [{ name: 'aggiungi_carte', arguments: { carte: [{ id: '$lista1' }, { id: '$lista2' }, { id: '$lista3' }] } }] },
    { text: 'Fatto.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await nuovoMazzo(page);
  // La forma salvata da main prima del lavoro: ragionamento in un pezzo solo, nessun «attivita».
  await app.evaluate(async (_e, id) => {
    const C = globalThis.SN_CONST;
    const cache = {};
    for (const [cid, name, cmc] of [['c1', 'Lightning Bolt', 1], ['c2', 'Shock', 2], ['c3', 'Fireblast', 3], ['c4', 'Firebolt', 4], ['c5', 'Fling', 5]]) {
      const raw = { id: cid, name, cmc, mana_cost: `{${cmc}}`, type_line: 'Instant', colors: ['R'], color_identity: ['R'], image_uris: { normal: `https://cards.test/${cid}.jpg` }, prices: { eur: '0.50' }, legalities: { commander: 'legal' } };
      cache[cid] = { card: globalThis.SN_SCRYFALL_Q.simplifyCard(raw), fetchedAt: Date.now() };
    }
    await chrome.storage.local.set({ [C.STORAGE_KEYS.SCRYFALL_CARDS]: cache });
    await chrome.storage.local.set({ [C.STORAGE_KEYS.DECK_CHATS]: { [id]: { updatedAt: Date.now(), messages: [
      { who: 'user', text: 'carte rosse che fanno danni' },
      { who: 'bot', turn: 'vecchio1', reply: 'Ecco le carte rosse.', reasoning: 'Cerco istantanei rossi che fanno danni.', cardIds: ['c3', 'c1', 'c5', 'c2', 'c4'], query: 'c:r o:damage', title: 'carte rosse' },
    ] } } });
  }, deckId);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  const vecchia = page.locator('.dk-msg-bot').last();
  await expect(vecchia.locator('.dk-msg-text')).toContainText('Ecco le carte rosse.', { timeout: 10_000 });
  await expect(vecchia.locator('.dk-row-name')).toHaveCount(5);
  // Il ragionamento salvato si ritrova (dentro il filo avvolto).
  await expect(vecchia.locator('.dash-activity')).toHaveCount(1);
  await vecchia.locator('.dash-activity-head').click();
  await expect(vecchia).toContainText('Cerco istantanei rossi che fanno danni.');

  await scrivi(page, 'aggiungi le prime tre di prima');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-msg-text')).toContainText('Fatto.', { timeout: 15_000 });
  await expect.poll(() => carteDelMazzo(page)).toEqual(['c1', 'c2', 'c3']);
  const giri = await giriVisti(app);
  const storico = giri[0].find((m) => m.role === 'assistant' && /\[Lista 1 /.test(m.content)).content;
  expect(storico).toMatch(/1\. Lightning Bolt \[id: c1\]\n2\. Shock \[id: c2\]\n3\. Fireblast \[id: c3\]/);
});
