// Esplorazione della verifica di #1804, giro 2: «di serie» su una famiglia coi modelli propri, annullo della famiglia,
// zoom delle Preferenze fra i cambi recenti.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, scrollConfirmToEnd, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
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
const cambia = (valore, id = 'm1') => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore }) });
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

test('esplora: «mazzi: di serie» coi modelli propri rimette le catene dei predefiniti, e l\'annullo rimette le quattro', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  await app.evaluate(async (_e, mz) => {
    const T = globalThis.SN_TEST_MODELS;
    const models = { ...T.models };
    for (const a of mz) models[a] = 'claude';
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: T.registry, models, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
  }, mazzi);
  const serie = await app.evaluate(async () => {
    const M = process.getBuiltinModule('module');
    const mod = (re) => M._cache[Object.keys(M._cache).find((x) => re.test(x))].exports;
    const D = mod(/services[\\/]defaultsStore\.js$/);
    return (D.get() || {}).models || {};
  });
  console.log('[esplora] predefiniti dei mazzi:', JSON.stringify(mazzi.map((a) => serie[a])));
  await modelloFinto(app, [{ toolCalls: [cambia('mazzi: di serie')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await scrivi(chat, 'rimetti i mazzi di serie');
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  console.log('[esplora] conferma:', (await confirmText(chat)).replace(/\s+/g, ' ').slice(0, 600));
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => { const s = await impostazioni(app); return mazzi.map((a) => s.models[a]); }, { timeout: 8_000 }).not.toEqual(mazzi.map(() => 'claude'));
  const dopo = (await impostazioni(app)).models;
  console.log('[esplora] dopo:', JSON.stringify(mazzi.map((a) => dopo[a])));
  for (const a of mazzi) expect(dopo[a], a).toBeTruthy();
  await expect.poll(() => app.evaluate(() => (globalThis.__visto || []).join('\n')), { timeout: 10_000 }).toMatch(/Ora usa/);
  const visto = await app.evaluate(() => (globalThis.__visto || []).join('\n'));
  console.log('[esplora] esito al modello:', (visto.match(/[^\n]*Ora usa[^\n]*/) || [''])[0].slice(0, 400));
  // L'annullo del cambio rimette i quattro com'erano.
  const ev = await app.evaluate(async () => (await globalThis.SN_REGISTRO_CAMBI.lista()).at(-1));
  console.log('[esplora] evento:', JSON.stringify(ev).slice(0, 600));
  const r = await app.evaluate((_e, id) => globalThis.SN_REGISTRO_CAMBI.annulla(id, { via: 'interfaccia' }), ev.id);
  expect(r.ok).toBe(true);
  await expect.poll(async () => { const s = await impostazioni(app); return mazzi.map((a) => s.models[a]); }, { timeout: 8_000 }).toEqual(mazzi.map(() => 'claude'));
});

test('esplora: zoom con i tasti nelle Preferenze, poi la chat: i cambi recenti dicono «zoom delle Preferenze»', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' } });
  });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForLoadState('domcontentloaded');
  await pref.locator('body').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 2; i++) await pref.keyboard.press('Control+Equal');
  await expect.poll(async () => (await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').length, { timeout: 8_000 }).toBeGreaterThan(0);
  const ev = (await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').at(-1);
  console.log('[esplora] zoom:', JSON.stringify(ev));
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await scrivi(chat, 'cosa hai cambiato di recente?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ecco.' })).toBeVisible({ timeout: 15_000 });
  const visto = await app.evaluate(() => (globalThis.__visto || []).join('\n'));
  const righe = visto.split('\n').filter((l) => /zoom/.test(l));
  console.log('[esplora] righe zoom:', righe.join(' | ').slice(0, 800));
  expect(visto).toContain('zoom delle Preferenze');
  expect(visto).not.toMatch(/zoom di filo:|zoom di preferences/);
});
