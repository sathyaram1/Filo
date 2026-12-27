// #1269: la ricerca carte nella chat dei Mazzi. Scartate contate e apribili, carte man mano, seguiti in sintassi
// controllati con la richiesta di prima, ricerca esatta detta e aperta. Modello, giudice e Scryfall finti nel main.

import { test, expect } from './fixtures/electron.mjs';
import { giriMazzi, giriVisti } from './helpers/mazziFinti.mjs';

const GUIDE = { id: 'guide-1', name: 'Goblin Guide', cmc: 1, type: 'Creature — Goblin Scout', oracle: 'Haste' };
const HAMMER = { id: 'hammer-1', name: 'Hammer of Purphoros', cmc: 3, type: 'Legendary Enchantment Artifact', oracle: 'Creatures you control have haste.' };
const FERVOR = { id: 'fervor-1', name: 'Fervor', cmc: 3, type: 'Enchantment', oracle: 'Creatures you control have haste.' };
const SPIKER = { id: 'spiker-1', name: 'Boggart Brute', cmc: 4, type: 'Creature — Goblin', oracle: 'Haste' };

// `pagine`: le carte di ogni pagina di Scryfall. `scarta`: i nomi che il giudice toglie. `ferme`: quali chiamate al
// giudice (dalla prima, 1) e quali pagine aspettano `__via()`, così la prova vede cosa c'è a schermo nel frattempo.
async function finto(app, { pagine, scarta = [], chiamateFerme = false, pagineFerme = false, giri }) {
  await app.evaluate((_e, o) => {
    const carta = (c) => ({
      id: c.id, name: c.name, cmc: c.cmc, mana_cost: `{${c.cmc}}`, type_line: c.type || 'Artifact', oracle_text: c.oracle || '',
      colors: ['R'], color_identity: c.identity || ['R'], image_uris: { normal: `https://cards.test/${c.id}.jpg`, art_crop: `https://cards.test/${c.id}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${c.id}`,
    });
    const pagine = o.pagine.map((p) => p.map(carta));
    const niv = carta({ id: 'niv-1', name: 'Niv-Mizzet, Parun', cmc: 6, type: 'Legendary Creature — Dragon Wizard', identity: ['U', 'R'] });
    const perId = Object.fromEntries([niv, ...pagine.flat()].map((c) => [c.id, c]));
    const cancello = new Promise((r) => { globalThis.__via = r; });
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      const ok = (body) => ({ ok: true, status: 200, json: async () => body });
      if (u.pathname === '/cards/search') {
        const n = Number(u.searchParams.get('page') || '1');
        if (o.pagineFerme && n > 1) await cancello;
        return ok({ data: pagine[n - 1] || [], has_more: n < pagine.length, total_cards: pagine.flat().length });
      }
      if (u.pathname === '/symbology') return ok({ data: [] });
      const una = perId[u.pathname.replace('/cards/', '')];
      return una ? ok(una) : { ok: false, status: 404, json: async () => ({ object: 'error' }) };
    });
    globalThis.__giudice = [];
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (args) => {
      const prompt = String(args.messages[args.messages.length - 1].content || '');
      if (!/CARTE CANDIDATE/.test(prompt)) return vero(args);
      globalThis.__giudice.push(prompt);
      if (o.chiamateFerme && globalThis.__giudice.length > 1) await cancello;
      const keep = prompt.split('\n').filter((l) => /^\d+\. /.test(l) && !o.scarta.some((nome) => l.includes(nome))).map((l) => Number(l.split('.')[0]));
      return { text: JSON.stringify({ keep }), model: args.attempts[0].model, provider: args.attempts[0].provider, usage: {} };
    };
  }, { pagine, scarta, chiamateFerme, pagineFerme });
  await giriMazzi(app, giri);
}

async function mazzoIzzet(openTab) {
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  const r = await page.evaluate(() => chrome.runtime.sendMessage({
    type: window.SN_MSG.MSG.DECKS_SET_COMMANDER, id: decodeURIComponent(location.hash.replace('#/deck/', '')), scryfallId: 'niv-1',
  }));
  expect(r && r.ok).toBe(true);
  return page;
}

// Scrive e aspetta la risposta intera: la bolla di questo turno.
async function chiedi(page, testo) {
  const bolle = page.locator('.dk-msg-bot');
  const prima = await bolle.count();
  await page.fill('#chatInput', testo);
  await page.press('#chatInput', 'Enter');
  await expect(bolle).toHaveCount(prima + 1);
  await expect(bolle.nth(prima)).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  return bolle.nth(prima);
}

async function fotografa(page, nome) {
  await page.waitForTimeout(1200);
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.screenshot({ path: `tests/.shots/decks-chat-ricerca-${nome}-${tema}.png` });
  }
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('light'));
}

const CERCA_HASTE = { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:haste', criterio: 'fa guadagnare haste ad altre creature', titolo: 'carte che danno haste' } }] };

test('le scartate: la risposta dice quante, e il comando in fondo alla lista le apre segnate, anche riaprendo la chat', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await finto(app, { pagine: [[GUIDE, HAMMER, FERVOR, SPIKER]], scarta: ['Goblin Guide', 'Boggart Brute'], giri: [CERCA_HASTE, { text: 'Ecco cosa ho trovato.' }] });
  const page = await mazzoIzzet(openTab);
  const bolla = await chiedi(page, 'carte che danno haste');

  await expect(bolla.locator('.dk-row-name')).toHaveText(['Hammer of Purphoros', 'Fervor']);
  await expect(bolla.locator('.dk-msg-text')).toContainText('Ho scartato 2 carte che non rispettano la richiesta.');
  const comando = bolla.getByRole('button', { name: 'Mostra anche le 2 scartate' });
  await expect(comando).toBeVisible();
  // In fondo alla lista, sotto l'ultima riga.
  const [sotto, lista] = [await comando.boundingBox(), await bolla.locator('.dk-cardlist').boundingBox()];
  expect(sotto.y).toBeGreaterThanOrEqual(lista.y + lista.height - 1);
  await fotografa(page, 'scartate-chiuse');

  await comando.click();
  const scartate = bolla.locator('.dk-discarded .dk-row');
  await expect(scartate).toHaveCount(2);
  await expect(scartate.nth(0)).toContainText('Goblin Guide');
  await expect(scartate.nth(0)).toContainText('scartata');
  await expect(scartate.nth(1)).toContainText('Boggart Brute');
  // Le tenute restano senza segno, nella loro lista.
  await expect(bolla.locator('.dk-cardlist:not(.dk-discarded)')).not.toContainText('scartata');
  await fotografa(page, 'scartate-aperte');
  // Una scartata per sbaglio si aggiunge come le altre.
  await scartate.nth(0).locator('[data-add]').click();
  await expect(scartate.nth(0).locator('[data-add]')).toHaveAttribute('data-in', '1');

  await bolla.getByRole('button', { name: 'Nascondi le 2 scartate' }).click();
  await expect(scartate).toHaveCount(0);

  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  const riaperta = page.locator('.dk-msg-bot').last();
  await riaperta.getByRole('button', { name: 'Mostra anche le 2 scartate' }).click();
  await expect(riaperta.locator('.dk-discarded .dk-row-name')).toHaveText(['Goblin Guide', 'Boggart Brute']);
});

test('tutte scartate: niente lista, ma il comando le fa vedere lo stesso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await finto(app, { pagine: [[GUIDE]], scarta: ['Goblin Guide'], giri: [CERCA_HASTE, { text: 'Niente di adatto.' }] });
  const page = await mazzoIzzet(openTab);
  const bolla = await chiedi(page, 'carte che danno haste');
  await expect(bolla.locator('.dk-row')).toHaveCount(0);
  await bolla.getByRole('button', { name: 'Mostra anche la scartata' }).click();
  await expect(bolla.locator('.dk-discarded .dk-row')).toContainText('Goblin Guide');
});

const molte = (n, da, cmc) => Array.from({ length: n }, (_, i) => ({ id: `c-${da + i}`, name: `Carta ${da + i}`, cmc }));
const righe = (bolla) => bolla.locator('.dk-cardlist .dk-row').evaluateAll((r) => r.map((x) => x.dataset.cardId));

test('le carte arrivano man mano: le prime si vedono mentre i controlli girano, e poi non si spostano', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  // 120 carte in tre gruppi di controlli: il primo risponde subito, gli altri aspettano.
  await finto(app, { pagine: [molte(120, 1, 2)], scarta: ['Carta 3 '], chiamateFerme: true, giri: [CERCA_HASTE, { text: 'Ecco.' }] });
  const page = await mazzoIzzet(openTab);
  await page.fill('#chatInput', 'carte che danno haste');
  await page.press('#chatInput', 'Enter');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-row').first()).toBeVisible({ timeout: 15_000 });
  await expect(bolla).toHaveAttribute('aria-busy', 'true');
  const prime = await righe(bolla);
  expect(prime.length).toBeGreaterThan(0);
  expect(prime.length).toBeLessThanOrEqual(50);
  await fotografa(page, 'man-mano');
  // La riga che l'utente ha davanti è la stessa, non una rifatta uguale, e sta nello stesso punto.
  const dove = await bolla.locator('.dk-row').nth(4).evaluate((r) => { r.dataset.mia = '1'; return r.getBoundingClientRect().top - r.parentElement.getBoundingClientRect().top; });

  await app.evaluate(() => globalThis.__via());
  await expect.poll(() => righe(bolla).then((r) => r.length), { timeout: 15_000 }).toBeGreaterThan(100);
  expect((await righe(bolla)).slice(0, prime.length)).toEqual(prime);
  await expect(bolla).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  expect((await righe(bolla)).slice(0, prime.length)).toEqual(prime);
  const poi = await bolla.locator('.dk-row').nth(4).evaluate((r) => r.getBoundingClientRect().top - r.parentElement.getBoundingClientRect().top);
  expect(Math.abs(poi - dove)).toBeLessThanOrEqual(1);
});

test('la prima pagina si controlla mentre Scryfall manda le altre', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await finto(app, { pagine: [molte(60, 1, 1), molte(20, 61, 2)], pagineFerme: true, giri: [CERCA_HASTE, { text: 'Ecco.' }] });
  const page = await mazzoIzzet(openTab);
  await page.fill('#chatInput', 'carte che danno haste');
  await page.press('#chatInput', 'Enter');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-row').first()).toBeVisible({ timeout: 15_000 });
  await expect(bolla).toHaveAttribute('aria-busy', 'true');
  await app.evaluate(() => globalThis.__via());
  await expect(bolla).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  await expect(bolla.locator('.dk-cardlist .dk-row')).toHaveCount(80);
});

test('fermata a metà: le carte già arrivate restano nella bolla', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await finto(app, { pagine: [molte(120, 1, 2)], chiamateFerme: true, giri: [CERCA_HASTE, { text: 'Ecco.' }] });
  const page = await mazzoIzzet(openTab);
  await page.fill('#chatInput', 'carte che danno haste');
  await page.press('#chatInput', 'Enter');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-row').first()).toBeVisible({ timeout: 15_000 });
  const prime = await righe(bolla);
  await page.click('#chatStop');
  await expect(bolla).toContainText('Risposta fermata.');
  expect(await righe(bolla)).toEqual(prime);
});

async function seguito(app, openTab, sintassi) {
  await finto(app, {
    pagine: [[GUIDE, HAMMER]], scarta: ['Goblin Guide'],
    giri: [CERCA_HASTE, { text: 'Ecco.' }, { toolCalls: [{ name: 'cerca_carte', arguments: { query: `o:haste ${sintassi}` } }] }, { text: 'Ristretta.' }],
  });
  const page = await mazzoIzzet(openTab);
  await chiedi(page, 'carte che danno haste');
  const bolla = await chiedi(page, sintassi);
  await expect(bolla.locator('.dk-row-name')).toHaveText(['Hammer of Purphoros']);
  const giudice = await app.evaluate(() => globalThis.__giudice);
  expect(giudice).toHaveLength(2);
  expect(giudice[1]).toContain('carte che danno haste');
  expect(giudice[1]).toContain(sintassi);
}

test('un seguito sul costo in sintassi si controlla con la richiesta di prima', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await seguito(app, openTab, 'cmc<=3');
});

test('un seguito sul tipo in sintassi si controlla con la richiesta di prima', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await seguito(app, openTab, 't:creature');
});

test('la ricerca esatta arriva al modello, che la dice e la apre su Scryfall come il tasto destro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await finto(app, {
    pagine: [[HAMMER, FERVOR]],
    giri: [CERCA_HASTE, { text: 'Ecco.' }, { toolCalls: [{ name: 'apri_ricerca', arguments: {} }] }, { text: 'Aperta.' }],
  });
  const page = await mazzoIzzet(openTab);
  const prima = await chiedi(page, 'carte che danno haste');
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperti = [];
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w._filoTabs) continue;
      const vera = w._filoTabs.openTab.bind(w._filoTabs);
      w._filoTabs.openTab = (url, ...resto) => {
        if (/scryfall\.com\/search/.test(String(url))) { globalThis.__aperti.push(String(url)); return null; }
        return vera(url, ...resto);
      };
    }
  });
  await chiedi(page, 'aprimela su Scryfall');
  const contesto = (await giriVisti(app))[2].map((m) => String(m.content || '')).join('\n');
  expect(contesto).toContain('o:haste id<=UR');
  const giusta = `https://scryfall.com/search?q=${encodeURIComponent('o:haste id<=UR')}&order=cmc&dir=asc`;
  await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([giusta]);
  // Lo stesso indirizzo del tasto destro sulla riga della lista.
  await prima.locator('.dk-list-summary').click({ button: 'right' });
  await page.locator('.dk-ctxmenu .sn-select-option', { hasText: 'Apri la ricerca su Scryfall' }).click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([giusta, giusta]);
});
