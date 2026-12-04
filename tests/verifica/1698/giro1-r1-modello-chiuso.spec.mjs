// Verifica #1698 giro 1, rilievo 1: coi predefiniti e i crediti di Filo, «usa GPT per la chat» non deve dare l'OK a un
// modello che coi crediti non parte (la chat smetterebbe di rispondere).

import { test, expect } from '../../fixtures/electron.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

async function homeDi(app) {
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  const p = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await p.waitForLoadState('domcontentloaded');
  return p;
}

test('r1 coi crediti di Filo un modello chiuso per la chat è respinto o l’OK dice che non partirà', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
    globalThis.SN_WALLET_MAIN.keySource = async () => 'personal';
    globalThis.__esiti = [];
    let n = 0;
    const giri = [
      { toolCalls: [
        { id: 'c1', name: 'CAPACITA_DETTAGLIO', arguments: JSON.stringify({ ids: ['save-for-later'] }) },
        { id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: 'Home — chat con Filo: openai/gpt-4o' }) },
      ] },
      { text: 'Ti chiedo conferma.' },
      { text: 'Fatto.' },
    ];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      const ultimo = [...messages].reverse().find((m) => m.role === 'tool');
      if (ultimo) globalThis.__esiti.push(String(ultimo.content || ''));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  });
  await chat.bringToFront();
  await chat.locator('#input').fill('usa GPT-4o per la chat');
  await chat.locator('#sendBtn').click();
  await chat.waitForTimeout(6000);
  console.log('CONFERMA:', await confirmText(chat), '\nESITI:', await app.evaluate(() => globalThis.__esiti.join('\n').slice(-600)));
  // O la richiesta è respinta (esito dello strumento), o l'OK dice che coi crediti questo modello non parte.
  await expect.poll(async () => `${await confirmText(chat)}\n${await app.evaluate(() => globalThis.__esiti.join('\n'))}`, { timeout: 15_000 })
    .toMatch(/NON applicata|chiave|crediti di Filo|non parte/i);
  await chat.screenshot({ path: 'tests/.shots/verifica-1698-r1-gpt.png' });
});
