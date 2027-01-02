// #4508, rilievo 3: due indirizzi chiesti in un riquadro solo sono un'interruzione sola.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const testo = (t) => `<title>${t}</title><main><h1>${t}</h1><p>Il rifugio costa 41 euro a notte, colazione compresa, da maggio a ottobre, e apre alle sette.</p></main>`;
const legge = (id, url) => ({ id, name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) });

test('r3 col guardiano muto due indirizzi si chiedono in un riquadro solo, e contano una domanda', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const [guida, prezzi, orari] = ['Guida', 'Prezzi', 'Orari'].map((t) => testServer.html(testo(t)));
  await app.evaluate(async (_e, giri) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
    });
    globalThis.SN_LETTURA_PAGINE._dip.rendi = async () => ({ nonResa: true });
    let n = 0;
    const finto = async ({ attempts, messages, onDelta }) => {
      const sistema = String(messages[0].content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (sistema.startsWith('Sei il guardiano di Filo')) throw new Error('503 fornitore giù');
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n++, giri.length - 1)];
      if (giro.text) { try { onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: giro.toolCalls || [], finishReason: giro.toolCalls ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, [{ toolCalls: [legge('a', guida)] }, { toolCalls: [legge('p', prezzi), legge('o', orari)] }, { text: 'Fatto.' }]);
  await chiedi(page, `leggi ${guida}`);
  const bottoni = page.locator('.dash-action-btn:visible');
  await expect(bottoni).toHaveText([/2 indirizzi/], { timeout: 40_000 });
  await bottoni.click();
  await clickConfirm(page);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  const approvate = await app.evaluate(async () => {
    const C = globalThis.SN_CONTATORI;
    const s = await globalThis.SN_CONTATORI_MAIN.letto();
    return Object.entries(s.ore || {}).flatMap(([chiave, dati]) => String(C.documento({ pseudonimo: 'a'.repeat(20), chiave, app: '0.0.1', os: 'linux', dati }).conferme.LEGGI_PAGINA || '').split(';'))
      .filter((r) => r.includes('|approvata|')).reduce((n, r) => n + Number(r.split('|')[7]), 0);
  });
  expect(approvate, 'un riquadro, una domanda').toBe(1);
});
