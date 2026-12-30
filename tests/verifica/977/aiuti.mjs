// Aiuti delle prove del giro (#977): Scryfall finto nel main, mazzi pronti, una domanda alla chat.
import { expect } from '../../fixtures/electron.mjs';

export async function mockScryfall(app, extra = []) {
  await app.evaluate((_e, altre) => {
    const carta = (id, name, cmc, type, x = {}) => ({
      id, name, cmc, mana_cost: cmc ? `{${cmc}}` : '', type_line: type, colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg`, art_crop: `https://cards.test/${id}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${id}`, ...x,
    });
    const BY_ID = Object.fromEntries([
      carta('niv-1', 'Niv-Mizzet, Parun', 6, 'Legendary Creature — Dragon Wizard', { colors: ['U', 'R'], color_identity: ['U', 'R'] }),
      carta('krenko', 'Krenko, Mob Boss', 4, 'Legendary Creature — Goblin Warrior'),
      carta('bolt', 'Lightning Bolt', 1, 'Instant'),
      carta('shock', 'Shock', 1, 'Instant'),
      carta('counter', 'Counterspell', 2, 'Instant', { colors: ['U'], color_identity: ['U'] }),
      carta('spider', 'Hatchery Spider', 7, 'Creature — Spider'),
      carta('solemn', 'Solemn Simulacrum', 4, 'Artifact Creature — Golem', { colors: [], color_identity: [] }),
      carta('mountain', 'Mountain', 0, 'Basic Land — Mountain', { colors: [] }),
      ...Array.from({ length: 40 }, (_, i) => carta(`c${i}`, `Goblin Numero ${i}`, i % 8, 'Creature — Goblin')),
      ...altre,
    ].map((c) => [c.id, c]));
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      let body = null;
      if (u.pathname === '/cards/named') {
        const q = String(u.searchParams.get('fuzzy') || u.searchParams.get('exact') || '').toLowerCase();
        body = Object.values(BY_ID).find((c) => c.name.toLowerCase() === q) || null;
      } else if (BY_ID[u.pathname.replace('/cards/', '')]) body = BY_ID[u.pathname.replace('/cards/', '')];
      else if (u.pathname === '/symbology') body = { data: [] };
      if (!body) return { ok: false, status: 404, json: async () => ({ object: 'error' }) };
      return { ok: true, status: 200, json: async () => body };
    });
  }, extra);
}

export const CARTE = [
  { scryfall_id: 'bolt', qty: 1, tags: ['danno'] },
  { scryfall_id: 'shock', qty: 1, tags: [] },
  { scryfall_id: 'spider', qty: 1, tags: [] },
  { scryfall_id: 'solemn', qty: 1, tags: ['draw', 'ramp'] },
  { scryfall_id: 'mountain', qty: 10, tags: ['terre'] },
];

export const manda = (page, tipo, resto = {}) => page.evaluate(({ t, r }) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG[t], ...r }), { t: tipo, r: resto });
export const leggi = async (page, id) => (await manda(page, 'DECKS_GET', { id })).deck;

export async function apri(page, id) {
  await page.evaluate((i) => { location.hash = `#/deck/${encodeURIComponent(i)}`; }, id);
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await page.waitForTimeout(400);
}

export async function mazzo(page, nome, { carte = CARTE, raggruppamento = 'tipo', commander = 'niv-1' } = {}) {
  const c = await manda(page, 'DECKS_CREATE', { nome });
  await manda(page, 'DECKS_UPDATE', { deck: { ...c.deck, carte, raggruppamento } });
  if (commander) await manda(page, 'DECKS_SET_COMMANDER', { id: c.deck.id, scryfallId: commander });
  await apri(page, c.deck.id);
  return c.deck.id;
}

export async function chiedi(page, testo) {
  const prima = await page.locator('.dk-msg-bot').count();
  await page.fill('#chatInput', testo);
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('.dk-msg-bot')).toHaveCount(prima + 1);
  await expect(page.locator('#chatWait')).toBeHidden({ timeout: 15_000 });
  return page.locator('.dk-msg-bot').last();
}

export const riga = (page, id) => page.locator(`#deckList .dk-row[data-card-id="${id}"]`);
export const un = (name, args) => [{ toolCalls: [{ name, arguments: { ...args, finito: true } }] }];
