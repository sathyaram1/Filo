// Verifica #1804 giro 1, rilievo 1: con «solo modelli a pesi aperti» acceso, un modello proprietario chiesto per una
// funzione si rifiuta prima dell'OK (su main da #1698). Il ramo, partito prima, chiede l'OK e salva un modello che non parte.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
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
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}

test('r1 solo pesi aperti: «Mazzi — ricerca carte in chat: claude» si rifiuta prima dell\'OK e non cambia niente', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: true, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' }, modelliScelti: {},
    });
  });
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const prima = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).models[A.DECKS_CHAT];
  await modelloFinto(app, [
    { toolCalls: [{ id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: 'Mazzi — ricerca carte in chat: claude' }) }] },
    { text: 'Risposta finta finita.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('metti haiku sulla ricerca carte dei mazzi');
  await chat.locator('#sendBtn').click();
  await expect(chat.getByText('Risposta finta finita.')).toBeVisible({ timeout: 20_000 });
  await expect(chat.locator(CONFIRM_HOST)).toHaveCount(0);
  expect((await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).models[A.DECKS_CHAT]).toBe(prima);
  const visto = await app.evaluate(() => (globalThis.__visto || []).join('\n'));
  expect(visto).toMatch(/pesi aperti/);
});
