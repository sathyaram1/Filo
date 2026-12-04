// Verifica #1698 giro 1, rilievi 2 e 3: a parole la funzione cambiata tiene il ripiego come dalla pagina (r2), e la
// lettura dei modelli non porta righe col codice al posto del nome né un «quello predefinito» che contraddice la scelta (r3).

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const KIMI = { label: 'Kimi K2', provider: 'openrouter', model: 'moonshotai/kimi-k2', inputs: ['text'], outputs: ['text'] };

async function predefiniti(app) {
  await app.evaluate(async (_e, kimi) => {
    const T = globalThis.SN_TEST_MODELS;
    const vero = globalThis.__fetchVeroV || globalThis.fetch;
    globalThis.__fetchVeroV = vero;
    const fs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } };
      return { nullValue: null };
    };
    const doc = { models: T.models, modelRegistry: { ...T.registry, kimi } };
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (url.includes('firestore.googleapis.com') && url.includes('config/models')) {
        return new Response(JSON.stringify({ fields: { models: fs(doc.models), modelRegistry: fs(doc.modelRegistry) } }), { status: 200 });
      }
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) return new Response(JSON.stringify({ data: [] }), { status: 200 });
      return vero(input, init);
    };
    await globalThis.__filoDefaults.refresh();
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
    globalThis.SN_WALLET_MAIN.keySource = async () => 'own';
  }, KIMI);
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
const scelta = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).modelliScelti.filo_chat || '');

test('r2 «usa kimi per la chat» a parole tiene il ripiego del predefinito, come la riga della pagina', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await predefiniti(app);
  await modelloFinto(app, [
    { toolCalls: [strumento('c1', 'CAPACITA_DETTAGLIO', { ids: ['save-for-later'] }),
      strumento('m1', 'IMPOSTA_PREFERENZA', { chiave: 'modello_funzione', valore: 'Home — chat con Filo: kimi' })] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('usa kimi per la chat');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toMatch(/kimi/);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(() => scelta(app), { timeout: 8_000 }).not.toBe('');
  // Dalla pagina la stessa scelta salva «kimi, gemma»: il modello di riserva del predefinito resta dietro.
  expect(await scelta(app)).toBe('kimi, gemma');
});

test('r3 «che modello usi per la chat?»: nessuna riga col codice al posto del nome, nessun «quello predefinito» contro la scelta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await predefiniti(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ modelliScelti: { filo_chat: 'kimi' } }));
  await modelloFinto(app, [
    { toolCalls: [strumento('l1', 'LEGGI_IMPOSTAZIONI', { cerca: 'che modello usi per la chat' })] },
    { text: 'Uso kimi.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('che modello usi per la chat?');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => esiti(app), { timeout: 15_000 }).toMatch(/Home — chat con Filo: kimi/);
  const letto = await esiti(app);
  expect(letto).not.toMatch(/=>|\$\{/);
  expect(letto).not.toMatch(/modello scelto da te per[^\n]*: quello predefinito/);
});
