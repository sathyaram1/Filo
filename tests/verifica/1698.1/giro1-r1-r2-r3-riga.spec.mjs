// Verifica #1698.1, giro 1: la riga di una funzione cambiata sopra i predefiniti, con le uscite in fretta (clic su «+»,
// Ctrl+W) e un soprannome con la maiuscola. Il documento dei predefiniti e il listino sono un fetch finto nel main.

import { test, expect } from '../../fixtures/electron.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const KIMI = { label: 'Kimi K2', provider: 'openrouter', model: 'moonshotai/kimi-k2', inputs: ['text'], outputs: ['text'] };
const GPT = { label: 'GPT-4o', provider: 'openrouter', model: 'openai/gpt-4o' };
const CATALOGO = [
  { id: 'moonshotai/kimi-k2', pricing: { prompt: '0.0000006', completion: '0.0000025' } },
  { id: 'openai/gpt-4o', pricing: { prompt: '0.0000025', completion: '0.00001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'google/gemma-4-31b-it', pricing: { prompt: '0.0000001', completion: '0.0000003' } },
  { id: 'google/gemma-4-26b-a4b-it', pricing: { prompt: '0.00000004', completion: '0.00000012' } },
];

// `ritardoHostMs`: chi serve un modello arriva con la rete di tutti i giorni, non in un istante.
async function reteFinta(app, { ritardoHostMs = 0 } = {}) {
  await app.evaluate((_e, x) => {
    const vero = globalThis.__fetchVeroModelli || globalThis.fetch;
    globalThis.__fetchVeroModelli = vero;
    globalThis.__docModelli = globalThis.__docModelli || { models: {}, modelRegistry: {} };
    const fs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (Array.isArray(v)) return { arrayValue: { values: v.map(fs) } };
      if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, y]) => [k, fs(y)])) } };
      return { nullValue: null };
    };
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      const ep = url.match(/^https:\/\/openrouter\.ai\/api\/v1\/models\/(.+)\/endpoints/);
      if (ep) {
        if (x.ritardoHostMs) await new Promise((r) => setTimeout(r, x.ritardoHostMs));
        // Un fornitore indipendente: nessun modello è fermato da chi lo serve.
        const endpoints = [{ provider_name: 'Together', tag: 'together' }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('firestore.googleapis.com') && url.includes('config/models')) {
        const d = globalThis.__docModelli;
        return new Response(JSON.stringify({ fields: { models: fs(d.models), modelRegistry: fs(d.modelRegistry) } }), { status: 200 });
      }
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        const data = url.includes('output_modalities') ? [] : x.catalogo;
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, { catalogo: CATALOGO, ritardoHostMs });
}

async function predefiniti(app, opzioni) {
  await reteFinta(app, opzioni);
  const T = await app.evaluate(() => ({ registry: globalThis.SN_TEST_MODELS.registry, models: globalThis.SN_TEST_MODELS.models }));
  const registry = { ...T.registry, kimi: KIMI, gpt: GPT };
  await app.evaluate(async (_e, x) => {
    Object.assign(globalThis.__docModelli, { models: x.models, modelRegistry: x.registry });
    await globalThis.__filoDefaults.refresh();
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: '' }, modelliScelti: {} });
  }, { models: T.models, registry });
  return { registry, models: T.models };
}

const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

async function apriRigaChat(page) {
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#defaultModelsList .sn-default-model-row').nth(1)).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  return page.locator('.sn-scelta-row[data-action="filo_chat"]');
}

const premi = (app, tasti) => app.evaluate(({ BrowserWindow }, t) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const tab = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  for (const e of t) tab.view.webContents.sendInputEvent(e);
}, tasti);
async function ctrlW(app) {
  await premi(app, [{ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] }]);
  await new Promise((r) => setTimeout(r, 60));
  await premi(app, [{ type: 'keyDown', keyCode: 'W', modifiers: ['control'] }]);
}

test('r1 un modello che coi crediti di Filo non parte, scritto e subito «+» per aggiungere un ripiego, non si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app);
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  const primo = riga.locator('.sn-chain-input').first();
  await primo.fill('gpt');
  // Il clic su «+» toglie il fuoco al campo: è la conferma del segmento, come Tab.
  await riga.locator('.sn-chain-add').click();
  await page.waitForTimeout(2500);
  const salvata = (await impostazioni(app)).modelliScelti.filo_chat || '';
  await page.screenshot({ path: 'tests/.shots/verifica-1698.1-r1-piu.png', fullPage: true });
  expect(salvata, 'salvato un modello che non parte').not.toMatch(/^gpt/);
  await expect(riga.locator('.sn-chain-msg')).toHaveText(/^Con «gpt» questa funzione non parte coi crediti di Filo/);
});

test('r1 scelto un modello nella riga e chiusa subito la pagina con Ctrl+W, con la rete lenta, la scelta è salvata', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app, { ritardoHostMs: 1200 });
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  const primo = riga.locator('.sn-chain-input').first();
  await primo.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('kimi');
  await ctrlW(app);
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url.startsWith('filo://options/options'))), { timeout: 5_000 }).toBe(false);
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 6_000 }).toBe('kimi, gemma');
});

test('CONTROLLO kimi con Tab e pagina aperta si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app, { ritardoHostMs: 1200 });
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  await riga.locator('.sn-chain-input').first().fill('kimi');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 8_000 }).toBe('kimi, gemma');
});

test('r3 nella riga «Kimi» con la maiuscola vale kimi: non è un nome sbagliato', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app);
  const page = await openTab(OPTIONS_URL);
  const riga = await apriRigaChat(page);
  const primo = riga.locator('.sn-chain-input').first();
  await primo.fill('Kimi');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/verifica-1698.1-r3-maiuscola.png', fullPage: true });
  await expect(riga.locator('.sn-chain-msg')).toBeHidden();
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 6_000 }).toBe('kimi, gemma');
});
