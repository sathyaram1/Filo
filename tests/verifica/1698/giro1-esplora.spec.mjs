// Verifica #1698 giro 1: strade che la consegna non prova (riga per funzione coi predefiniti, «torna al predefinito»
// e modello più economico a parole, funzioni dei Mazzi nascoste anche nella lettura e nella scrittura a parole).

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
    const vero = globalThis.__fetchVeroV || globalThis.fetch;
    globalThis.__fetchVeroV = vero;
    globalThis.__docV = globalThis.__docV || { models: {}, modelRegistry: {} };
    const fs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (Array.isArray(v)) return { arrayValue: { values: v.map(fs) } };
      if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } };
      return { nullValue: null };
    };
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (url.includes('firestore.googleapis.com') && url.includes('config/models')) {
        const d = globalThis.__docV;
        return new Response(JSON.stringify({ fields: { models: fs(d.models), modelRegistry: fs(d.modelRegistry) } }), { status: 200 });
      }
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        const data = url.includes('output_modalities') ? [] : catalogo;
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, CATALOGO);
}

async function predefiniti(app) {
  await reteFinta(app);
  const T = await app.evaluate(() => ({ registry: globalThis.SN_TEST_MODELS.registry, models: globalThis.SN_TEST_MODELS.models }));
  const registry = { ...T.registry, kimi: KIMI };
  await app.evaluate(async (_e, x) => {
    Object.assign(globalThis.__docV, { models: x.models, modelRegistry: x.registry });
    await globalThis.__filoDefaults.refresh();
  }, { models: T.models, registry });
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} }));
  return { registry, models: T.models };
}

const effettive = (app) => app.evaluate(async () => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  return (await req('./services/impostazioniEffettive').getEffectiveSettings()).models;
});
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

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

test('riga per funzione coi predefiniti: id grezzo di sola voce e nome che non esiste non si salvano', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app);
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const riga = page.locator('.sn-scelta-row[data-action="filo_chat"]');
  const primo = riga.locator('.sn-chain-input').first();
  await expect(primo).toHaveValue('deepseek');
  for (const v of ['hexgrad/kokoro-82m', 'kokoro']) {
    await primo.fill(v);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(800);
    expect((await impostazioni(app)).modelliScelti.filo_chat || '', `${v} salvato per la chat`).toBe('');
  }
  await page.screenshot({ path: `${SHOTS}/verifica-1698-riga-respinta.png`, fullPage: true });
});

test('a parole: un modello più economico lo dice, «predefinito» la riporta, la sola voce è respinta', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  const { models } = await predefiniti(app);
  await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySource = async () => 'own'; });
  const leggi = strumento('c1', 'CAPACITA_DETTAGLIO', { ids: ['save-for-later'] });

  await modelloFinto(app, [
    { toolCalls: [leggi, strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: gemma-lite' })] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('usa un modello più economico per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toMatch(/Costa di meno/);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat, { timeout: 8_000 }).toBe('gemma-lite');
  await expect(chat.locator('.sn-confirm-host')).toBeHidden({ timeout: 10_000 });

  await modelloFinto(app, [
    { toolCalls: [strumento('m2', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: predefinito' })] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.locator('#input').fill('rimetti il modello predefinito per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toMatch(/predefinito/);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).modelliScelti.filo_chat || '', { timeout: 8_000 }).toBe('');
  expect((await effettive(app)).filo_chat).toBe(models.filo_chat);
  await expect(chat.locator('.sn-confirm-host')).toBeHidden({ timeout: 10_000 });

  await modelloFinto(app, [
    { toolCalls: [strumento('m3', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Chat con Filo: hexgrad/kokoro-82m' })] },
    { text: 'Non si può.' },
  ]);
  await chat.locator('#input').fill('usa hexgrad/kokoro-82m per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => esiti(app), { timeout: 15_000 }).toMatch(/kokoro/);
  console.log('ESITO SOLA VOCE:', await esiti(app));
  await chat.waitForTimeout(1000);
  expect((await impostazioni(app)).modelliScelti.filo_chat || '').toBe('');
});

test('interruttore spento e riacceso: la scelta per funzione resta e vale', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await predefiniti(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi' } }));
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 15_000 });
  await page.uncheck('#useDefaultModels');
  await expect(page.locator('#sceltePerFunzione')).toBeHidden();
  await page.waitForTimeout(1500);
  await page.check('#useDefaultModels');
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 15_000 });
  expect((await effettive(app)).filo_chat).toBe('kimi');
});

test.describe('Deck builder in pausa', () => {
  test.use({ inPausaAperte: false });
  test('una scelta salvata per una funzione dei Mazzi non compare, né a parole', async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    await livelloAutonomia(app, 'conservativo');
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const chat = await homeDi(app);
    await predefiniti(app);
    await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { decks_chat_ai: 'kimi', filo_chat: 'kimi' } }));
    const page = await openTab(OPTIONS_URL);
    await expect(page.locator('.sn-scelta-row[data-action="filo_chat"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.sn-scelta-row[data-action="decks_chat_ai"]')).toHaveCount(0);

    await app.evaluate(() => { globalThis.SN_WALLET_MAIN.keySource = async () => 'own'; });
    await modelloFinto(app, [
      { toolCalls: [strumento('l1', 'LEGGI_IMPOSTAZIONI', { cerca: 'che modello usi per ogni funzione' })] },
      { text: 'Ecco.' },
    ]);
    await chat.bringToFront();
    await chat.locator('#input').fill('che modelli usi?');
    await chat.locator('#sendBtn').click();
    await expect.poll(() => esiti(app), { timeout: 15_000 }).toMatch(/Home — chat con Filo/);
    expect(await esiti(app)).not.toMatch(/Mazzi/);

    await modelloFinto(app, [
      { toolCalls: [strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Mazzi — etichette automatiche: kimi' })] },
      { text: 'Ok.' },
      { text: 'Fatto.' },
    ]);
    await chat.locator('#input').fill('usa kimi per le etichette dei mazzi');
    await chat.locator('#sendBtn').click();
    await chat.waitForTimeout(4000);
    console.log('ESITO MAZZI:', await esiti(app), '| CONFERMA:', await confirmText(chat).catch(() => ''));
    expect(await confirmText(chat).catch(() => '')).not.toMatch(/Mazzi/);
  });
});
