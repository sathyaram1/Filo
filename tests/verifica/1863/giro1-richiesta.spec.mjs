// #1863, giro 1: la richiesta rifatta coi numeri della segnalazione (1.100 carte trovate, 1.050 lette, 12 tenute).
// Modello, giudice e Scryfall finti nel main; la ricerca, la lista e il salvataggio sono quelli di produzione.

import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';

const PAGINA = 175;
const TENUTE = [3, 40, 90, 200, 260, 333, 480, 600, 701, 850, 999, 1040];

async function finto(app, giri, { totale = 1100, ritardoMs = 60, tenute = TENUTE } = {}) {
  await app.evaluate((_e, o) => {
    const carta = (n) => ({
      id: `c-${n}`, name: `Carta numero ${n}.`, cmc: 1 + Math.floor(n / 200), mana_cost: '{R}', type_line: 'Creature — Goblin', oracle_text: 'Haste',
      colors: ['R'], color_identity: ['R'], image_uris: { normal: `https://cards.test/${n}.jpg`, art_crop: `https://cards.test/${n}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${n}`,
    });
    const niv = { ...carta(0), id: 'niv-1', name: 'Niv-Mizzet, Parun', type_line: 'Legendary Creature — Dragon Wizard', color_identity: ['U', 'R'] };
    globalThis.__richieste = [];
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      globalThis.__richieste.push(u.pathname + u.search);
      const ok = (body) => ({ ok: true, status: 200, json: async () => body });
      if (u.pathname === '/cards/search') {
        const p = Number(u.searchParams.get('page') || '1');
        const da = (p - 1) * o.PAGINA + 1;
        const data = Array.from({ length: Math.max(0, Math.min(o.PAGINA, o.totale - da + 1)) }, (_, i) => carta(da + i));
        return ok({ data, has_more: p * o.PAGINA < o.totale, total_cards: o.totale });
      }
      if (u.pathname === '/symbology') return ok({ data: [] });
      const id = u.pathname.replace('/cards/', '');
      if (id === 'niv-1') return ok(niv);
      return /^c-\d+$/.test(id) ? ok(carta(Number(id.slice(2)))) : { ok: false, status: 404, json: async () => ({ object: 'error' }) };
    });
    globalThis.__giudice = [];
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (args) => {
      const prompt = String(args.messages[args.messages.length - 1].content || '');
      if (!/CARTE CANDIDATE/.test(prompt)) return vero(args);
      globalThis.__giudice.push(prompt);
      await new Promise((r) => setTimeout(r, o.ritardoMs * globalThis.__giudice.length));
      const keep = prompt.split('\n').filter((l) => /^\d+\. /.test(l) && o.tenute.some((n) => l.includes(`Carta numero ${n}.`))).map((l) => Number(l.split('.')[0]));
      return { text: JSON.stringify({ keep }), model: args.attempts[0].model, provider: args.attempts[0].provider, usage: {} };
    };
  }, { PAGINA, totale, ritardoMs, tenute });
  await giriMazzi(app, giri);
}

async function mazzo(openTab, commander = true) {
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  if (commander) {
    await page.evaluate(() => chrome.runtime.sendMessage({
      type: window.SN_MSG.MSG.DECKS_SET_COMMANDER, id: decodeURIComponent(location.hash.replace('#/deck/', '')), scryfallId: 'niv-1',
    }));
  }
  return page;
}

async function chiedi(page, testo) {
  const bolle = page.locator('.dk-msg-bot');
  const prima = await bolle.count();
  await page.fill('#chatInput', testo);
  await page.press('#chatInput', 'Enter');
  await expect(bolle).toHaveCount(prima + 1);
  await expect(bolle.nth(prima)).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 });
  return bolle.nth(prima);
}

const cerca = (args) => ({ toolCalls: [{ name: 'cerca_carte', arguments: args }] });

test('1.100 carte: le tenute crescono solo in fondo, le 1.038 scartate si contano, si aprono e si riaprono dopo la ricarica', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await finto(app, [cerca({ query: 'o:haste', criterio: 'fa guadagnare haste', titolo: 'carte che danno haste' }), { text: 'Ecco.' }]);
  const page = await mazzo(openTab);
  await page.evaluate(() => {
    window.__viste = [];
    new MutationObserver(() => {
      const b = [...document.querySelectorAll('.dk-msg-bot')].pop();
      if (!b) return;
      const ids = [...b.querySelectorAll('.dk-cardlist:not(.dk-discarded) .dk-row')].map((r) => r.dataset.cardId).join(' ');
      const attesa = b.getAttribute('aria-busy') === 'true';
      const u = window.__viste.at(-1);
      if (!u || u.ids !== ids) window.__viste.push({ ids, attesa, t: performance.now() });
    }).observe(document.querySelector('#chatLog'), { childList: true, subtree: true, attributes: true });
  });
  const bolla = await chiedi(page, 'carte che danno haste');
  const viste = (await page.evaluate(() => window.__viste)).filter((v) => v.ids);
  console.log('stati della lista:', viste.map((v) => `${v.ids.split(' ').length}${v.attesa ? ' in attesa' : ''} @${Math.round(v.t)}`).join(' | '));
  expect(viste.filter((v) => v.attesa).length).toBeGreaterThan(2);
  for (let i = 1; i < viste.length; i += 1) expect(viste[i].ids.startsWith(viste[i - 1].ids)).toBe(true);
  await expect(bolla.locator('.dk-row')).toHaveCount(12);
  await expect(bolla).toContainText(/1\.?038/);
  console.log('testo:', await bolla.locator('.dk-msg-text').innerText());

  const comando = bolla.locator('.dk-discarded-toggle');
  await expect(comando).toHaveText(/Mostra anche le 1\.038 scartate/);
  await comando.click();
  await expect(bolla.locator('.dk-discarded .dk-row')).toHaveCount(1038);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/v1863-aperte.png' });

  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate(() => { globalThis.__richieste = []; });
  const riaperta = page.locator('.dk-msg-bot').last();
  await expect(riaperta.locator('.dk-row')).toHaveCount(12);
  const t0 = Date.now();
  await riaperta.locator('.dk-discarded-toggle').click();
  await expect(riaperta.locator('.dk-discarded .dk-row')).toHaveCount(1038, { timeout: 60_000 });
  console.log('riaperte in ms', Date.now() - t0, 'richieste', await app.evaluate(() => globalThis.__richieste.length));
  await expect(riaperta.locator('.dk-discarded .dk-row-name').first()).toContainText('Carta numero');
});

test('seguiti in sintassi: due di fila si controllano con la richiesta a parole; uno scritto e partito uguale no; uno allargato dal modello sì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await finto(app, [
    cerca({ query: 'o:haste', criterio: 'fa guadagnare haste', titolo: 'carte che danno haste' }), { text: 'Ecco.' },
    cerca({ query: 'o:haste cmc<=3' }), { text: 'Ristretta.' },
    cerca({ query: 'o:haste cmc<=3 pow>=3' }), { text: 'Ristretta ancora.' },
    cerca({ query: 't:goblin cmc=1' }), { text: 'Goblin.' },
    cerca({ query: '(t:elf or t:druid)' }), { text: 'Allargata.' },
  ], { totale: 30, ritardoMs: 1, tenute: [3, 7] });
  const page = await mazzo(openTab);
  const n = () => app.evaluate(() => globalThis.__giudice.length);
  await chiedi(page, 'carte che danno haste');
  expect(await n()).toBe(1);
  const b2 = await chiedi(page, 'cmc<=3');
  expect(await n()).toBe(2);
  await expect(b2.locator('.dk-cardlist .dk-row')).toHaveCount(2);
  await chiedi(page, 'pow>=3');
  const g = await app.evaluate(() => globalThis.__giudice);
  expect(g).toHaveLength(3);
  for (const pezzo of ['carte che danno haste', 'cmc<=3', 'pow>=3']) expect(g[2]).toContain(pezzo);
  const uguale = await chiedi(page, 't:goblin cmc=1');
  expect(await n()).toBe(3);
  await expect(uguale.locator('.dk-row')).toHaveCount(30);
  await expect(uguale.locator('.dk-discarded-toggle')).toHaveCount(0);
  await chiedi(page, 't:elf');
  expect(await n()).toBe(4);
});

test('la ricerca esatta: il modello la legge dopo la ricarica, e apre proprio quella; una lista senza ricerca non apre niente', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await finto(app, [
    cerca({ query: 'o:haste', criterio: 'fa guadagnare haste', titolo: 'carte che danno haste', ordine: 'price' }), { text: 'Ecco.' },
    { text: 'Ho usato la ricerca scritta lì.' },
    { toolCalls: [{ name: 'apri_ricerca', arguments: { risposta: 1 } }] }, { text: 'Aperta.' },
    { toolCalls: [{ name: 'apri_ricerca', arguments: { risposta: 7 } }] }, { text: 'Non c\'è.' },
  ], { totale: 30, ritardoMs: 1, tenute: [3, 7] });
  const page = await mazzo(openTab);
  await chiedi(page, 'carte che danno haste, per prezzo');
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-row')).toHaveCount(2);
  await chiedi(page, 'che ricerca hai usato?');
  const visto = (await giriVisti(app)).at(-1).map((m) => String(m.content || '')).join('\n');
  expect(visto).toContain('o:haste id<=UR');
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperti = [];
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w._filoTabs) continue;
      w._filoTabs.openTab = (url) => { globalThis.__aperti.push(String(url)); return null; };
    }
  });
  await chiedi(page, 'aprimela su Scryfall');
  const giusta = `https://scryfall.com/search?q=${encodeURIComponent('o:haste id<=UR')}&order=eur&dir=asc`;
  await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([giusta]);
  await chiedi(page, 'apri la settima');
  expect(await app.evaluate(() => globalThis.__aperti)).toEqual([giusta]);
});

test('senza commander e con una lista sola di scartate: la chat regge anche il microfono nella libreria', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await finto(app, [cerca({ query: 'o:haste', criterio: 'x' }), { text: 'Niente.' }], { totale: 5, ritardoMs: 1, tenute: [] });
  const page = await mazzo(openTab, false);
  await expect(page.locator('#chatForm .sn-voce-btn')).toBeVisible();
  const b = await chiedi(page, 'carte che danno haste');
  await expect(b.locator('.dk-discarded-toggle')).toHaveText('Mostra anche le 5 scartate');
  await b.locator('.dk-discarded-toggle').click();
  await expect(b.locator('.dk-discarded .dk-row')).toHaveCount(5);
  await page.screenshot({ path: 'tests/.shots/v1863-tutte.png' });
  await page.evaluate(() => { location.hash = '#/'; });
  await expect(page.locator('#screenLibrary')).toBeVisible();
  await page.locator('#screenLibrary').waitFor();
  await page.evaluate(() => { history.back(); });
  await expect(page.locator('#chatForm .sn-voce-btn')).toHaveCount(1);
});
