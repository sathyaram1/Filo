// Un mazzo Commander grande per le prove della pagina dei mazzi: carte finte servite da un fetch di Scryfall finto
// (niente rete), seminate nel mazzo con i moduli della pagina. Lo usano gli spec di scroll, frecce e reattività.

import { expect } from '@playwright/test';

const TIPI = [
  ['Creature — Elf', '{1}{G}', 2, ['G']],
  ['Instant', '{U}', 1, ['U']],
  ['Sorcery', '{2}{B}', 3, ['B']],
  ['Artifact', '{3}', 3, []],
  ['Enchantment', '{1}{W}', 2, ['W']],
  ['Creature — Dragon', '{4}{R}{R}', 6, ['R']],
  ['Basic Land — Forest', '', 0, []],
];

// `n` carte distinte, id `mg-000`…, coi tipi a giro: i gruppi per tipo hanno tutti una decina di righe.
export function carteFinte(n, prefisso = 'mg') {
  const out = {};
  for (let i = 0; i < n; i += 1) {
    const id = `${prefisso}-${String(i).padStart(3, '0')}`;
    const [type, mana, cmc, colors] = TIPI[i % TIPI.length];
    out[id] = {
      id, name: `${prefisso === 'mg' ? 'Carta' : 'Extra'} ${String(i).padStart(3, '0')}`, mana_cost: mana, cmc,
      type_line: type, colors, color_identity: colors,
      image_uris: { normal: `https://cards.test/${id}.jpg`, art_crop: `https://cards.test/${id}-art.jpg` },
      prices: { eur: (0.1 + (i % 17) / 10).toFixed(2) }, legalities: { commander: 'legal' },
      scryfall_uri: `https://scryfall.com/card/${id}`,
      oracle_text: type.startsWith('Basic Land') ? '({T}: Add {G}.)' : 'Testo di prova.',
      produced_mana: type.startsWith('Basic Land') ? ['G'] : undefined,
    };
  }
  return out;
}

// Il fetch finto di Scryfall nel main; conta le richieste per carta in `globalThis.__mgRichieste`.
export async function scryfallFinto(app, carte) {
  await app.evaluate((_e, json) => {
    const CARDS = JSON.parse(json);
    globalThis.__mgRichieste = 0;
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      let body = null;
      const m = /^\/cards\/([^/]+)$/.exec(u.pathname);
      if (m && CARDS[decodeURIComponent(m[1])]) { globalThis.__mgRichieste += 1; body = CARDS[decodeURIComponent(m[1])]; }
      else if (u.pathname === '/symbology') body = { data: [] };
      if (!body) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => body };
    });
  }, JSON.stringify(carte));
}

// Carte già in cache, come in un mazzo aperto altre volte: la prova misura la pagina, non la coda di Scryfall.
export async function carteInCache(app, carte, { vecchieDiOre = 0 } = {}) {
  await app.evaluate(async (_e, { json, ore }) => {
    const KEY = globalThis.SN_CONST.STORAGE_KEYS.SCRYFALL_CARDS;
    const res = await chrome.storage.local.get(KEY);
    const map = (res && res[KEY]) || {};
    const t = Date.now() - ore * 3600 * 1000;
    const Q = globalThis.SN_SCRYFALL_Q;
    for (const raw of Object.values(JSON.parse(json))) map[raw.id] = { card: Q.simplifyCard(raw), fetchedAt: t };
    await chrome.storage.local.set({ [KEY]: map });
  }, { json: JSON.stringify(carte), ore: vecchieDiOre });
}

// Crea un mazzo nuovo con le carte date (una copia l'una) e lo riapre: torna l'id.
export async function mazzoCon(page, ids) {
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  const deckId = await page.evaluate(() => decodeURIComponent(location.hash.replace('#/deck/', '')));
  await page.evaluate(async ({ id, ids }) => {
    const { MSG } = window.SN_MSG;
    const r = await chrome.runtime.sendMessage({ type: MSG.DECKS_GET, id });
    let deck = r.deck;
    for (const cid of ids) deck = window.SN_DECKS.addCard(deck, cid).deck;
    await chrome.runtime.sendMessage({ type: MSG.DECKS_UPDATE, deck });
  }, { id: deckId, ids });
  await page.evaluate(() => location.reload());
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#deckList .dk-row')).toHaveCount(ids.length, { timeout: 30_000 });
  return deckId;
}

// Il contenitore che scorre la lista del mazzo.
export const CORPO_LISTA = '#colDeck .dk-col-body';
