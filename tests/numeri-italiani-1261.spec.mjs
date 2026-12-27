// #1261 — I numeri che l'utente legge passano dal formattatore unico (src/shared/numeri.js): un mazzo da oltre mille euro,
// un download da 12,3 MB, costi e tempi della Cronologia e la dimensione di un allegato si leggono all'italiana, col punto
// delle migliaia e la virgola dei decimali.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import { statoDi, nelMondoDiFilo, paginaDellAiuto } from './helpers/riquadri.mjs';

// Il modello finto risponde subito e dice quanto è costata la chiamata: il costo stimato è quello che si legge.
async function modelloCheCosta(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: false, spellcheckContext: false },
    });
    const finto = async ({ attempts, messages, onDelta }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const text = sistema.includes('# Protocollo di risposta') ? JSON.stringify({ text: 'Vista.', status: 'done' }) : 'Una spiegazione breve.';
      if (onDelta) onDelta(text);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: { costUsd: 0.0123 }, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
}

// «0,0113 €»: la virgola dei decimali e il simbolo dopo, non «€0.0113».
const COSTO_ITALIANO = /\d,\d{4} €/;

const CARDS = {
  'c-mox': {
    id: 'c-mox', name: 'Mox Diamond', mana_cost: '{0}', cmc: 0,
    type_line: 'Artifact', colors: [], color_identity: [],
    image_uris: { normal: 'https://cards.test/mox.jpg', art_crop: 'https://cards.test/mox-art.jpg' },
    prices: { eur: '1200.00' }, legalities: { commander: 'legal' },
    scryfall_uri: 'https://scryfall.com/card/mox',
  },
  'c-bolt': {
    id: 'c-bolt', name: 'Lightning Bolt', mana_cost: '{R}', cmc: 1,
    type_line: 'Instant', colors: ['R'], color_identity: ['R'],
    image_uris: { normal: 'https://cards.test/bolt.jpg', art_crop: 'https://cards.test/bolt-art.jpg' },
    prices: { eur: '34.50' }, legalities: { commander: 'legal' },
    scryfall_uri: 'https://scryfall.com/card/bolt',
  },
};

async function mockScryfall(app) {
  await app.evaluate((_e, cardsJson) => {
    const C = JSON.parse(cardsJson);
    globalThis.SN_SCRYFALL._setFetch(async (url) => {
      const u = new URL(String(url));
      const m = /^\/cards\/([^/]+)$/.exec(u.pathname);
      let body = m && C[m[1]] ? C[m[1]] : null;
      if (u.pathname === '/symbology') body = { data: [{ symbol: '{R}', svg_uri: 'https://svgs.test/R.svg' }] };
      if (!body) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => body };
    });
  }, JSON.stringify(CARDS));
}

test('un mazzo da 1.234,50 € si legge col punto delle migliaia nel budget, nell\'intestazione e nel prezzo della carta', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await page.evaluate(async () => {
    const { MSG } = window.SN_MSG;
    const c = await chrome.runtime.sendMessage({ type: MSG.DECKS_CREATE, nome: 'Costoso' });
    let deck = window.SN_DECKS.addCard(c.deck, 'c-mox', { qty: 1 }).deck;
    deck = window.SN_DECKS.addCard(deck, 'c-bolt', { qty: 1 }).deck;
    deck = window.SN_DECKS.setBudget(deck, 2500);
    await chrome.runtime.sendMessage({ type: MSG.DECKS_UPDATE, deck });
    await chrome.runtime.sendMessage({ type: MSG.SCRYFALL_CARDS, ids: ['c-mox', 'c-bolt'] });
    return deck.id;
  });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  const scheda = page.locator(`#deckGrid [data-deck-id="${id}"]`);
  await expect(scheda.locator('.dk-price')).toHaveText('1.234,50 €');
  await scheda.click();

  const riquadro = (b) => page.locator(`#statBudget [data-b="${b}"] .dk-budget-n`);
  await expect(riquadro('total')).toHaveText('1.234,50 €');
  await expect(riquadro('cap')).toHaveText('2.500,00 €');
  await expect(riquadro('residuo')).toHaveText('1.265,50 €');
  await expect(page.locator('#commanderLine')).toContainText('Budget: 2.500 €');
  await expect(page.locator('.dk-row-price', { hasText: '1.200' })).toHaveText('1.200,00 €');
  await page.screenshot({ path: 'tests/.shots/numeri-italiani-1261-mazzo.png' });

  // Il campo del budget parte dal tetto com'è scritto, e lo rilegge uguale: «2.500» resta duemilacinquecento.
  await page.click('#deckName');
  await page.locator('.dk-switcher .sn-select-option', { hasText: 'Budget' }).click();
  const campo = page.locator('#deckBudgetEdit');
  await expect(campo).toHaveValue('2.500');
  await campo.press('Enter');
  await expect(page.locator('#commanderLine')).toContainText('Budget: 2.500 €');
  await expect(riquadro('cap')).toHaveText('2.500,00 €');

  // #1261.1: «0.500» scritto col punto all'inglese è mezzo euro: un primo gruppo che comincia per zero non è migliaia.
  await page.click('#deckName');
  await page.locator('.dk-switcher .sn-select-option', { hasText: 'Budget' }).click();
  await campo.fill('0.500');
  await campo.press('Enter');
  await expect(page.locator('#commanderLine')).toContainText('Budget: 0,50 €');
  await expect(riquadro('cap')).toHaveText('0,50 €');
});

test('un download da 12,3 MB si legge con la virgola nella pagina Download e nella carta della home', async ({ app, shell, openTab, testServer }) => {
  const FILE = Buffer.alloc(Math.round(12.3 * 1024 * 1024), 0x61);
  const srv = createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': FILE.length,
      'Content-Disposition': 'attachment; filename="grande.bin"',
    });
    res.end(FILE);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/grande.bin`;
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px">
      <a id="dl" href="${url}">Scarica</a></body></html>`);
    await page.locator('#dl').click();
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    await expect.poll(() => (existsSync(dir) ? readdirSync(dir) : []), { timeout: 20_000 }).toContain('grande.bin');

    await expect.poll(async () => {
      const r = await shell.evaluate(() => window.filoShell.downloads.list());
      return (((r && r.items) || []).find((it) => it.filename === 'grande.bin') || {}).state ?? null;
    }, { timeout: 20_000 }).toBe('completed');

    // La barra non ha più un indicatore (#941): i download finiti stanno nella home e nella pagina Download.
    await shell.locator('#tabs .tab', { hasText: 'Home' }).click();
    let home = null;
    await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return !!home; }, { timeout: 10_000 }).toBe(true);
    const carta = home.locator('.dash-carta[data-tipo="download"]', { hasText: 'grande.bin' });
    await expect(carta).toContainText('12,3 MB', { timeout: 15_000 });

    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'grande.bin' }) });
    await expect(voce.locator('.dl-meta')).toContainText('12,3 MB', { timeout: 10_000 });
    await expect(voce.locator('.dl-meta')).not.toContainText('12.3');
    await dl.screenshot({ path: 'tests/.shots/numeri-italiani-1261-download.png' });

    // #1261.1: il pannello degli scaricamenti della finestra scrive le stesse dimensioni. Si apre quando il main chiede
    // qualcosa su una voce (#941): si rigioca quel messaggio, come in downloads-missing-file.
    const rec = await shell.evaluate(async () => (await window.filoShell.downloads.list()).items.find((it) => it.filename === 'grande.bin'));
    await app.evaluate(({ BrowserWindow }, item) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs) || BrowserWindow.getAllWindows()[0];
      win.webContents.send('shell:download', { kind: 'ask', item });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'grande.bin' });
    await expect(riga.locator('.dl-row-meta')).toContainText('12,3 MB', { timeout: 10_000 });
    await expect(riga.locator('.dl-row-meta')).not.toContainText('12.3');
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});

test('nella Cronologia il costo e i tempi del turno si leggono con la virgola', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_HISTORY.append({
      action: 'filo_chat', provider: 'openrouter', model: 'deepseek/deepseek-v4-pro',
      input: { selection: 'quanto costa?' }, output: 'Poco.', origin: 'https://esempio.test/', costEur: 0.0012,
      timing: { preparazioneMs: 900, sistemaMs: 300, saldoMs: 600, firstReasoningMs: 400, firstTextMs: 1500, totalMs: 2250 },
    });
  });
  const page = await openTab('filo://history/history.html');
  const voce = page.locator('.sn-history-item', { hasText: 'quanto costa?' });
  await expect(voce).toContainText('0,0012 €', { timeout: 10_000 });
  const tempi = voce.locator('.sn-history-timing');
  await expect(tempi).toContainText('1,5 s');
  await expect(tempi).toContainText('2,3 s');
  await expect(tempi).not.toContainText('1.5');
  await expect(tempi).toHaveAttribute('title', /ha aspettato 0,9 s, di cui stato del computer 0,3 s e limite della settimana 0,6 s\./);
  await page.screenshot({ path: 'tests/.shots/numeri-italiani-1261-cronologia.png' });
});

test('un allegato da 2,5 MB nel riquadro della segnalazione si legge con la virgola', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let win = null;
  await expect.poll(() => { win = app.windows().find((w) => w.url().startsWith('filo://newtab')); return !!win; }, { timeout: 10_000 }).toBe(true);
  await win.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  await win.evaluate(() => window.SN_FEEDBACK_UI.open());
  await win.locator('.sn-fb-file').setInputFiles([
    { name: 'registro.txt', mimeType: 'text/plain', buffer: Buffer.alloc(Math.round(2.5 * 1024 * 1024), 0x61) },
  ]);
  await expect(win.locator('.sn-fb-file-chip .sn-fb-file-size')).toHaveText('2,5 MB');
});

test('#1261.1 il costo stimato sotto il riquadro di risposta si legge con la virgola e il simbolo dopo', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await modelloCheCosta(app);
  await page.evaluate(() => window.SN_POPUP.openStreaming({
    action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
    payload: { selection: 'parola', sentence: 'una frase con parola dentro' },
    anchor: { x: 120, y: 200 },
    title: 'Approfondisci',
  }));
  const meta = async () => (await statoDi(app, page, '.sn-popup .sn-popup-meta'))?.testo || '';
  await expect.poll(meta, { timeout: 15_000 }).toMatch(COSTO_ITALIANO);
  expect(await meta()).not.toContain('€0.');
});

test('#1261.1 il costo nella barra laterale dell\'Aiuto si legge con la virgola e il simbolo dopo', async ({ app, openTab, testServer }) => {
  await modelloCheCosta(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Negozio</title><body><h1>Negozio</h1></body>');
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await A.fill('.sn-sidebar-input textarea', 'dove sono gli ordini?');
  await A.press('.sn-sidebar-input textarea', 'Enter');
  await expect(A.locator('.sn-sidebar-meta')).toHaveText(COSTO_ITALIANO, { timeout: 20_000 });
  await expect(A.locator('.sn-sidebar-meta')).not.toContainText('€0.');
});
