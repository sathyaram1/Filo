// #1801 (#1260, #724.5) — i conti in tutte le chat: l'Aiuto della pagina e la chat dell'editor ricevono i cambi del
// giorno e mostrano il numero calcolato da Filo, non il marker; un marker che Filo non sa calcolare non arriva mai
// grezzo; con la fonte dei cambi che non risponde la conversione dice che il cambio non è aggiornato. Modelli finti.

import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriAiuto, chiediAllAiuto } from './helpers/strumentiEditor.mjs';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url))), '.shots');

// Il modello finto dell'Aiuto converte solo se nelle istruzioni ha i cambi del giorno e la regola del marker:
// senza, risponde a memoria come faceva prima.
// `storta`: la risposta che il modello dà comunque, per i casi in cui scrive male il marker.
async function aiutoFinto(app, storta = '') {
  await app.evaluate(async (_e, storta) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-02', rates: { INR: 100, USD: 1.1 } });
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{}' };
      // I cambi cambiano ogni giorno e stanno nel messaggio del passo, non nel sistema: il modello legge tutto.
      const letto = messages.map((m) => (Array.isArray(m.content)
        ? m.content.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('\n')
        : String(m.content || ''))).join('\n');
      const sa = letto.includes('CAMBI:') && letto.includes(' 100 INR') && letto.includes('[[calc: X/<tasso> | eur da <SIGLA>]]');
      const text = storta || JSON.stringify({
        text: sa ? '3000 rupie sono circa [[calc: 3000/100 | eur da INR]] €, al cambio del 2 dicembre.' : '3000 rupie sono circa 33 euro, al cambio del 2 dicembre.',
        status: 'done',
      });
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  }, storta);
}

// #1801.1 — la risposta dell'Aiuto è JSON su una riga: un marker che il modello non chiude si portava via il resto
// della frase e la chiusura del JSON, e nella bolla arrivava il codice.
const MARKER_MAI_CHIUSO = JSON.stringify({
  text: 'Il tè costa [[calc: 3000/100 | eur €. Il pulsante per comprarlo si chiama Aggiungi.',
  status: 'done',
});

test('nell\'Aiuto della pagina un conto che il modello non chiude non si porta via il resto della risposta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, MARKER_MAI_CHIUSO);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Negozio</title><h1>Tè, 3000 rupie</h1><button>Aggiungi</button>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto costa il tè e come lo compro?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'Il tè costa' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('Il tè costa — €. Il pulsante per comprarlo si chiama Aggiungi.');
  await expect(aiuto.locator('.sn-sidebar')).not.toContainText('[[calc');
  await expect(aiuto.locator('.sn-sidebar')).not.toContainText('{"text"');
  try { await aiuto.locator('.sn-sidebar').screenshot({ path: join(SHOTS, 'conti-aiuto-marker-mai-chiuso.png') }); } catch (_) {}
});

test('nella chat dell\'editor un conto che il modello non chiude non si porta via il resto della risposta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, MARKER_MAI_CHIUSO);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanto costa il tè e come lo compro?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Il tè costa' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('Il tè costa — €. Il pulsante per comprarlo si chiama Aggiungi.');
  await expect(editor.locator('.sn-sidebar')).not.toContainText('[[calc');
  await expect(editor.locator('.sn-sidebar')).not.toContainText('{"text"');
});

test('l\'Aiuto della pagina converte coi cambi del giorno e il conto lo fa Filo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Negozio</title><h1>Tè, 3000 rupie</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  const t0 = Date.now();
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto fanno 3000 rupie in euro?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'al cambio del 2 dicembre' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  console.log(`[misura] Aiuto con i cambi: risposta in ${Date.now() - t0} ms`);
  await expect(bolla).toContainText('3000 rupie sono circa 30,00 €');
  await expect(aiuto.locator('.sn-sidebar')).not.toContainText('[[calc');
  try { await aiuto.locator('.sn-sidebar').screenshot({ path: join(SHOTS, 'conti-aiuto-pagina.png') }); } catch (_) {}
});

test('la chat dell\'editor converte coi cambi del giorno e il conto lo fa Filo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanto fanno 3000 rupie in euro?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'al cambio del 2 dicembre' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('3000 rupie sono circa 30,00 €');
  await expect(editor.locator('.sn-sidebar')).not.toContainText('[[calc');
  try { await editor.screenshot({ path: join(SHOTS, 'conti-chat-editor.png') }); } catch (_) {}
});

// #1801.2 — con la fonte dei cambi bloccata l'Aiuto e la chat dell'editor mettono la nota sulla stima solo alla
// conversione: la ricavano dai tassi scritti nel messaggio che il modello legge, e se quel messaggio cambia forma la
// nota sparisce. Il modello finto converte col tasso che trova nel prompt, come quello vero.
async function aiutoSenzaCambi(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const vera = globalThis.fetch;
    globalThis.fetch = (url, o) => (String(url).includes('frankfurter')
      ? Promise.reject(new Error('rete bloccata')) : vera(url, o));
    globalThis.__lettoDallAiuto = '';
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{}' };
      const letto = messages.map((m) => (Array.isArray(m.content)
        ? m.content.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('\n')
        : String(m.content || ''))).join('\n');
      globalThis.__lettoDallAiuto = letto;
      const tasso = (letto.match(/ ([\d.]+) INR/) || [])[1] || '?';
      const text = JSON.stringify({
        text: `Tre tè da 12,50 € fanno [[calc: 3*12.5 | eur]] €; 3000 rupie sono [[calc: 3000/${tasso} | eur]] €. Fine.`,
        status: 'done',
      });
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  });
}

const CON_LA_STIMA = 'Tre tè da 12,50 € fanno 37,50 €; 3000 rupie sono 32,47 € (stima, cambio non aggiornato). Fine.';

test('con la fonte dei cambi bloccata l\'Aiuto della pagina dice stima la conversione delle rupie, non il prezzo per tre', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoSenzaCambi(app);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Negozio</title><h1>Tè, 3000 rupie</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto costano tre tè, e 3000 rupie in euro?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText(CON_LA_STIMA);
  expect(await app.evaluate(() => globalThis.__lettoDallAiuto)).toContain('NON aggiornati');
  try { await aiuto.locator('.sn-sidebar').screenshot({ path: join(SHOTS, 'conti-aiuto-cambi-bloccati.png') }); } catch (_) {}
});

test('con la fonte dei cambi bloccata la chat dell\'editor dice stima la conversione delle rupie, non il prezzo per tre', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoSenzaCambi(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanto costano tre tè, e 3000 rupie in euro?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText(CON_LA_STIMA);
  expect(await app.evaluate(() => globalThis.__lettoDallAiuto)).toContain('NON aggiornati');
});

// #1801.2 — i cambi veri salvati ieri, con la fonte che oggi non risponde (nel prompt la corona a 150,04 si legge
// 150): un conto in euro o in dollari che non usa nessun cambio non si dichiara stima, nemmeno con un numero vicino
// a un tasso; la conversione sì, che dichiari la valuta di partenza col tasso arrotondato o copi il tasso tondo.
async function homeCoiCambiDiIeri(app, text) {
  await app.evaluate(async (_e, text) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    await globalThis.chrome.storage.local.set({ sn_fx_rates: {
      base: 'EUR', date: '2026-12-06',
      rates: { INR: 92.41, ISK: 150.04, HUF: 400.02, NOK: 11.72, CZK: 24.32, USD: 1.0815 },
      fetchedAt: Date.now() - 25 * 60 * 60 * 1000,
      req: 'https://api.frankfurter.dev/v1/latest?base=EUR',
    } });
    const vera = globalThis.fetch;
    globalThis.fetch = (url, o) => (String(url).includes('frankfurter')
      ? Promise.reject(new Error('rete bloccata')) : vera(url, o));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, text);
}

const CONTI_SENZA_CAMBIO = [
  ['La cena da 150 € in quattro fa [[calc: 150/4 | eur]] € a testa', 'La cena da 150 € in quattro fa 37,50 € a testa'],
  ['due notti a 400 € fanno [[calc: 400*2 | eur]] €', 'due notti a 400 € fanno 800,00 €'],
  ['le 12 rate da 1200 € fanno [[calc: 1200/12 | eur]] € al mese', 'le 12 rate da 1200 € fanno 100,00 € al mese'],
  ['24 rate fanno [[calc: 1200/24 | eur]] €', '24 rate fanno 50,00 €'],
  ['senza IVA 110 € sono [[calc: 110/1.1 | eur]] €', 'senza IVA 110 € sono 100,00 €'],
  ['12 dollari per 3 fanno [[calc: 12*3 | valuta]] USD', '12 dollari per 3 fanno 36,00 USD'],
];

test('coi cambi di ieri un conto che non usa un cambio non si dichiara stima, anche con un numero vicino a un tasso', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, `${CONTI_SENZA_CAMBIO.map(([m]) => m).join('; ')}; 3000 rupie [[calc: 3000/92 | eur da INR]] €. Fine.`);
  await page.locator('#input').fill('dividiamo la cena da 150 euro in quattro');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText(`${CONTI_SENZA_CAMBIO.map(([, r]) => r).join('; ')}; 3000 rupie 32,61 € (stima, cambio non aggiornato). Fine.`);
});

test('coi cambi di ieri il fiorino a 400 copiato nel conto è ancora una stima', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, '80000 fiorini sono [[calc: 80000/400 | eur]] €. Fine.');
  await page.locator('#input').fill('quanto fanno 80000 fiorini in euro?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('80000 fiorini sono 200,00 € (stima, cambio non aggiornato). Fine.');
});

// #1801.3 — il prezzo della benzina copiato dalla domanda e i fattori esatti hanno tre decimali, e davano un trattino:
// come leggerli lo dice chi li ha scritti. La virgola dell'utente è un decimale, il suo punto le migliaia, e un
// fattore che nessuno ha scritto è il punto decimale del prompt. Il testo è quello dei modelli veri (verifica #1801.2).
const BENZINA = '40 litri a 1,879 € al litro fanno [[calc: 40*1.879]] €; 12 miglia nautiche sono [[calc: 12*1.852]] km; '
  + '250 kcal sono [[calc: 250*4.184]] kJ; 1.299 rupie sono [[calc: 1.299/92.41 | eur da INR]] €. Fine.';
const BENZINA_FATTA = '40 litri a 1,879 € al litro fanno 75,16 €; 12 miglia nautiche sono 22,224 km; 250 kcal sono 1046 kJ; '
  + '1.299 rupie sono — €. Fine.';

test('nella chat della home benzina a 1,879 €, miglia nautiche e calorie danno il risultato, non un trattino', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, BENZINA);
  await page.locator('#input').fill('40 litri di benzina a 1,879 € al litro quanto fanno? 12 miglia nautiche e 250 kcal? e 1.299 rupie?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText(BENZINA_FATTA);
});

// #1801.4 — chi scrive in inglese o in fretta mette il punto decimale: «1.879» dell'utente non vale mille volte tanto.
// La risposta che lo scrive con la virgola dice che è un decimale; dove niente lo decide resta il trattino.
test('nella chat della home la benzina a 1.879 € scritta col punto dà 75,16 €, non 75.160 €', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, '40 litri a 1,879 € al litro fanno [[calc: 40*1.879]] €. Fine.');
  await page.locator('#input').fill('40 litri di benzina a 1.879 € al litro quanto fanno?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € al litro fanno 75,16 €. Fine.');
});

test('nella chat della home $3.459 al gallone scritto in inglese non dà 41.508 $', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, '12 gallons at $3.459 are [[calc: 12*3.459]] $. Done.');
  await page.locator('#input').fill('gas is $3.459 a gallon, how much for 12 gallons?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Done.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('12 gallons at $3.459 are — $. Done.');
});

// #1801.3 — il dong non è fra i cambi: la chat lo converte col tasso trovato sul web, come le chiedono le istruzioni,
// e quel conto non usa nessun cambio non aggiornato. Il dollaro, che è fra quelli di ieri, resta una stima.
test('coi cambi di ieri il dong convertito col cambio trovato sul web non si dichiara stima', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, 'Al cambio di oggi trovato sul web 2.500.000 dong sono [[calc: 2500000/30500 | eur da VND]] €, '
    + 'e 100 € sono [[calc: 100*1.0815 | valuta da EUR]] USD. Fine.');
  await page.locator('#input').fill('quanto fanno 2.500.000 dong in euro? e 100 euro in dollari?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('2.500.000 dong sono 81,97 €, e 100 € sono 108,15 USD (stima, cambio non aggiornato). Fine.');
});

const BENZINA_NELL_AIUTO = JSON.stringify({
  text: '40 litri a 1,879 € al litro fanno [[calc: 40*1.879 | eur]] €; 12 miglia nautiche sono [[calc: 12*1.852]] km.',
  status: 'done',
});

test('nell\'Aiuto della pagina la benzina a 1,879 € dà il risultato, non un trattino', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, BENZINA_NELL_AIUTO);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Distributore</title><h1>Benzina</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', '40 litri di benzina a 1,879 € al litro quanto fanno? e 12 miglia nautiche?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: '40 litri' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € al litro fanno 75,16 €; 12 miglia nautiche sono 22,224 km.');
});

test('nell\'Aiuto della pagina la benzina a 1.879 € scritta col punto dà 75,16 €, non 75.160 €', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, BENZINA_NELL_AIUTO);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Distributore</title><h1>Benzina</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', '40 litri di benzina a 1.879 € al litro quanto fanno? e 12 miglia nautiche?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: '40 litri' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € al litro fanno 75,16 €; 12 miglia nautiche sono 22,224 km.');
});

test('nella chat dell\'editor la benzina a 1,879 € dà il risultato, non un trattino', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, BENZINA_NELL_AIUTO);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, '40 litri di benzina a 1,879 € al litro quanto fanno? e 12 miglia nautiche?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: '40 litri' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('40 litri a 1,879 € al litro fanno 75,16 €; 12 miglia nautiche sono 22,224 km.');
});

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('nella chat della home un marker che Filo non sa calcolare non arriva grezzo, e i cambi di riserva si dichiarano', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    // La fonte non risponde: i cambi sono quelli di riserva.
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-01-01', rates: { INR: 92 }, stale: true });
    globalThis.__vistoInStreaming = '';
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['Il conto strano fa [[calc: 3000 rupie / boh]] e ', '3000 rupie sono [[calc: 3000/92 | eur]] €', ' più o meno.'];
      for (const p of pezzi) {
        try { onDelta && onDelta(p); } catch (_) {}
        await new Promise((r) => setTimeout(r, 400));
      }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.locator('#input').fill('quanto fanno 3000 rupie?');
  await page.locator('#sendBtn').click();

  // Mentre scorre la bolla non mostra mai il marker, e la nota sui cambi c'è già.
  await expect.poll(() => page.evaluate(() => document.querySelector('.dash-bubble-streaming')?.textContent || ''),
    { timeout: 8_000, intervals: [50] }).toContain('cambio non aggiornato');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'più o meno' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('Il conto strano fa — e 3000 rupie sono 32,61 € (stima, cambio non aggiornato) più o meno.');
  await expect(page.locator('.dash-bubbles, body').first()).not.toContainText('[[calc');
});

// #1801.1 — coi cambi di riserva ogni prezzo moltiplicato o diviso si diceva «stima, cambio non aggiornato».
test('coi cambi di riserva un conto in euro che non usa cambi non si dichiara stima', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-01-01', rates: { INR: 92.4, ILS: 4.0215 }, stale: true });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['Tre biglietti da 12,50 € fanno [[calc: 3*12.5 | eur]] €', ', a testa in quattro [[calc: 150/4 | eur]] €', ' e 3000 rupie [[calc: 3000/92.4 | eur]] €.'];
      for (const p of pezzi) {
        try { onDelta && onDelta(p); } catch (_) {}
        await new Promise((r) => setTimeout(r, 300));
      }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.locator('#input').fill('quanto spendo per tre biglietti da 12,50 euro?');
  await page.locator('#sendBtn').click();
  await expect.poll(() => page.evaluate(() => document.querySelector('.dash-bubble-streaming')?.textContent || ''),
    { timeout: 8_000, intervals: [50] }).toContain('fanno 37,50 €');
  expect(await page.evaluate(() => document.querySelector('.dash-bubble-streaming')?.textContent || '')).not.toMatch(/37,50 € \(stima/);
  const bolla = page.locator('.dash-bubble-filo', { hasText: '3000 rupie' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('Tre biglietti da 12,50 € fanno 37,50 €, a testa in quattro 37,50 € e 3000 rupie 32,47 € (stima, cambio non aggiornato).');
});

test('una risposta salvata prima, col marker rimasto grezzo, si rilegge col conto fatto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const ora = new Date();
  const ts = (min) => new Date(ora.getTime() - (10 - min) * 60_000).toISOString();
  await app.evaluate(async (_e, ts) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ev = [
      E.crea(E.TIPI.CHAT_APERTA, { chat: 'vecchia' }, { ts: ts[0], dispositivo: qui }),
      E.crea(E.TIPI.MESSAGGIO, { chat: 'vecchia', msg: { role: 'user', text: 'un milione di rupie in euro?' } }, { ts: ts[0], dispositivo: qui, autore: 'utente' }),
      E.crea(E.TIPI.MESSAGGIO, { chat: 'vecchia', msg: { role: 'filo', text: 'Sono [[calc: 1,000,000/92.3 | eur]] euro, e [[calc: boh]] di commissione.' } }, { ts: ts[1], dispositivo: qui, autore: 'filo' }),
      E.crea(E.TIPI.CHAT_CHIUSA, { chat: 'vecchia' }, { ts: ts[1], dispositivo: qui }),
    ];
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, [ts(0), ts(1)]);
  const page = await openTab('filo://newtab/');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'di commissione' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toHaveText('Sono 10.834,24 euro, e — di commissione.');
});

test('con la fonte dei cambi bloccata la spiegazione di «3000 rupie» dice che il cambio non è aggiornato', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    // La fonte dei cambi non risponde: la rete verso di lei è chiusa (la cartella dati è nuova: niente in memoria).
    const vera = globalThis.fetch;
    globalThis.fetch = (url, o) => (String(url).includes('frankfurter')
      ? Promise.reject(new Error('rete bloccata')) : vera(url, o));
    globalThis.__promptSpiega = '';
    const risposta = async ({ attempts, messages }) => {
      const letto = messages.map((m) => String(m.content || '')).join('\n');
      // Anche la home chiama un modello: il prompt che conta è quello della spiegazione.
      if (letto.includes('Il biglietto costa 3000 rupie')) globalThis.__promptSpiega = letto;
      // Il modello converte col tasso che legge, come quello vero.
      const tasso = (letto.match(/ ([\d.]+) INR/) || [])[1] || '?';
      return { text: `3000 rupie = circa [[calc: 3000/${tasso} | eur]] €`, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    // La spiegazione della selezione arriva a pezzi.
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (args) => { const r = await risposta(args); args.onDelta(r.text); return r; };
  });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px;font:16px sans-serif">
    <p id="p">Il biglietto costa 3000 rupie.</p></body></html>`);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#p'));
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await page.locator('#p').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toContainText(/3000 rupie = circa \d+,\d\d € \(stima, cambio non aggiornato\)/, { timeout: 30_000 });
  await expect(menu).not.toContainText('[[calc');
  const prompt = await app.evaluate(() => globalThis.__promptSpiega);
  expect(prompt, 'i cambi di riserva arrivano al modello come «attuali»').not.toContain('Cambi attuali');
  expect(prompt).toContain('NON aggiornati');
  try { await menuDi(page).locator('.sn-menu').screenshot({ path: join(SHOTS, 'conti-spiega-cambio-vecchio.png') }); } catch (_) {}
});

test('«Approfondisci» coi cambi di riserva lo dice già mentre la risposta scorre', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-01-01', rates: { INR: 92 }, stale: true });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['3000 rupie indiane sono ', 'circa [[calc: 3000/92 | eur]]', ' € e il resto ', 'della spiegazione.'];
      for (const p of pezzi) { try { onDelta && onDelta(p); } catch (_) {} await new Promise((r) => setTimeout(r, 400)); }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: '3000 rupie', sentence: 'Il biglietto costa 3000 rupie.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  // A metà risposta, prima che arrivi la fine.
  await expect.poll(async () => (await corpo.innerText().catch(() => '')), { timeout: 15_000, intervals: [50] })
    .toMatch(/32,61 € \(stima, cambio non aggiornato\)(?![\s\S]*della spiegazione)/);
  await expect(corpo).toContainText('della spiegazione.', { timeout: 15_000 });
  await expect(corpo).toContainText('32,61 € (stima, cambio non aggiornato) e il resto');
  await expect(corpo).not.toContainText('[[calc');
});

// #1801.3 — il riquadro di «Approfondisci» risolve i marker da sé mentre il testo scorre: sa anche lui che la
// selezione scrive «1,879» con la virgola, e la cosa resta vera a risposta finita.
test('«Approfondisci» sul prezzo della benzina a 1,879 € dà il conto, mentre scorre e alla fine', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { INR: 92 } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['Un pieno da 40 litri costa ', '[[calc: 40*1.879 | eur]] €', ' e il resto ', 'della spiegazione.'];
      for (const p of pezzi) { try { onDelta && onDelta(p); } catch (_) {} await new Promise((r) => setTimeout(r, 400)); }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: '1,879 €/l', sentence: 'Benzina self 1,879 €/l.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect.poll(async () => (await corpo.innerText().catch(() => '')), { timeout: 15_000, intervals: [50] })
    .toMatch(/costa 75,16 €(?![\s\S]*della spiegazione)/);
  await expect(corpo).toContainText('della spiegazione.', { timeout: 15_000 });
  await expect(corpo).toContainText('Un pieno da 40 litri costa 75,16 € e il resto della spiegazione.');
});

// #1801.3 giro 1 — le istruzioni dicono «non 1.609»: quell'esempio non decide come leggere il fattore del modello.
const MIGLIA = JSON.stringify({ text: '5 miglia sono [[calc: 5*1.609]] km.', status: 'done' });

test('nell\'Aiuto della pagina 5 miglia col fattore 1.609 danno 8,045 km, non 8045', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, MIGLIA);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Corsa</title><h1>Percorso di 5 miglia</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanti km sono 5 miglia?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: '5 miglia sono' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('5 miglia sono 8,045 km.');
});

test('nella chat dell\'editor 5 miglia col fattore 1.609 danno 8,045 km, non 8045', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app, MIGLIA);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanti km sono 5 miglia?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: '5 miglia sono' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('5 miglia sono 8,045 km.');
});

// Una pagina americana scrive «$3.459»: copiato nel conto vale tre o tremila, e un numero sbagliato di mille volte non
// si dà come sicuro.
test('«Approfondisci» su $3.459 di una pagina in inglese non dà tremila euro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['$3.459 al gallone sono circa ', '[[calc: 3.459/1.0815 | eur da USD]] €', ' e il resto della spiegazione.'];
      for (const p of pezzi) { try { onDelta && onDelta(p); } catch (_) {} await new Promise((r) => setTimeout(r, 200)); }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: '$3.459', sentence: 'Regular gas averages $3.459 per gallon this week.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('della spiegazione.', { timeout: 15_000 });
  await expect(corpo).toContainText('$3.459 al gallone sono circa — € e il resto della spiegazione.');
});

// #1801.4 — dopo la prima domanda di «Approfondisci» le parole dell'utente sono le domande dopo; la richiesta con la
// pagina resta un testo letto anche quando lo stile dell'utente le sta davanti. `risposte`: ultima domanda → risposta.
async function approfondisciConSeguito(app, openTab, { stile = '', selezione, frase, risposte, domanda }) {
  const page = await openTab('filo://newtab/');
  await app.evaluate(async (_e, { stile, risposte }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      agentStyle: stile,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const ultima = [...messages].reverse().find((m) => m.role === 'user');
      const testo = typeof ultima.content === 'string' ? ultima.content : '';
      const pezzi = [].concat(risposte[testo] || 'Prima risposta. Fine.');
      for (const [k, p] of pezzi.entries()) {
        if (k) await new Promise((r) => setTimeout(r, 500));
        try { onDelta && onDelta(p); } catch (_) {}
      }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, { stile, risposte });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(({ selezione, frase }) => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: selezione, sentence: frase },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  }, { selezione, frase });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('Prima risposta. Fine.', { timeout: 15_000 });
  await registraTestiVisti(page, '.sn-popup-body');
  await page.fill('.sn-popup-input', domanda);
  await page.press('.sn-popup-input', 'Enter');
  return corpo;
}

// Ogni testo che `selettore` mostra, a ogni cambio del DOM: un trattino che dura un istante non sfugge a un poll.
async function registraTestiVisti(page, selettore) {
  await page.evaluate((selettore) => {
    window.__testiVisti = [];
    new MutationObserver(() => {
      const el = document.querySelector(selettore);
      if (el) window.__testiVisti.push(el.textContent);
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  }, selettore);
}

test('«Approfondisci» con lo stile dell\'utente: alla seconda domanda $3.459 della pagina non dà tremila euro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const corpo = await approfondisciConSeguito(app, openTab, {
    stile: 'Rispondi in modo breve e diretto.',
    selezione: '$3.459 per gallon', frase: 'Regular gas averages $3.459 per gallon this week.',
    domanda: 'e in euro?',
    risposte: { 'e in euro?': 'Sono circa [[calc: 3.459/1.0815 | eur da USD]] € al gallone. Fine2.' },
  });
  await expect(corpo).toContainText('Fine2.', { timeout: 15_000 });
  await expect(corpo).toContainText('Sono circa — € al gallone. Fine2.');
});

test('«Approfondisci» con lo stile dell\'utente: la virgola inglese della pagina non diventa un decimale', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const corpo = await approfondisciConSeguito(app, openTab, {
    stile: 'Rispondi in modo breve e diretto.',
    selezione: '3,459 gallons', frase: 'The station sold 3,459 gallons this week.',
    domanda: 'a 2 dollari l\'uno quanto fanno?',
    risposte: { 'a 2 dollari l\'uno quanto fanno?': 'Fanno [[calc: 3,459*2 | valuta]] $. Fine2.' },
  });
  await expect(corpo).toContainText('Fine2.', { timeout: 15_000 });
  await expect(corpo).toContainText('Fanno — $. Fine2.');
});

test('«Approfondisci» senza stile: alla seconda domanda «1,879» scritto dall\'utente dà il conto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const corpo = await approfondisciConSeguito(app, openTab, {
    selezione: 'benzina', frase: 'Il prezzo della benzina è salito.',
    domanda: 'e 40 litri a 1,879?',
    risposte: { 'e 40 litri a 1,879?': 'Fanno [[calc: 40*1.879 | eur]] €. Fine2.' },
  });
  await expect(corpo).toContainText('Fine2.', { timeout: 15_000 });
  await expect(corpo).toContainText('Fanno 75,16 €. Fine2.');
});

// #1801.5 — col punto dell'utente il conto lo decide la virgola della risposta, che può arrivare dopo il conto: mentre
// scorre quel conto è ancora aperto («…»), mai il trattino di un numero che non si conosce seguito dal numero.
const BENZINA_A_PEZZI = ['Fanno [[calc: 40*1.879 | eur]] €', ', a 1', ',879 € al litro. Fine2.'];

test('«Approfondisci» col punto dell\'utente: mentre scorre il conto aspetta la virgola, senza passare dal trattino', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const corpo = await approfondisciConSeguito(app, openTab, {
    selezione: 'benzina', frase: 'Il prezzo della benzina è salito.',
    domanda: 'e 40 litri a 1.879?',
    risposte: { 'e 40 litri a 1.879?': BENZINA_A_PEZZI },
  });
  await expect(corpo).toContainText('Fanno 75,16 €, a 1,879 € al litro. Fine2.', { timeout: 15_000 });
  const visti = await corpo.page().evaluate(() => window.__testiVisti);
  expect(visti.some((t) => t.includes('Fanno … €, a 1')), 'il conto aperto mentre scorre').toBe(true);
  expect(visti.filter((t) => /Fanno — €/.test(t)), 'un trattino mostrato prima del numero').toEqual([]);
});

test('nella chat della home col punto dell\'utente il conto aspetta la virgola, senza passare dal trattino', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await homeCoiCambiDiIeri(app, '');
  await app.evaluate((_e, pezzi) => {
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      for (const [k, p] of pezzi.entries()) {
        if (k) await new Promise((r) => setTimeout(r, 500));
        try { onDelta && onDelta(p); } catch (_) {}
      }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, BENZINA_A_PEZZI);
  await registraTestiVisti(page, '.dash-bubble-streaming');
  await page.locator('#input').fill('e 40 litri a 1.879?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine2.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('Fanno 75,16 €, a 1,879 € al litro. Fine2.');
  const visti = await page.evaluate(() => window.__testiVisti);
  expect(visti.some((t) => t.includes('Fanno … €, a 1')), 'il conto aperto mentre scorre').toBe(true);
  expect(visti.filter((t) => /Fanno — €/.test(t)), 'un trattino mostrato prima del numero').toEqual([]);
});
