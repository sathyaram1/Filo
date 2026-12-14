// #976 e #1372: la chat dei Mazzi sul motore a strumenti della chat principale. Il modello chiama uno strumento, ne
// legge l'esito e decide il successivo; vede le liste delle risposte di prima nell'ordine a schermo; e mentre lavora la
// colonna mostra il filo dell'attesa della home: un nodo per giro di azioni, il gomitolo alla risposta.
// Modello finto: tests/helpers/mazziFinti.mjs; Scryfall finto nel main, nessuna rete.

import { test, expect } from './fixtures/electron.mjs';
import { giriMazzi, giriVisti } from './helpers/mazziFinti.mjs';

// Cinque carte rosse, mandate da Scryfall in disordine: a schermo vanno per costo di mana.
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
    globalThis.__scryRequests = [];
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      globalThis.__scryRequests.push(String(url));
      const u = new URL(String(url));
      let body = null;
      if (u.pathname === '/cards/search') {
        // La query «sbagliata» del modello: Scryfall la rifiuta col suo motivo, come fa davvero.
        if (/o:\(/.test(u.searchParams.get('q') || '')) {
          return { ok: false, status: 400, json: async () => ({ object: 'error', details: 'Unmatched parenthesis in search expression.' }) };
        }
        body = { data: CARTE, has_more: false, total_cards: CARTE.length };
      } else if (u.pathname === '/cards/named') {
        const q = String(u.searchParams.get('fuzzy') || u.searchParams.get('exact') || '').toLowerCase();
        body = Object.values(BY_ID).find((c) => c.name.toLowerCase() === q) || null;
      } else if (BY_ID[u.pathname.replace('/cards/', '')]) body = BY_ID[u.pathname.replace('/cards/', '')];
      else if (u.pathname === '/symbology') body = { data: [] };
      if (!body) return { ok: false, status: 404, json: async () => ({ object: 'error' }) };
      return { ok: true, status: 200, json: async () => body };
    });
    // Il giudice tiene tutte le carte: qui si prova il giro degli strumenti, non il filtro.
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

// La colonna della chat nei due temi, da guardare (tests/.shots/, non tracciata).
async function fotografa(page, nome, { fermo = true } = {}) {
  // Il gomitolo che si avvolge o si srotola dura meno di un secondo: si fotografa il filo fermo.
  if (fermo) await page.waitForTimeout(1200);
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.locator('#colChat').screenshot({ path: `tests/.shots/decks-chat-strumenti-${nome}-${tema}.png` });
  }
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('light'));
}

const carteDelMazzo = (page) => page.locator('#deckList .dk-row[data-card-id]').evaluateAll((els) => els.map((e) => e.dataset.cardId).sort());

test('due strumenti in fila: l\'esito della ricerca decide cosa aggiungere, e il filo fa due nodi e poi il gomitolo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { reasoning: 'Cerco le carte veloci.', toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:haste', criterio: 'danno fretta', titolo: 'carte veloci' } }] },
    // La seconda carta che l'esito della ricerca elenca, nell'ordine in cui la vede l'utente.
    { ritardoMs: 1500, reasoning: 'Aggiungo la seconda.', toolCalls: [{ name: 'aggiungi_carte', arguments: { carte: [{ id: '$esito2' }] } }] },
    { ritardoMs: 1500, text: 'Ho aggiunto [[Shock]], la seconda della lista.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await nuovoMazzo(page);
  await scrivi(page, 'trova carte veloci e aggiungi la seconda');

  const bolla = page.locator('.dk-msg-bot').last();
  // Mentre lavora: il blocco della home, un nodo per il giro della ricerca, poi uno per quello dell'aggiunta.
  await expect(bolla.locator('.dash-activity')).toBeVisible();
  await expect(bolla.locator('.dash-activity-nodo')).toHaveCount(1, { timeout: 10_000 });
  await expect(bolla.locator('.dash-activity-nodo')).toHaveCount(2, { timeout: 10_000 });
  await expect(bolla.locator('.dash-activity')).not.toHaveAttribute('data-filo', 'gomitolo');
  await fotografa(page, 'lavoro', { fermo: false });
  // Alla risposta il filo si avvolge: una riga sola, col riassunto di cosa ha fatto.
  await expect(bolla.locator('.dash-activity')).toHaveAttribute('data-filo', 'gomitolo', { timeout: 10_000 });
  await expect(bolla.locator('.dash-activity-label')).toContainText('Ha cercato carte e aggiunto carte al mazzo');
  await expect(bolla.locator('.dk-msg-text')).toContainText('Ho aggiunto Shock');
  // Il vecchio blocco del ragionamento non c'è più.
  await expect(page.locator('.dk-cot')).toHaveCount(0);

  // L'esito del primo strumento è arrivato al modello coi nomi e gli id nell'ordine a schermo, e il secondo l'ha usato.
  const giri = await giriVisti(app);
  expect(giri).toHaveLength(3);
  const esito = giri[1].filter((m) => m.role === 'tool').map((m) => m.content).join('\n');
  expect(esito).toMatch(/1\. Lightning Bolt \[id: c1\]\n2\. Shock \[id: c2\]/);
  await expect.poll(() => carteDelMazzo(page)).toEqual(['c2']);
  // La lista della bolla sono le carte aggiunte, col ✓ che le toglie.
  await expect(bolla.locator('.dk-cardlist [data-add="c2"]')).toHaveAttribute('data-in', '1');

  // Srotolato, il gomitolo mostra i due nodi coi loro titoli.
  await bolla.locator('.dash-activity-head').click();
  await expect(bolla.locator('.dash-activity')).toHaveAttribute('data-filo', 'srotolato');
  await expect(bolla.locator('.dash-activity-seg-label').first()).toContainText('Cercate carte');
  await expect(bolla.locator('.dash-activity-seg-label').nth(1)).toContainText('Aggiunte carte al mazzo · Shock');
  await fotografa(page, 'srotolato');
  await bolla.locator('.dash-activity-head').click();
  await expect(bolla.locator('.dash-activity')).toHaveAttribute('data-filo', 'gomitolo');
  await fotografa(page, 'gomitolo');

  // Ricaricata la pagina, la bolla ridisegna il suo lavoro già avvolto.
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  const riaperta = page.locator('.dk-msg-bot').last();
  await expect(riaperta.locator('.dash-activity')).toHaveAttribute('data-filo', 'gomitolo', { timeout: 10_000 });
  await expect(riaperta.locator('.dash-activity-label')).toContainText('Ha cercato carte e aggiunto carte al mazzo');
  await expect(riaperta.locator('.dash-activity-nodo')).toHaveCount(2);
});

test('«aggiungi le prime tre di prima» aggiunge proprio le tre in cima alla lista mostrata', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:damage', criterio: 'fa danni', titolo: 'carte che fanno danni' } }] },
    { text: 'Eccole.' },
    // Il turno dopo: il modello prende le prime tre della lista che lo storico gli mostra.
    { toolCalls: [{ name: 'aggiungi_carte', arguments: { carte: [{ id: '$lista1' }, { id: '$lista2' }, { id: '$lista3' }] } }] },
    { text: 'Fatto.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await nuovoMazzo(page);
  await scrivi(page, 'carte che fanno danni');
  const lista = page.locator('.dk-msg-bot').last().locator('.dk-row-name');
  await expect(lista).toHaveCount(5);
  const primeTre = (await lista.allTextContents()).slice(0, 3);
  expect(primeTre).toEqual(['Lightning Bolt', 'Shock', 'Fireblast']);

  await scrivi(page, 'aggiungi le prime tre di prima');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-msg-text')).toContainText('Fatto.');
  await expect.poll(() => carteDelMazzo(page)).toEqual(['c1', 'c2', 'c3']);
  // Lo storico portava la lista come la vede l'utente.
  const giri = await giriVisti(app);
  const storico = giri[2].find((m) => m.role === 'assistant' && /\[Lista 1 /.test(m.content)).content;
  expect(storico).toMatch(/1\. Lightning Bolt \[id: c1\]\n2\. Shock \[id: c2\]\n3\. Fireblast \[id: c3\]\n4\. Firebolt/);
});

test('una query rifiutata torna al modello col motivo di Scryfall, lui la corregge e i risultati arrivano', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:(haste', titolo: 'carte veloci' } }] },
    { toolCalls: [{ name: 'cerca_carte', arguments: { query: 'o:haste', titolo: 'carte veloci' } }] },
    { text: 'Ecco le carte veloci.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await nuovoMazzo(page);
  await scrivi(page, 'carte veloci');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-row')).toHaveCount(5, { timeout: 15_000 });
  await expect(bolla).not.toContainText('400');
  const giri = await giriVisti(app);
  const esito = giri[1].filter((m) => m.role === 'tool').map((m) => m.content).join('\n');
  expect(esito).toContain('Scryfall ha rifiutato la query');
  expect(esito).toContain('Unmatched parenthesis in search expression.');
  // Il nodo del primo giro non tiene: la ricerca non è riuscita.
  await bolla.locator('.dash-activity-head').click();
  await expect(bolla.locator('.dash-activity-seg-label').first()).toContainText('Ricerca rifiutata da Scryfall');
});

test('fermata mentre uno strumento lavora: il filo si taglia e il mazzo non cambia', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  await giriMazzi(app, [
    { toolCalls: [{ name: 'imposta_budget', arguments: { euro: 40 } }] },
    { ritardoMs: 20_000, text: 'Fatto.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await nuovoMazzo(page);
  await scrivi(page, 'budget 40 euro');
  const bolla = page.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dash-activity-nodo')).toHaveCount(1, { timeout: 10_000 });
  await page.click('#chatStop');
  await expect(bolla.locator('.dash-activity')).toHaveAttribute('data-fermato', '1');
  await expect(bolla).toContainText('Risposta fermata.');
  const deck = await page.evaluate(async (id) => (await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DECKS_GET, id })).deck, deckId);
  expect(deck.budget == null).toBe(true);
});

test('la chat dei Mazzi chiede al router con gli strumenti e la lista di esclusione della chat principale', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await mockScryfall(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry, models: { [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash' },
    });
    globalThis.__corpi = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(String(url))) {
        const endpoints = [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['max_tokens', 'reasoning', 'tools', 'tool_choice'], max_completion_tokens: 65536 }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!String(url).includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      globalThis.__corpi.push(JSON.parse(init.body));
      const sse = `data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Ciao, il mazzo è vuoto.' } }] })}\n\ndata: [DONE]\n\n`;
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
  });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await nuovoMazzo(page);
  await scrivi(page, 'come sta il mazzo?');
  await expect(page.locator('.dk-msg-bot').last().locator('.dk-msg-text')).toContainText('il mazzo è vuoto', { timeout: 15_000 });
  const corpi = await app.evaluate(() => globalThis.__corpi.filter((b) => Array.isArray(b.tools) && b.tools.some((t) => t.function && t.function.name === 'cerca_carte')));
  expect(corpi.length).toBeGreaterThan(0);
  for (const b of corpi) {
    expect(b.provider.require_parameters).toBe(true);
    expect(b.provider.ignore).toEqual(expect.arrayContaining(['Google', 'DeepSeek']));
  }
});
