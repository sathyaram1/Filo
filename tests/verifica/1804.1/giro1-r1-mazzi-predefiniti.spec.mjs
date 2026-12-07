// #1804.1 giro 1 — una famiglia coi Modelli predefiniti accesi: i modelli di riserva delle quattro funzioni dei Mazzi
// sono diversi, e né la conferma né la risposta dopo il sì possono dire quelli della prima per tutte.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

async function homeDi(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab') && !w.url().includes('incognito'); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

async function prepara(app, scelti) {
  await app.evaluate(async (_e, sc) => {
    const T = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    const m = Object.fromEntries([A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER].map((a) => [a, sc]).filter(([, v]) => v));
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' }, modelliScelti: m });
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, scelti);
}

async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    globalThis.__visto = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      globalThis.__visto.push(messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}
const cambia = (valore) => ({ id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore }) });
const visto = (app) => app.evaluate(() => (globalThis.__visto || []).join('\n'));

test('r1 coi Modelli predefiniti «deck builder: claude»: la conferma non dice il ripiego della prima funzione per tutte e quattro', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app, '');
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  await modelloFinto(app, [{ toolCalls: [cambia('deck builder: claude')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await chat.bringToFront();
  await chat.locator('#input').fill('metti haiku sul deck builder');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(chat);
  console.log('[conferma]', testo);
  await chat.screenshot({ path: 'tests/.shots/v1804-1-conferma-predefiniti.png' });
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  const salvate = await expect.poll(async () => {
    const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {};
    return [s[A.DECKS_CHAT], s[A.DECKS_AUTOTAG]];
  }, { timeout: 8_000 }).not.toEqual([undefined, undefined]);
  void salvate;
  const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {};
  console.log('[salvate]', JSON.stringify(s));
  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/Impostazione applicata: Modello per «Mazzi/);
  const esito = ((await visto(app)).match(/[^\n]*Impostazione applicata: Modello per «Mazzi[^\n]*/) || [''])[0];
  console.log('[esito]', esito);
  // Le etichette e il filtro ripiegano su gemma-lite: se la conferma nomina un ripiego, nomina anche quello.
  expect(s[A.DECKS_AUTOTAG]).toMatch(/gemma-lite/);
  expect(esito).toMatch(/gemma-lite/);
  // La frase sui ripieghi della conferma vale per le quattro funzioni: non può nominare solo gemma.
  const ripiego = (testo.match(/Se non risponde passa a[^.]*\./) || [''])[0];
  console.log('[ripiego]', ripiego);
  if (ripiego) expect(ripiego).toMatch(/gemma-lite/);
});

test('r1 coi Modelli predefiniti «mazzi: di serie»: la risposta dice la catena predefinita di ogni funzione', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app, 'claude');
  await modelloFinto(app, [{ toolCalls: [cambia('mazzi: di serie')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await chat.bringToFront();
  await chat.locator('#input').fill('rimetti i mazzi di serie');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(chat);
  console.log('[conferma]', testo);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/Impostazione applicata: Modello per «Mazzi/);
  const esito = ((await visto(app)).match(/[^\n]*Impostazione applicata: Modello per «Mazzi[^\n]*/) || [''])[0];
  console.log('[esito]', esito);
  expect(esito).toMatch(/deepseek, ripiego gemma/);
  expect(esito).toMatch(/deepseek-flash, ripiego gemma-lite/);
  expect(esito).toMatch(/dai Modelli predefiniti/);
  const riga = chat.locator('.dash-activity-row', { hasText: 'Impostato · ' }).last();
  await expect(riga).toContainText('deepseek-v4-flash', { timeout: 10_000 });
});
