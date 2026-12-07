// #1804.1 giro 1 — r1: coi Modelli predefiniti accesi i ripieghi delle quattro funzioni dei Mazzi sono diversi, e la
// conferma non può dire quello della prima per tutte. r2: chi legge il modello di una funzione per cambiarlo riceve
// anche i modelli usabili e come proporli, anche se ha cercato col solo nome della funzione.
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

async function prepara(app, predefiniti) {
  await app.evaluate(async (_e, p) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: p, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, predefiniti);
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
const visto = (app) => app.evaluate(() => (globalThis.__visto || []).join('\n'));
async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

test('r1 coi Modelli predefiniti «deck builder: claude»: la conferma non dice il ripiego della prima funzione per tutte e quattro', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app, true);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: 'deck builder: claude' }) }] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await scrivi(chat, 'metti haiku sul deck builder');
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(chat);
  await chat.screenshot({ path: 'tests/.shots/v1804-1-conferma-predefiniti.png' });
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  // Quello che si salva: le etichette e il filtro ripiegano su gemma-lite, la chat e il parere su gemma.
  await expect.poll(async () => ((await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).modelliScelti || {})[A.DECKS_AUTOTAG], { timeout: 8_000 })
    .toBe('claude, gemma-lite');
  // La frase sui ripieghi della conferma vale per le quattro funzioni: se c'è, non può nominare solo gemma.
  const ripiego = (testo.match(/Se non risponde passa a[^.]*\./) || [''])[0];
  if (ripiego) expect(ripiego, `la conferma dice «${ripiego}» per tutte e quattro`).toMatch(/gemma-lite/);
});

test('r2 «metti qualcosa di più veloce sul correttore» letto col solo nome della funzione: arrivano i modelli usabili e come proporli', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app, false);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: 'correttore' }) }] },
    { text: 'Ecco.' },
  ]);
  await scrivi(chat, 'metti qualcosa di più veloce sul correttore');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ecco.' })).toBeVisible({ timeout: 20_000 });
  const tutto = await visto(app);
  // Il modello di adesso del correttore arriva: è la riga che si usa per cambiarlo.
  expect(tutto).toMatch(/modello che usa ogni funzione adesso/);
  // Per cambiarlo servono anche i modelli fra cui scegliere, e come proporli.
  expect(tutto, 'la riga del registro dei modelli non è arrivata').toMatch(/registro dei modelli \(soprannome → modello vero\)/);
  expect(tutto).toMatch(/Nella riga «registro dei modelli» qui sopra ci sono i modelli che si possono usare adesso/);
});
