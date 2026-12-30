// #977: ciò che nel banco di lavoro dei Mazzi si fa col mouse si chiede alla chat, e il mazzo finisce uguale. Ogni azione
// si fa due volte su due mazzi gemelli, una col gesto e una a parole, e si confrontano i dati salvati.
// Modello finto: tests/helpers/mazziFinti.mjs; Scryfall finto nel main, nessuna rete.

import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { giriMazzi, giriVisti } from './helpers/mazziFinti.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';

const TASTO = process.platform === 'darwin' ? 'Meta' : 'Control';

async function mockScryfall(app) {
  await app.evaluate(() => {
    const carta = (id, name, cmc, type, extra = {}) => ({
      id, name, cmc, mana_cost: cmc ? `{${cmc}}` : '', type_line: type, colors: ['R'], color_identity: ['R'],
      image_uris: { normal: `https://cards.test/${id}.jpg`, art_crop: `https://cards.test/${id}-art.jpg` },
      prices: { eur: '0.50' }, legalities: { commander: 'legal' }, scryfall_uri: `https://scryfall.com/card/${id}`, ...extra,
    });
    const BY_ID = Object.fromEntries([
      carta('niv-1', 'Niv-Mizzet, Parun', 6, 'Legendary Creature — Dragon Wizard', { colors: ['U', 'R'], color_identity: ['U', 'R'] }),
      carta('bolt', 'Lightning Bolt', 1, 'Instant'),
      carta('shock', 'Shock', 1, 'Instant'),
      carta('spider', 'Hatchery Spider', 7, 'Creature — Spider'),
      carta('solemn', 'Solemn Simulacrum', 4, 'Artifact Creature — Golem', { colors: [], color_identity: [] }),
      carta('mountain', 'Mountain', 0, 'Basic Land — Mountain', { colors: [] }),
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
  });
}

const CARTE = [
  { scryfall_id: 'bolt', qty: 1, tags: ['danno'] },
  { scryfall_id: 'shock', qty: 1, tags: [] },
  { scryfall_id: 'spider', qty: 1, tags: [] },
  { scryfall_id: 'solemn', qty: 1, tags: ['draw', 'ramp'] },
  { scryfall_id: 'mountain', qty: 10, tags: ['terre'] },
];

const manda = (page, tipo, resto = {}) => page.evaluate(({ t, r }) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG[t], ...r }), { t: tipo, r: resto });

/** Un mazzo pronto (cinque carte e il commander), aperto nel banco. */
async function mazzo(page, nome, { raggruppamento = 'tipo' } = {}) {
  const c = await manda(page, 'DECKS_CREATE', { nome });
  await manda(page, 'DECKS_UPDATE', { deck: { ...c.deck, carte: CARTE, raggruppamento } });
  await manda(page, 'DECKS_SET_COMMANDER', { id: c.deck.id, scryfallId: 'niv-1' });
  await apri(page, c.deck.id);
  return c.deck.id;
}

async function apri(page, id) {
  await page.evaluate((i) => { location.hash = `#/deck/${encodeURIComponent(i)}`; }, id);
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain(encodeURIComponent(id));
}

const leggi = async (page, id) => (await manda(page, 'DECKS_GET', { id })).deck;
/** Ciò che del mazzo si vede e si salva, senza le date e gli id. */
const stato = async (page, id) => {
  const d = await leggi(page, id);
  return { commander: d.commander, carte: d.carte, raggruppamento: d.raggruppamento, nome: d.nome };
};

async function chiedi(page, testo) {
  const prima = await page.locator('.dk-msg-bot').count();
  await page.fill('#chatInput', testo);
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('.dk-msg-bot')).toHaveCount(prima + 1);
  await expect(page.locator('#chatWait')).toBeHidden({ timeout: 15_000 });
  return page.locator('.dk-msg-bot').last();
}

const riga = (page, id) => page.locator(`#deckList .dk-row[data-card-id="${id}"]`);

// La sequenza che la pagina riceve da un trascinamento vero (come tests/decks-drag-tag.spec.mjs).
const trascina = (page, id, gruppo) => page.evaluate(({ card, g }) => {
  const row = document.querySelector(`#deckList .dk-row[data-card-id="${card}"]`);
  const testa = [...document.querySelectorAll('.dk-group')].find((el) => el.dataset.group === g).querySelector('.dk-group-head');
  const opt = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: 40, clientY: 40 };
  row.dispatchEvent(new DragEvent('dragstart', opt));
  testa.dispatchEvent(new DragEvent('dragover', opt));
  testa.dispatchEvent(new DragEvent('drop', opt));
  row.dispatchEvent(new DragEvent('dragend', opt));
}, { card: id, g: gruppo });

async function fotografa(page, nome) {
  await page.waitForTimeout(1200);
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.screenshot({ path: `tests/.shots/decks-chat-azioni-${nome}-${tema}.png` });
  }
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('light'));
}

const un = (name, args) => [{ toolCalls: [{ name, arguments: { ...args, finito: true } }] }];

const AZIONI = [
  {
    nome: 'togliere una carta', testo: 'togli quella col ragno', giri: un('togli_carte', { carte: [{ nome: 'Hatchery Spider' }] }), dice: /Tolta.*Hatchery Spider/,
    async gesto(page) { await riga(page, 'spider').click({ button: 'right' }); await menuDi(page).scegli('Rimuovi'); },
  },
  {
    nome: 'spostare di gruppo', testo: 'metti Bolt fra le creature', giri: un('sposta_carte', { carte: [{ nome: 'Lightning Bolt' }], vista: 'tipo', gruppo: 'Creature' }), dice: /Spostata in «Creature»/,
    async gesto(page) { await trascina(page, 'bolt', 'Creature'); },
  },
  {
    nome: 'sostituire i tag', testo: 'Solemn solo fra le terre', giri: un('cambia_tag', { carte: [{ nome: 'Solemn Simulacrum' }], aggiungi: ['Terre'], sostituisci: true }), dice: /solo il tag «terre»/, raggruppamento: 'tag',
    async gesto(page) { await trascina(page, 'solemn', 'terre'); await menuDi(page).scegli('Sostituisci con'); },
  },
  {
    nome: 'cambiare raggruppamento', testo: 'raggruppa per costo', giri: un('cambia_vista', { per: 'cmc' }), dice: /raggruppate per costo/,
    async gesto(page) { await page.click('#groupBy'); await page.locator('.dk-ctxmenu .sn-select-option', { hasText: 'per costo di mana' }).click(); },
  },
  {
    nome: 'togliere il commander', testo: 'togli il commander', giri: un('togli_commander', {}), dice: /non è più il commander/,
    async gesto(page) { await page.locator('#commanderLine .dk-prose-card').click({ button: 'right' }); await menuDi(page).scegli('Rimuovi commander'); },
  },
  {
    nome: 'rinominare', testo: 'chiamalo il mazo della mamma', giri: un('rinomina_mazzo', { nome: 'Il mazzo della mamma' }), dice: /L'ho chiamato «Il mazzo della mamma»/,
    async gesto(page) {
      await page.click('#deckName');
      await page.locator('.dk-switcher .sn-select-option', { hasText: 'Rinomina' }).click();
      await page.fill('#deckNameEdit', 'Il mazzo della mamma');
      await page.press('#deckNameEdit', 'Enter');
    },
  },
];

test('ogni azione chiesta a parole lascia il mazzo come il gesto del mouse, e «Annulla» lo riporta com\'era', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  for (const a of AZIONI) {
    await test.step(a.nome, async () => {
      const colMouse = await mazzo(page, 'Prova', a);
      await expect(riga(page, 'spider')).toBeVisible();
      const prima = await stato(page, colMouse);
      await a.gesto(page);
      await expect.poll(() => stato(page, colMouse)).not.toEqual(prima);
      const voluto = await stato(page, colMouse);

      const aParole = await mazzo(page, 'Prova', a);
      await expect(riga(page, 'spider')).toBeVisible();
      await giriMazzi(app, a.giri);
      const t0 = Date.now();
      const bolla = await chiedi(page, a.testo);
      console.log(`${a.nome}: ${Date.now() - t0} ms senza il modello`);
      await expect(bolla).toContainText(a.dice);
      expect(await stato(page, aParole)).toEqual(voluto);
      // Un giro solo: per un'azione semplice il modello non viene richiamato a commentarla.
      expect(await giriVisti(app)).toHaveLength(1);

      const tasto = bolla.locator('[data-annulla]');
      await tasto.click();
      await expect(tasto).toHaveText('Rifai');
      expect(await stato(page, aParole)).toEqual(prima);
      await tasto.click();
      await expect(tasto).toHaveText('Annulla');
      expect(await stato(page, aParole)).toEqual(voluto);
    });
  }
});

test('spostare in un altro mazzo e duplicare: come dal menu, e «Annulla» rimette tutti e due i mazzi', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const altro = await mazzo(page, 'Mazzo B');
  const questo = await mazzo(page, 'Mazzo A');
  await expect(riga(page, 'mountain')).toBeVisible();
  await giriMazzi(app, un('altro_mazzo', { carte: [{ nome: 'Mountain' }], a: 'mazzo b', sposta: true }));
  const bolla = await chiedi(page, 'sposta le montagne nel mazzo b');
  await expect(bolla).toContainText('Spostata da «Mazzo A» a «Mazzo B»');
  await expect(riga(page, 'mountain')).toHaveCount(0);
  const montagne = async (id) => ((await leggi(page, id)).carte.find((c) => c.scryfall_id === 'mountain') || { qty: 0 }).qty;
  expect(await montagne(altro)).toBe(20);
  await bolla.locator('[data-annulla]').click();
  await expect(riga(page, 'mountain')).toBeVisible();
  expect([await montagne(questo), await montagne(altro)]).toEqual([10, 10]);

  await giriMazzi(app, un('duplica_mazzo', {}));
  const copia = await chiedi(page, 'fanne una copia');
  await copia.locator('[data-apri-mazzo]').click();
  await expect.poll(() => page.evaluate(() => location.hash)).not.toContain(encodeURIComponent(questo));
  await expect(page.locator('#deckNameText')).toContainText('Mazzo A');
  await expect(riga(page, 'mountain')).toBeVisible();
});

test('più richieste in fila: annullare un taglio vecchio lascia ciò che è venuto dopo, anche dopo una ricarica e da tastiera', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Prova');
  await expect(riga(page, 'bolt')).toBeVisible();
  await giriMazzi(app, [...un('togli_carte', { carte: [{ nome: 'Lightning Bolt' }] }), ...un('rinomina_mazzo', { nome: 'Rosso' })]);
  await chiedi(page, 'togli bolt');
  await chiedi(page, 'chiamalo Rosso');
  // Il turno dopo rivede l'azione come chiamata vera: letta come frase, il modello la imita e dice fatto senza farla.
  const secondo = (await giriVisti(app))[1];
  expect(secondo.flatMap((m) => m.tool_calls || []).map((c) => c.function.name)).toEqual(['togli_carte']);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('[data-annulla]')).toHaveCount(2);
  await page.locator('[data-annulla]').first().click();
  await expect(riga(page, 'bolt')).toBeVisible();
  // Torna coi suoi tag, e il nome nuovo resta.
  expect(await stato(page, id)).toMatchObject({ nome: 'Rosso', carte: expect.arrayContaining([CARTE[0]]) });

  // Una modifica col mouse si disfa coi tasti, e con Maiusc torna.
  await riga(page, 'shock').click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await expect(riga(page, 'shock')).toHaveCount(0);
  await page.locator('#chatInput').focus();
  await page.keyboard.press(`${TASTO}+z`);
  await expect(riga(page, 'shock')).toBeVisible();
  await page.keyboard.press(`${TASTO}+Shift+z`);
  await expect(riga(page, 'shock')).toHaveCount(0);

  // E a parole: il modello trova la modifica numerata nel contesto.
  await giriMazzi(app, un('annulla_modifica', {}));
  await chiedi(page, 'annulla');
  await expect(riga(page, 'shock')).toBeVisible();
  await fotografa(page, 'annulla');
});

test('esportare: il file nei Download ha le modifiche della stessa frase, e il riquadro dice se il mazzo è cambiato dopo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const cartella = cartellaTemporanea('filo-mazzi-');
  await app.evaluate((_e, d) => { process.env.FILO_DOWNLOAD_DIR = d; }, cartella);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Prova');
  await expect(riga(page, 'shock')).toBeVisible();
  await giriMazzi(app, [{ toolCalls: [
    { name: 'togli_carte', arguments: { carte: [{ nome: 'Shock' }] } },
    { name: 'rinomina_mazzo', arguments: { nome: 'Rosso' } },
    { name: 'esporta_mazzo', arguments: { finito: true } },
  ] }]);
  const bolla = await chiedi(page, 'togli shock, chiamalo Rosso ed esportalo');
  await expect(bolla.locator('.dk-file-nome')).toHaveText('Rosso.txt');
  await expect(bolla.locator('.dk-file-dati')).toContainText('14 carte');
  const testo = fs.readFileSync(path.join(cartella, 'Rosso.txt'), 'utf8');
  // Lo stesso testo del dialogo del menu.
  expect(testo).toBe((await manda(page, 'DECKS_EXPORT', { id })).text);
  expect(testo).toContain('10 Mountain');
  expect(testo).not.toContain('Shock');
  await fotografa(page, 'file');

  await riga(page, 'bolt').click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await expect(bolla.locator('.dk-file')).toContainText('Il mazzo è cambiato da allora.');
  await bolla.locator('[data-file-rifai]').click();
  await expect(bolla.locator('.dk-file-nome')).not.toHaveText('Rosso.txt');
  expect(fs.readdirSync(cartella)).toHaveLength(2);
  expect(fs.readFileSync(path.join(cartella, 'Rosso.txt'), 'utf8')).toBe(testo);
});

test('eliminare a parole chiede conferma: finché non arriva il mazzo resta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Da buttare');
  await expect(riga(page, 'shock')).toBeVisible();
  await giriMazzi(app, [{ toolCalls: [{ name: 'elimina_mazzo', arguments: {} }] }, { text: '' }]);
  await page.fill('#chatInput', 'elimina questo mazzo');
  await page.press('#chatInput', 'Enter');
  await clickConfirm(page, 'cancel', { timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect((await leggi(page, id)).nome).toBe('Da buttare');
  await fotografa(page, 'elimina');
  // Dopo un no la risposta tiene il suo tasto.
  await page.locator('[data-elimina-mazzo]').click();
  await clickConfirm(page, 'ok');
  await expect(page.locator('#screenLibrary')).toBeVisible();
  await expect(page.locator('#deckGrid')).not.toContainText('Da buttare');
});
