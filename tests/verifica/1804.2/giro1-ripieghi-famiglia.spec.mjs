// Verifica #1804.2 giro 1: la frase dei ripieghi coi Modelli predefiniti accesi, su una famiglia, dice quello che si salva.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const CATALOGO = [
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005' } },
];

async function prepara(app, shell) {
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate((_e, catalogo) => {
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        return new Response(JSON.stringify({ data: url.includes('output_modalities') ? [] : catalogo }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, CATALOGO);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
  });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab') && !w.url().includes('incognito'); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

async function chiedi(app, chat, valore, frase) {
  await app.evaluate(async (_e, v) => {
    const giri = [
      { toolCalls: [{ id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: v }) }] },
      { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' },
    ];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onToolCall, onDelta }) => {
      const g = giri[Math.min(n++, giri.length - 1)];
      for (const c of g.toolCalls || []) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (g.text) { try { onDelta && onDelta(g.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: g.text || '', toolCalls: g.toolCalls || [], reasoningDetails: [], finishReason: (g.toolCalls || []).length ? 'tool_calls' : 'stop' };
    };
  }, valore);
  await chat.bringToFront();
  await chat.locator('#input').fill(frase);
  await chat.locator('#sendBtn').click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(chat);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  return testo;
}

test('un modello uguale al predefinito di metà famiglia: la frase dà a ognuna i ripieghi che le restano', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const chat = await prepara(app, shell);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const testo = await chiedi(app, chat, 'deck builder: deepseek-flash', 'metti deepseek flash sul deck builder');
  await expect.poll(async () => { const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {}; return String(s[A.DECKS_CHAT] || ''); }, { timeout: 8_000 }).toBe('deepseek-flash, gemma');
  const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {};
  expect(String(s[A.DECKS_AUTOTAG] || '')).toBe('');
  console.log('[conferma]', testo);
  expect(testo).toMatch(/chat di ricerca carte, parere su una carta passano a «gemma»; etichette automatiche, filtro dei risultati di ricerca passano a «gemma-lite»/);
});

test('due modelli scelti: nessun ripiego del predefinito nella frase, e nessuno salvato', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const chat = await prepara(app, shell);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const testo = await chiedi(app, chat, 'deck builder: claude, deepseek-flash', 'deck builder su haiku, poi deepseek flash');
  await expect.poll(async () => { const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {}; return [s[A.DECKS_CHAT], s[A.DECKS_AUTOTAG]]; }, { timeout: 8_000 }).toEqual(['claude, deepseek-flash', 'claude, deepseek-flash']);
  console.log('[conferma]', testo);
  expect(testo).not.toMatch(/Se non risponde/);
});
