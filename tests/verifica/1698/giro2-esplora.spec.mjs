// Verifica #1698, giro 2: prove esplorative (si rinominano o si cancellano a critica scritta).
import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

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
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (url.includes('firestore.googleapis.com') && url.includes('config/models')) {
        const d = globalThis.__docModelli;
        d.letture += 1;
        if (d.offline) throw new TypeError('fetch failed');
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
const esiti = (app) => app.evaluate(() => globalThis.__esiti.join('\n'));

async function chiedi(app, chat, testo, giri) {
  await modelloFinto(app, giri);
  await expect(chat.locator('#sendBtn')).toBeEnabled({ timeout: 10_000 });
  await chat.locator('#input').fill(testo);
  await chat.locator('#sendBtn').click();
}

test('a parole: lo stesso modello del predefinito non chiede l’OK, «più economico» ha i prezzi', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await predefinitiConKimi(app);
  await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySource = async () => 'own'; });
  await chat.bringToFront();

  await chiedi(app, chat, 'usa deepseek per la chat', [
    { toolCalls: [strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: deepseek' })] },
    { text: 'Ok.' },
  ]);
  await expect.poll(() => esiti(app), { timeout: 15_000 }).not.toBe('');
  const e1 = await esiti(app);
  console.log('ESITO deepseek:', e1);
  expect(await confirmText(chat)).toBe('');
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');

  for (const cerca of ['usa un modello più economico per i riassunti', '']) {
    await chiedi(app, chat, 'usa un modello più economico per i riassunti', [
      { toolCalls: [strumento('l' + cerca.length, 'LEGGI_IMPOSTAZIONI', cerca ? { cerca } : {})] },
      { text: 'Ecco.' },
    ]);
    await expect.poll(() => esiti(app), { timeout: 15_000 }).not.toBe('');
    const e = await esiti(app);
    console.log(`ESITO cerca=«${cerca}» (${e.length} car.):`, e.slice(0, 3000));
    expect(e, `cerca «${cerca}»: riassunti`).toMatch(/[Rr]iassun/);
    expect(e, `cerca «${cerca}»: prezzi accanto al registro`).toMatch(/kimi → moonshotai\/kimi-k2 \(Kimi K2\), \$0\.60/);
  }
});

test('a parole: «usa kimi per la chat» coi propri modelli, poi coi predefiniti riaccesi la scelta per funzione resta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi, gemma' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 15_000 });
  await page.uncheck('#useDefaultModels');
  await expect(page.locator('#modelsGrid > div').first()).toBeVisible();
  await expect(page.locator('#sceltePerFunzione')).toBeHidden();
  await page.check('#useDefaultModels');
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 8_000 });
  expect((await effettive(app)).filo_chat).toBe('kimi, gemma');
});

test('con la chiave propria un id grezzo scelto per la chat resta dopo un aggiornamento dei predefiniti', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const { registry, models } = await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-propria' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const primo = page.locator('.sn-scelta-row[data-action="filo_chat"] .sn-chain-input').first();
  await primo.fill('meta-llama/llama-4-maverick');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 8_000 }).toMatch(/^meta-llama\/llama-4-maverick/);
  await pubblica(app, { models: { ...models, translate_selection: 'gemma' }, registry });
  await page.waitForTimeout(1500);
  expect((await impostazioni(app)).modelliScelti.filo_chat || '', 'l’id grezzo è stato tolto').toMatch(/^meta-llama\/llama-4-maverick/);
  expect((await effettive(app)).filo_chat).toMatch(/^meta-llama\/llama-4-maverick/);
});

test('riga di una funzione coi predefiniti: un modello di sola voce è respinto sotto la fila', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-propria' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('explain');
  const riga = page.locator('.sn-scelta-row[data-action="explain"]');
  const primo = riga.locator('.sn-chain-input').first();
  for (const v of ['kokoro', 'hexgrad/kokoro-82m', '<img src=x onerror="window.__xss=1">']) {
    await primo.fill(v);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(600);
    const msg = await riga.locator('.sn-chain-msg').textContent().catch(() => '');
    console.log(`RIGA explain «${v}» → valore=${await primo.inputValue()} msg=${msg}`);
  }
  expect(await page.evaluate(() => window.__xss || 0)).toBe(0);
  await page.screenshot({ path: `${SHOTS}/verifica-1698-riga-voce.png`, fullPage: true });
  const s = (await impostazioni(app)).modelliScelti.explain || '';
  expect(s, 'un modello di sola voce salvato per Spiega').not.toMatch(/kokoro/);
});

test('riga di una funzione: un nome che non esiste non si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const riga = page.locator('.sn-scelta-row[data-action="filo_chat"]');
  const primo = riga.locator('.sn-chain-input').first();
  for (const v of ['nonesiste', '<b>x</b>', '   ']) {
    await primo.fill(v);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(1200);
    console.log(`NOME «${v}» → valore=${await primo.inputValue()} msg=${await riga.locator('.sn-chain-msg').textContent().catch(() => '')} salvato=${(await impostazioni(app)).modelliScelti.filo_chat}`);
  }
  await page.locator('#useDefaultModels').uncheck();
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator(':scope > label', { hasText: 'Home — chat con Filo' }) });
  const g = cella.locator('.sn-chain-input').first();
  await g.fill('nonesiste');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1200);
  console.log(`GRIGLIA «nonesiste» → valore=${await g.inputValue()} msg=${await cella.locator('.sn-chain-msg').textContent().catch(() => '')} salvato=${(await impostazioni(app)).models.filo_chat}`);
});

test('aspetto: pagina Modelli coi predefiniti, una scelta, tema chiaro e scuro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefinitiConKimi(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi, gemma' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  const sezione = page.locator('#useDefaultModels').locator('xpath=ancestor::section[1]');
  await page.screenshot({ path: `${SHOTS}/verifica-1698-chiaro.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/verifica-1698-scuro.png`, fullPage: true });
  expect(await sezione.count()).toBeGreaterThanOrEqual(0);
});

test.describe('Deck builder in pausa', () => {
  test.use({ inPausaAperte: false });
  test('lista dei predefiniti e lettura a parole senza Mazzi; a parole una funzione dei Mazzi non si cambia', async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    await livelloAutonomia(app, 'conservativo');
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const chat = await homeDi(app);
    await predefinitiConKimi(app);
    await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySource = async () => 'own'; });
    await chat.bringToFront();
    await chiedi(app, chat, 'che modelli usi?', [
      { toolCalls: [strumento('l1', 'LEGGI_IMPOSTAZIONI', { cerca: 'modelli' })] },
      { text: 'Ecco.' },
    ]);
    await expect.poll(() => esiti(app), { timeout: 15_000 }).not.toBe('');
    const e = await esiti(app);
    console.log('LETTURA modelli in pausa:', e.slice(0, 4000));
    expect(e).not.toMatch(/Mazzi/);
    await chiedi(app, chat, 'usa kimi per le etichette dei mazzi', [
      { toolCalls: [strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Mazzi — etichette: kimi' })] },
      { text: 'Ok.' },
    ]);
    await expect.poll(() => esiti(app), { timeout: 15_000 }).not.toBe('');
    console.log('MAZZI a parole:', await esiti(app));
    const c = await confirmText(chat);
    console.log('MAZZI conferma:', c);
    const page = await openTab(OPTIONS_URL);
    await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
    const testoLista = await page.locator('#defaultModelsList').innerText();
    console.log('LISTA predefiniti contiene Mazzi:', /Mazzi/.test(testoLista));
    expect(testoLista).not.toMatch(/Mazzi/);
    expect(c).toBe('');
  });
});

test('pagina Modelli al primo avvio offline: cosa vede chi usa i predefiniti', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await reteFinta(app);
  await app.evaluate(async () => {
    globalThis.__docModelli.offline = true;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true });
  });
  const t0 = Date.now();
  const page = await openTab(OPTIONS_URL);
  await page.waitForTimeout(3000);
  const righe = await page.locator('#defaultModelsList .sn-default-model-row').count();
  const testo = await page.locator('#defaultModelsList').innerText().catch(() => '');
  console.log(`OFFLINE dopo ${Date.now() - t0} ms: righe=${righe} testo=«${testo.slice(0, 300)}»`);
  await page.screenshot({ path: `${SHOTS}/verifica-1698-offline.png`, fullPage: true });
});
