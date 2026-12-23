// #1908 giro 1, rilievo 11 — una riga di memoria cancellata per sempre col riquadro nuovo non torna al modello al
// messaggio dopo, né resta scritta nella chat accanto alla domanda già confermata.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, fillConfirmWords, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const RIGA = 'È vegetariano';

test('r11 la riga cancellata per sempre non resta nella domanda confermata e non torna al modello', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let page = null;
  await expect.poll(() => Boolean(page = app.windows().find((w) => w.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate(async (_e, riga) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: `Si chiama Marta\n${riga}`, PREFERENZE: 'Risposte brevi' });
    const giri = [{ toolCalls: [{ id: 'd1', name: 'DIMENTICA', arguments: JSON.stringify({ testo: 'vegetariano', per_sempre: true }) }] }, { text: 'Fatto.' }];
    let n = 0;
    globalThis.__visti = [];
    const rispondi = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const sys = (messages.find((m) => m.role === 'system') || {}).content || '';
      if (!String(sys).includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: 'Ok', toolCalls: [], finishReason: 'stop' };
      globalThis.__visti.push(JSON.stringify(messages));
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
  }, RIGA);
  await livelloAutonomia(app, 'conservativo');

  await page.locator('#input').fill('dimentica quella cosa sul cibo, per sempre');
  await page.locator('#sendBtn').click();
  await page.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmWords(page);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO, { timeout: 15_000 }).toBe('Si chiama Marta');

  await app.evaluate(() => { globalThis.__visti = []; });
  await page.locator('#input').fill('Che tempo fa domani?');
  await page.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__visti.join('\n')), { timeout: 30_000 }).toContain('Che tempo fa domani?');
  const dove = (testo) => [...testo.matchAll(new RegExp(RIGA, 'g'))].map((m) => testo.slice(Math.max(0, m.index - 260), m.index + 60));
  expect(dove(await app.evaluate(() => globalThis.__visti.join('\n'))), 'al modello').toEqual([]);
  expect(dove(await app.evaluate(async () => {
    const F = globalThis.SN_FILO_CHATS;
    return JSON.stringify(await Promise.all((await F.list()).map((c) => F.get(c.id))));
  })), 'nella chat salvata').toEqual([]);
});
