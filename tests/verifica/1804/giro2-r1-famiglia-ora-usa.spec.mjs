// Verifica di #1804, giro 2, rilievo 1: dopo il cambio di una famiglia («mazzi: di serie») le funzioni possono finire
// su catene diverse, e la risposta deve dire il modello vero di ognuna, non quello della prima per tutte.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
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

test('r1 «mazzi: di serie» coi modelli propri: la risposta e la riga dell\'attività dicono il modello vero di ogni funzione dei Mazzi', async ({ app, shell }) => {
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
  await modelloFinto(app, [
    { toolCalls: [{ id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: 'mazzi: di serie' }) }] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('rimetti i mazzi di serie');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => { const s = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).models; return mazzi.map((a) => s[a]); }, { timeout: 8_000 })
    .not.toEqual(mazzi.map(() => 'claude'));

  // Le catene messe davvero, e il modello vero in testa a ognuna.
  const { catene, veri } = await app.evaluate(async (_e, mz) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    const reg = s.modelRegistry || {};
    const C = globalThis.SN_CONST;
    const c = mz.map((a) => s.models[a]);
    return { catene: c, veri: [...new Set(c.map((x) => { const r = C.parseModelRefs(x)[0]; return (reg[r] && reg[r].model) || r; }))] };
  }, mazzi);
  expect(new Set(catene).size, 'i predefiniti dei Mazzi di questo ambiente hanno due catene diverse').toBeGreaterThan(1);

  // Al modello della chat: il modello di ogni funzione cambiata, non quello della prima ripetuto per tutte.
  await expect.poll(() => app.evaluate(() => (globalThis.__visto || []).join('\n')), { timeout: 10_000 }).toMatch(/Impostazione applicata: Modello per «Mazzi/);
  const visto = await app.evaluate(() => (globalThis.__visto || []).join('\n'));
  const esito = (visto.match(/[^\n]*Impostazione applicata: Modello per «Mazzi[^\n]*/) || [''])[0];
  for (const m of veri) expect(esito, `l'esito non nomina ${m}`).toContain(m);

  // All'utente: la riga dell'attività nella home dice lo stesso.
  const riga = chat.locator('.dash-activity-row', { hasText: 'Impostato' }).last();
  await expect(riga).toBeVisible({ timeout: 10_000 });
  for (const m of veri) await expect(riga).toContainText(m);
});
