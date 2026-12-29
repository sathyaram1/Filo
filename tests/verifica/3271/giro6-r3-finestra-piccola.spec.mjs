// #3271 giro 6, r3 — con un modello dalla finestra piccola, uno scambio recente che la richiesta lascia fuori dev'essere
// preparato in sottofondo, o la ricerca per significato non lo trova.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { semina } from '../../helpers/filoSeminato.mjs';

test('r3 lo scambio che non sta nella finestra del modello ha il suo vettore dopo la risposta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const LUNGO = 'parola qualunque del riempitivo '.repeat(180);
  await semina(app, [
    { id: 'beppe', oreFa: 40, scambi: [['prenotiamo la trattoria di Beppe', 'Va bene, sabato alle otto.']] },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `pieno-${i}`, oreFa: 30 - i, scambi: [[`riempitivo ${i} ${LUNGO}`, LUNGO]] })),
  ]);
  await app.evaluate(async (e) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    process.mainModule.require(`${e.app.getAppPath()}/src/main/services/turnoFinestra`).finestreDeiModelli.set('deepseek-flash', 30_000);
    const P = globalThis.__r3 = { chat: [], vettori: [] };
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    O.embed = async ({ texts }) => { P.vettori.push(...texts); return { vectors: texts.map((t) => [t.length % 7, 1, 0.05]) }; };
    O.decisions = async ({ model, questions }) => ({
      answers: Object.fromEntries(Object.keys(questions || {}).map((n) => [n, { type: 'noul', noul: n === 'i_nessuna' ? 0.95 : 0.02 }])),
      model, servedBy: 'TypeSafe', usage: {},
    });
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      P.chat.push(messages.map(testoDi).join('\n'));
      try { onDelta && onDelta('Eccomi.'); } catch (_) {}
      return { ...base, text: 'Eccomi.' };
    };
  });
  await page.locator('#input').fill('raccontami dei draghi');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3_000);
  await app.evaluate(() => globalThis.SN_RICORDI_FILO.completa());
  const p = await app.evaluate(() => globalThis.__r3);
  expect(p.chat[0], 'la richiesta lascia fuori lo scambio').not.toContain('trattoria di Beppe');
  expect(p.vettori.some((t) => t.includes('trattoria di Beppe')), `vettori fatti: ${p.vettori.length}`).toBe(true);
});
