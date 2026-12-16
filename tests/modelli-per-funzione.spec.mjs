// Pagina Modelli (#1698): il modello di una sola funzione sopra i predefiniti, a mano e a parole (#1346); le chiavi
// visibili coi predefiniti; il perché di un modello respinto sotto la fila, e l'id grezzo di sola voce respinto (#1347);
// la pagina subito con la copia in memoria e aggiornata all'arrivo della rete (#1094); le funzioni dei Mazzi nascoste a
// chi ha il Deck builder in pausa (#1592.1). Il documento condiviso dei predefiniti è un fetch finto nel main.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const SHOTS = 'tests/.shots';
const KIMI = { label: 'Kimi K2', provider: 'openrouter', model: 'moonshotai/kimi-k2', inputs: ['text'], outputs: ['text'] };
const CATALOGO = [
  { id: 'moonshotai/kimi-k2', pricing: { prompt: '0.0000006', completion: '0.0000025' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'google/gemma-4-31b-it', pricing: { prompt: '0.0000001', completion: '0.0000003' } },
  { id: 'google/gemma-4-26b-a4b-it', pricing: { prompt: '0.00000004', completion: '0.00000012' } },
];

// Il documento config/models come lo manda Firestore, e il listino di OpenRouter: `ritardoMs` è la rete lenta.
async function reteFinta(app) {
  await app.evaluate((_e, catalogo) => {
    const vero = globalThis.__fetchVeroModelli || globalThis.fetch;
    globalThis.__fetchVeroModelli = vero;
    globalThis.__docModelli = globalThis.__docModelli || { models: {}, modelRegistry: {}, ritardoMs: 0, letture: 0 };
    const fs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (Array.isArray(v)) return { arrayValue: { values: v.map(fs) } };
      if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } };
      return { nullValue: null };
    };
    globalThis.__hostsFinti = globalThis.__hostsFinti || {};
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      // Chi serve un modello (`__hostsFinti[id]` = nomi dei fornitori): gli altri modelli non lo dicono.
      const ep = url.match(/^https:\/\/openrouter\.ai\/api\/v1\/models\/(.+)\/endpoints/);
      if (ep && globalThis.__hostsFinti[decodeURIComponent(ep[1])]) {
        const endpoints = globalThis.__hostsFinti[decodeURIComponent(ep[1])].map((n) => ({ provider_name: n, tag: n.toLowerCase() }));
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('firestore.googleapis.com') && url.includes('config/models')) {
        const d = globalThis.__docModelli;
        d.letture += 1;
        const doc = { models: d.models, modelRegistry: d.modelRegistry };
        if (d.ritardoMs) await new Promise((r) => setTimeout(r, d.ritardoMs));
        return new Response(JSON.stringify({ fields: { models: fs(doc.models), modelRegistry: fs(doc.modelRegistry) } }), { status: 200 });
      }
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        const data = url.includes('output_modalities') ? [] : catalogo;
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, CATALOGO);
}

// L'owner pubblica i predefiniti: arrivano come arriverebbero dalla rete, rilettura compresa.
async function pubblica(app, { models, registry, ritardoMs = 0, rileggi = true }) {
  await app.evaluate(async (_e, x) => {
    Object.assign(globalThis.__docModelli, { models: x.models, modelRegistry: x.registry, ritardoMs: x.ritardoMs });
    if (x.rileggi) await globalThis.__filoDefaults.refresh();
  }, { models, registry, ritardoMs, rileggi });
}

const effettive = (app) => app.evaluate(async () => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  return (await req('./services/impostazioniEffettive').getEffectiveSettings()).models;
});
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

async function predefinitiConKimi(app) {
  await reteFinta(app);
  const T = await app.evaluate(() => ({ registry: globalThis.SN_TEST_MODELS.registry, models: globalThis.SN_TEST_MODELS.models }));
  const registry = { ...T.registry, kimi: KIMI };
  await pubblica(app, { models: T.models, registry });
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} }));
  return { registry, models: T.models };
}

test('a mano: la chat cambiata resta quando l’owner aggiorna i predefiniti, le traduzioni seguono, «Torna al predefinito» la riporta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { registry, models } = await predefinitiConKimi(app);
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sceltePerFunzione')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/modelli-per-funzione-prima.png`, fullPage: true });

  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const riga = page.locator('.sn-scelta-row[data-action="filo_chat"]');
  await expect(riga).toBeVisible();
  // Aperta la riga, la funzione non è ancora cambiata: parte dal predefinito.
  await expect(riga.locator('.sn-chain-input').first()).toHaveValue('deepseek');
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
  // Cambiato il primo modello, il ripiego del predefinito resta dietro di lui.
  await riga.locator('.sn-chain-input').first().fill('kimi');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('kimi, gemma');
  await expect.poll(async () => (await effettive(app)).filo_chat).toBe('kimi, gemma');
  await page.screenshot({ path: `${SHOTS}/modelli-per-funzione-dopo.png`, fullPage: true });

  // L'owner cambia i predefiniti di chat e traduzioni.
  await pubblica(app, { models: { ...models, filo_chat: 'gemma', translate_selection: 'gemma' }, registry });
  const dopo = await effettive(app);
  expect(dopo.filo_chat, 'la scelta della chat resta').toBe('kimi, gemma');
  expect(dopo.translate_selection, 'le traduzioni seguono l’owner').toBe('gemma');
  await expect(riga).toBeVisible();

  // Dopo un ricaricamento la riga c'è ancora, ed è l'unica.
  await page.reload();
  await expect(page.locator('.sn-scelta-row')).toHaveCount(1, { timeout: 10_000 });
  await page.locator('.sn-scelta-row[data-action="filo_chat"] .sn-scelta-torna').click();
  await expect(page.locator('.sn-scelta-row')).toHaveCount(0);
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('');
  expect((await effettive(app)).filo_chat).toBe('gemma');
});

test('dalla pagina, senza una chiave propria, un id che i crediti di Filo non pagano è respinto sotto la fila e non si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: '' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const riga = page.locator('.sn-scelta-row[data-action="filo_chat"]');
  const primo = riga.locator('.sn-chain-input').first();
  await primo.fill('openai/gpt-4o');
  await page.keyboard.press('Tab');
  await expect(riga.locator('.sn-chain-msg')).toHaveText(/^Con «openai\/gpt-4o» questa funzione non parte con la chiave di Filo/, { timeout: 6_000 });
  await expect(primo).toHaveValue('deepseek');
  await page.waitForTimeout(800);
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
  // Con una chiave propria lo stesso id passa: paga chi l'ha scritta.
  await page.locator('#apiKey').fill('sk-or-v1-propria');
  await primo.fill('openai/gpt-4o');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 8_000 }).toMatch(/^openai\/gpt-4o/);
});

test('il modello scelto sparisce dal registro: la funzione torna al predefinito e un avviso lo dice', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry, models } = await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    window.__avvisi = [];
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.SHOW_TOAST) window.__avvisi.push(m.text); });
  });
  const senzaKimi = { ...registry };
  delete senzaKimi.kimi;
  await pubblica(app, { models, registry: senzaKimi });
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('');
  expect((await effettive(app)).filo_chat).toBe(models.filo_chat);
  await expect.poll(() => page.evaluate(() => window.__avvisi.join('\n')), { timeout: 8_000 })
    .toMatch(/Il modello che avevi scelto per «Home — chat con Filo» non c'è più: torna quello predefinito/);
  await expect(page.locator('.sn-scelta-row')).toHaveCount(0, { timeout: 8_000 });
});

async function homeDi(app) {
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  const p = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await p.waitForLoadState('domcontentloaded');
  return p;
}
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    globalThis.__esiti = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const ultimo = [...messages].reverse().find((m) => m.role === 'tool');
      if (ultimo) globalThis.__esiti.push(String(ultimo.content || ''));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}
const strumento = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('a parole: «usa Kimi per la chat» chiede l’OK dicendo che costa di più, cambia solo la chat, e «che modello usi per la chat?» risponde', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await predefinitiConKimi(app);
  await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySource = async () => 'own'; });

  const leggi = strumento('c1', 'CAPACITA_DETTAGLIO', { ids: ['save-for-later'] });
  await modelloFinto(app, [
    { toolCalls: [leggi, strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: kimi' })] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('usa Kimi per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toMatch(/Costa di più di quello che usa adesso \(«deepseek»\)/);
  await chat.screenshot({ path: `${SHOTS}/modelli-per-funzione-chat-ok.png` });
  expect((await impostazioni(app)).modelliScelti.filo_chat || '', 'prima dell’OK non è cambiato niente').toBe('');
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  // Come dalla riga della pagina: kimi al posto del primo, il ripiego del predefinito dietro.
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('kimi, gemma');
  const m = await effettive(app);
  expect(m.filo_chat).toBe('kimi, gemma');
  expect((await impostazioni(app)).useDefaultModels, 'i predefiniti restano accesi').toBe(true);
  expect(m.translate_selection).toBe('deepseek-flash, gemma-lite');

  // La lettura a parole.
  await expect(chat.locator('.sn-confirm-host')).toBeHidden({ timeout: 10_000 });
  await modelloFinto(app, [
    { toolCalls: [strumento('l1', 'LEGGI_IMPOSTAZIONI', { cerca: 'che modello usi per la chat' })] },
    { text: 'Uso kimi.' },
  ]);
  await chat.locator('#input').fill('che modello usi per la chat?');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esiti.join('\n')), { timeout: 15_000 })
    .toMatch(/Home — chat con Filo: kimi, ripiego gemma \(scelto da te sopra i Modelli predefiniti\)/);
  const esito = await app.evaluate(() => globalThis.__esiti.join('\n'));
  expect(esito).toMatch(/kimi → moonshotai\/kimi-k2/);
  expect(esito, 'una riga col codice al posto del nome').not.toMatch(/=>|quello predefinito/);

  // Chiesto per soprannome, il registro arriva coi prezzi: «più economico» ha di che scegliere.
  await modelloFinto(app, [
    { toolCalls: [strumento('l2', 'LEGGI_IMPOSTAZIONI', { cerca: 'quanto costa kimi' })] },
    { text: 'Ecco.' },
  ]);
  await chat.locator('#input').fill('quanto costa kimi?');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esiti.join('\n')), { timeout: 15_000 })
    .toMatch(/kimi → moonshotai\/kimi-k2 \(Kimi K2\), \$0\.60 entrata \/ \$2\.50 uscita/);

  // «Predefinito» a parole la riporta davvero, dopo l'OK.
  await expect(chat.locator('#sendBtn')).toBeEnabled();
  await modelloFinto(app, [
    { toolCalls: [strumento('m2', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: predefinito' })] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.locator('#input').fill('torna al modello predefinito per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toMatch(/quello predefinito/);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 8_000 }).toBe('');
  expect((await effettive(app)).filo_chat).toBe('deepseek, gemma');
});

test('a parole coi crediti di Filo un modello che i crediti non pagano è respinto prima dell’OK, e niente cambia', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await predefinitiConKimi(app);
  await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySourceOf = async () => 'personal'; });
  await modelloFinto(app, [
    { toolCalls: [strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: openai/gpt-4o' })] },
    { text: 'Non si può.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('usa GPT-4o per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esiti.join('\n')), { timeout: 15_000 })
    .toMatch(/NON applicata: Con «openai\/gpt-4o» questa funzione non parte con la chiave di Filo/);
  expect(await confirmText(chat)).toBe('');
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
});

// #1694.2 — Coi propri modelli i pesi aperti di una riga contano per i crediti solo se il registro condiviso li conferma:
// prima la chat leggeva la riga com'era scritta e dava l'OK a un modello che poi la chiamata vera rifiutava.
test('#1694.2 — coi propri modelli e i crediti di Filo, a parole un modello a pesi aperti che il registro condiviso non conferma è respinto prima dell’OK, come nella pagina', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await reteFinta(app);
  const T = await app.evaluate(() => ({ registry: globalThis.SN_TEST_MODELS.registry, models: globalThis.SN_TEST_MODELS.models }));
  const libeccio = { provider: 'openrouter', model: 'acme/libeccio-7b', weights: 'open' };
  await pubblica(app, { models: T.models, registry: { ...T.registry, libeccio } });
  const propri = { ...T.registry, libeccio, maestrale: { provider: 'openrouter', model: 'acme/maestrale-7b', weights: 'open' } };
  await app.evaluate(async (_e, x) => {
    globalThis.SN_WALLET_MAIN.keySourceOf = async () => 'personal';
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: x.propri, models: x.models });
  }, { propri, models: T.models });
  const prima = (await impostazioni(app)).models.filo_chat;
  expect((await impostazioni(app)).modelRegistry.maestrale.weights, 'la riga salvata si dichiara a pesi aperti').toBe('open');

  await modelloFinto(app, [
    { toolCalls: [strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: maestrale' })] },
    { text: 'Non si può.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('usa maestrale per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esiti.join('\n')), { timeout: 15_000 })
    .toMatch(/NON applicata: Con «maestrale» questa funzione non parte con la chiave di Filo/);
  expect(await confirmText(chat), 'nessun OK chiesto').toBe('');
  expect((await impostazioni(app)).models.filo_chat).toBe(prima);

  // La riga che il registro condiviso conferma riceve la domanda: il rifiuto viene dai pesi non confermati.
  const confermato = await esegui(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'modello_funzione', valore: 'Chat con Filo: libeccio' });
  expect(confermato.needsConfirm, JSON.stringify(confermato)).toBeTruthy();

  // L'avviso sotto la catena della pagina dice la stessa frase della chat, e la cifra accanto lo segna.
  const respinto = await esegui(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'modello_funzione', valore: 'Chat con Filo: maestrale' });
  expect(respinto.executed).toBe(false);
  const page = await openTab(OPTIONS_URL);
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator(':scope > label', { hasText: /^Home — chat con Filo$/ }) });
  const primo = cella.locator('.sn-chain-input').first();
  await expect(primo).toBeVisible({ timeout: 10_000 });
  await primo.fill('maestrale');
  await page.keyboard.press('Tab');
  await expect(cella.locator('.sn-chain-warn')).toHaveText(respinto.output.error, { timeout: 6_000 });
  await expect(cella.locator('.sn-chain-cost').first()).toHaveText('solo con la tua chiave', { timeout: 15_000 });
  await cella.screenshot({ path: `${SHOTS}/modelli-per-funzione-pesi-non-confermati.png` });
});

test('coi predefiniti accesi le chiavi OpenRouter e Tavily si vedono e Tavily si salva', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#useDefaultModels')).toBeChecked({ timeout: 8_000 });
  await expect(page.locator('#apiKey')).toBeVisible();
  await expect(page.locator('#apiKeyTavily')).toBeVisible();
  // Senza le righe che le spiegano, il campo dice di quale servizio è, e il nome si spiega al passaggio.
  await expect(page.locator('label[for="apiKey"]')).toHaveText('Chiave OpenRouter (facoltativa)');
  await expect(page.locator('label[for="apiKeyTavily"]')).toHaveText('Chiave Tavily (facoltativa)');
  await page.locator('label[for="apiKey"] .filo-spiega').hover();
  await expect(page.locator('.filo-spiega-riquadro')).toContainText('Con la settimana di Filo non serve');
  await page.locator('#apiKeyTavily').fill('tvly-prova-123');
  await page.locator('#apiKeyTavily').press('Tab');
  await expect.poll(async () => (await impostazioni(app)).apiKeys.tavily, { timeout: 8_000 }).toBe('tvly-prova-123');
  await page.screenshot({ path: `${SHOTS}/modelli-chiavi-con-predefiniti.png`, fullPage: true });
});

test('il perché di un modello respinto sta sotto la fila senza spostare il modello di riserva; l’id grezzo di sola voce non si salva', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: T.registry, models: { ...T.models, explain: 'deepseek-flash, gemma-lite' } });
  });
  const page = await openTab(OPTIONS_URL);
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator(':scope > label', { hasText: 'Spiega (inline)' }) });
  await expect(cella.locator('.sn-chain-input')).toHaveCount(2, { timeout: 10_000 });
  const primo = cella.locator('.sn-chain-input').first();
  const secondo = cella.locator('.sn-chain-input').nth(1);
  // Posizioni rispetto alla pillola: la pagina può scorrere fra le due misure.
  const posto = async () => {
    const [s, p] = await Promise.all([secondo.boundingBox(), cella.locator('.sn-chain').boundingBox()]);
    return { x: Math.round(s.x - p.x), y: Math.round(s.y - p.y), alta: Math.round(p.height), p };
  };
  // La cifra del costo arriva col listino e allarga il segmento: si misura dopo, o lo spostamento sarebbe suo.
  await expect(cella.locator('.sn-chain-cost').first()).not.toHaveText('…', { timeout: 15_000 });
  const prima = await posto();

  await primo.fill('kokoro');
  await page.keyboard.press('Tab');
  const msg = cella.locator('.sn-chain-msg');
  await expect(msg).toHaveText(/Modello non adatto: \S/, { timeout: 4_000 });
  const dopo = await posto();
  expect({ x: dopo.x, y: dopo.y, alta: dopo.alta }, 'il modello di riserva si è spostato').toEqual({ x: prima.x, y: prima.y, alta: prima.alta });
  const m = await msg.boundingBox();
  expect(m.y, 'l’avviso sta sotto la fila').toBeGreaterThanOrEqual(dopo.p.y + dopo.p.height - 1);
  await cella.screenshot({ path: `${SHOTS}/modelli-rifiuto-sotto-la-fila.png` });

  for (const grezzo of ['hexgrad/kokoro-82m', 'deepgram/aura-2']) {
    await primo.fill(grezzo);
    await page.keyboard.press('Tab');
    await expect(primo).toHaveValue('deepseek-flash');
    await expect(msg).toHaveText(/Modello non adatto: .*testo/);
  }
  await page.waitForTimeout(1500);
  const salvato = (await impostazioni(app)).models.explain;
  expect(salvato).toBe('deepseek-flash, gemma-lite');
});

test('la pagina Modelli si apre subito con la copia in memoria e si aggiorna quando la rete lenta risponde', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry, models } = await predefinitiConKimi(app);
  // La copia in memoria è vecchia di ore, e la rete adesso impiega sei secondi.
  await app.evaluate(() => { const D = globalThis.__filoDefaults; D._setAdesso(() => Date.now() + 3 * 3600 * 1000); });
  await pubblica(app, { models, registry: { ...registry, nuovo: { provider: 'openrouter', model: 'google/gemma-4-31b-it' } }, ritardoMs: 6000, rileggi: false });
  const t0 = Date.now();
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#defaultModelsList .sn-default-model-cell', { hasText: /^kimi$/ })).toBeVisible({ timeout: 4_000 });
  const attesa = Date.now() - t0;
  expect(attesa, `la lista ha aspettato la rete (${attesa} ms)`).toBeLessThan(5000);
  await expect(page.locator('#defaultModelsList .sn-default-model-cell', { hasText: /^nuovo$/ })).toHaveCount(0);
  // Arrivata la risposta, la lista si aggiorna da sola.
  await expect(page.locator('#defaultModelsList .sn-default-model-cell', { hasText: /^nuovo$/ })).toBeVisible({ timeout: 15_000 });
  await app.evaluate(() => globalThis.__filoDefaults._setAdesso(null));
});

test.describe('Deck builder in pausa per chi non è owner', () => {
  test.use({ inPausaAperte: false });
  test('nessuna funzione dei Mazzi fra i modelli, né nella griglia né fra quelle da cambiare', async ({ app, openTab }) => {
    await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true }));
    const page = await openTab(OPTIONS_URL);
    await expect(page.locator('#aggiungiScelta option').nth(1)).toBeAttached({ timeout: 8_000 });
    await expect(page.locator('#aggiungiScelta option', { hasText: 'Mazzi' })).toHaveCount(0);
    await page.uncheck('#useDefaultModels');
    await expect(page.locator('#modelsGrid > div').first()).toBeVisible();
    await expect(page.locator('#modelsGrid > div > label', { hasText: 'Mazzi' })).toHaveCount(0);
    await expect(page.locator('#modelsGrid > div > label', { hasText: 'Home — chat con Filo' })).toHaveCount(1);
  });
});

// ── #1698.1 ──────────────────────────────────────────────────────────────────

// Un'azione come la manda la chat, al main che la esegue davvero.
const esegui = (app, action, opzioni = {}) => app.evaluate(async (_e, x) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  return req('./services/handlers').eseguiAzioneFilo(x.action, x.opzioni);
}, { action, opzioni });

async function apriRigaChat(page) {
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  return page.locator('.sn-scelta-row[data-action="filo_chat"]');
}

test('#1698.1 — nella riga un soprannome scritto male è respinto sotto la fila con i nomi che ci sono, come a parole, e non si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry } = await predefinitiConKimi(app);
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  const primo = riga.locator('.sn-chain-input').first();
  await primo.fill('kimmi');
  await page.keyboard.press('Tab');
  const msg = riga.locator('.sn-chain-msg');
  await expect(msg).toHaveText(`«kimmi» non è fra i modelli predefiniti: ci sono ${Object.keys(registry).join(', ')}`, { timeout: 4_000 });
  await expect(primo).toHaveValue('deepseek');
  await page.screenshot({ path: `${SHOTS}/modelli-per-funzione-nome-sbagliato.png`, fullPage: true });
  await page.waitForTimeout(800);
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
  // A parole lo stesso nome ha lo stesso rifiuto.
  const r = await esegui(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'modello_funzione', valore: 'Chat con Filo: kimmi' });
  expect(r.output.error).toBe(await msg.textContent());
  // Un nome giusto, subito dopo, passa.
  await primo.fill('kimi');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('kimi, gemma');
  await expect(msg).toBeHidden();
});

test('#1698.1 — la riga e la chat dicono lo stesso «non parte»: proprietario con «solo pesi aperti», servito solo da esclusi', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry, models } = await predefinitiConKimi(app);
  const conAltri = {
    ...registry,
    gpt: { provider: 'openrouter', model: 'openai/gpt-4o', label: 'GPT-4o' },
    glm: { provider: 'openrouter', model: 'z-ai/glm-4.6', weights: 'open' },
  };
  await pubblica(app, { models, registry: conAltri });
  await app.evaluate(async () => {
    globalThis.__hostsFinti['z-ai/glm-4.6'] = ['DeepSeek'];
    await globalThis.SN_STORAGE.updateSettings({ openWeightsOnly: true });
  });
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  const primo = riga.locator('.sn-chain-input').first();
  const msg = riga.locator('.sn-chain-msg');
  for (const [nome, frase] of [['gpt', /^Con «gpt» questa funzione non parte con «solo modelli a pesi aperti» acceso/], ['glm', /^Con «glm» questa funzione non parte: lo serve solo DeepSeek, che Filo esclude\.$/]]) {
    await primo.fill(nome);
    await page.keyboard.press('Tab');
    await expect(msg).toHaveText(frase, { timeout: 6_000 });
    await expect(primo).toHaveValue('deepseek');
    const r = await esegui(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'modello_funzione', valore: `Chat con Filo: ${nome}` });
    expect(r.executed, `${nome}: a parole chiedeva l'OK`).toBe(false);
    expect(r.output.error, `${nome}: a parole un'altra frase`).toBe(await msg.textContent());
  }
  await page.screenshot({ path: `${SHOTS}/modelli-per-funzione-non-parte.png`, fullPage: true });
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
});

test('#1698.1 — nella riga il ripiego del predefinito messo primo si salva una volta sola, come a parole', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  await expect(riga.locator('.sn-chain-input')).toHaveCount(2);
  await riga.locator('.sn-chain-input').first().fill('gemma');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('gemma');
  // La fila mostra quello che si è salvato.
  await expect(riga.locator('.sn-chain-input')).toHaveCount(1);
  await expect(riga.locator('.sn-chain-input').first()).toHaveValue('gemma');
  expect((await effettive(app)).filo_chat).toBe('gemma');
});

test('#1698.1 — l’owner toglie o rinomina il solo ripiego: la scelta resta col modello scelto, senza avviso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry, models } = await predefinitiConKimi(app);
  // Un ripiego che i modelli delle prove non hanno già: lo tiene solo il documento dell'owner.
  const riserva = { provider: 'openrouter', model: 'google/gemma-4-31b-it', weights: 'open' };
  await pubblica(app, { models: { ...models, filo_chat: 'deepseek, riserva' }, registry: { ...registry, riserva } });
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi, riserva' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"] .sn-chain-input')).toHaveCount(2, { timeout: 15_000 });
  await page.evaluate(() => {
    window.__avvisi = [];
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.SHOW_TOAST) window.__avvisi.push(m.text); });
  });
  await pubblica(app, { models: { ...models, filo_chat: 'deepseek, riserva2' }, registry: { ...registry, riserva2: riserva } });
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('kimi');
  expect((await effettive(app)).filo_chat).toBe('kimi');
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"] .sn-chain-input')).toHaveCount(1, { timeout: 8_000 });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__avvisi.join('\n'))).not.toMatch(/non c'è più/);
});

test('#1698.1 — confermato, si salva la catena che il main ha controllato, non una scritta nell’azione', async ({ app }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi, gemma' } }));
  // «Torna al predefinito»: chiesto l'OK su «quello predefinito», fra la domanda e la conferma l'azione porta un'altra catena.
  const r = await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const { eseguiAzioneFilo } = req('./services/handlers');
    const action = { type: 'IMPOSTA_PREFERENZA', chiave: 'modello_funzione', valore: 'Chat con Filo: predefinito' };
    const domanda = await eseguiAzioneFilo(action);
    action._cateneModello = { filo_chat: 'gemma-lite' };
    return { domanda, ...(await eseguiAzioneFilo(action, { confirmed: true })) };
  });
  expect(r.domanda.needsConfirm, JSON.stringify(r.domanda)).toBeTruthy();
  expect(r.executed, JSON.stringify(r)).toBe(true);
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
  expect((await effettive(app)).filo_chat).toBe('deepseek, gemma');
});

test.describe('Deck builder: aperto o messo in pausa con la pagina aperta', () => {
  test.use({ inPausaAperte: false });
  test('#1698.1 — la griglia si ridisegna e la lettura a parole segue lo stato vero dell’app', async ({ app, openTab }) => {
    test.setTimeout(60_000);
    // L'interruttore dell'owner come lo manda Firestore, letto dal cancello vero.
    const imposta = (aperto) => app.evaluate(async (_e, on) => {
      if (!globalThis.__fetchVeroMazzi) {
        const vero = globalThis.fetch;
        globalThis.__fetchVeroMazzi = vero;
        globalThis.fetch = async (input, init) => {
          const url = String((input && input.url) || input);
          if (url.includes('firestore.googleapis.com') && url.includes('config/mazzi')) {
            return new Response(JSON.stringify({ fields: { openToAll: { booleanValue: globalThis.__mazziAperti === true } } }), { status: 200 });
          }
          return vero(input, init);
        };
      }
      globalThis.__mazziAperti = on;
      const Module = process.getBuiltinModule('module');
      const path = process.getBuiltinModule('path');
      const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
      const P = req('./services/inPausa');
      await P.cancello('mazzi').rileggiOra();
      return (await P.cancello('mazzi').rileggiOra()).visible;
    }, aperto);
    const lettura = async () => JSON.stringify((await esegui(app, { type: 'LEGGI_IMPOSTAZIONI', cerca: 'modelli' })).output);
    expect(await imposta(false)).toBe(false);
    await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false }));
    const page = await openTab(OPTIONS_URL);
    const mazzi = page.locator('#modelsGrid > div > label', { hasText: 'Mazzi' });
    await expect(page.locator('#modelsGrid > div > label', { hasText: 'Home — chat con Filo' })).toHaveCount(1, { timeout: 8_000 });
    await expect(mazzi).toHaveCount(0);
    expect(await lettura()).not.toMatch(/Mazzi — /);

    expect(await imposta(true)).toBe(true);
    await expect(mazzi).toHaveCount(4, { timeout: 8_000 });
    expect(await lettura()).toMatch(/Mazzi — parere su una carta/);

    expect(await imposta(false)).toBe(false);
    await expect(mazzi).toHaveCount(0, { timeout: 8_000 });
    expect(await lettura()).not.toMatch(/Mazzi — /);
  });
});

test('con il Deck builder aperto le funzioni dei Mazzi ci sono', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#modelsGrid > div > label', { hasText: 'Mazzi' })).toHaveCount(4, { timeout: 8_000 });
});
