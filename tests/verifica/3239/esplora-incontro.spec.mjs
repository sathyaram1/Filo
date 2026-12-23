import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

// L'incontro di #3239 (settimana riletta a ogni turno) e #3269 (comando subito): lettura della settimana lenta.
async function prepara(app) {
  await app.evaluate(async (_e) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, autonomia: { livello: 'default' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    await process.mainModule.require(`${_e.app.getAppPath()}/src/main/services/pavimentoIsolato`).prepara();
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
    globalThis.__v = { chat: [], letture: 0 };
    const M = globalThis.SN_LIMITE_MAIN;
    M.leggi = async () => { globalThis.__v.letture += 1; await attesa(4000); };
    const stato = M.perLePagine();
    M.perLePagine = () => ({ ...stato, stato: 'ok', usato: 27, percentuale: 27, testoPercentuale: '27%', giorno: 'lunedì 28 dicembre' });
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    O.embed = async ({ texts }) => ({ vectors: texts.map(() => [1, 0]) });
    O.decisions = async ({ model, questions }) => {
      await attesa(200);
      const answers = {};
      for (const n of Object.keys(questions || {})) {
        const p = n === 'i_nessuna' ? 0.02 : n === 'i_timer' || n === 'f_promemoria' ? 0.98 : 0.02;
        answers[n] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testo(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      globalThis.__v.chat.push(messages.map(testo).join('\n'));
      await attesa(1500);
      try { onDelta && onDelta('ti resta molto'); } catch (_) {}
      return { ...base, text: 'ti resta molto' };
    };
  });
}
const timer = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length);

test('timer secco: non aspetta la lettura della settimana', async ({ app }) => {
  const page = await home(app);
  await prepara(app);
  const t0 = Date.now();
  await chiedi(page, 'timer 10 minuti');
  await expect.poll(() => timer(app), { timeout: 10_000, intervals: [25] }).toBe(1);
  const ms = Date.now() - t0;
  console.log(`timer in ${ms} ms`);
  expect(ms).toBeLessThan(1000);
});

test('timer più domanda: il turno ripartito ha la settimana davanti', async ({ app }) => {
  const page = await home(app);
  await prepara(app);
  await chiedi(page, 'metti un timer di 10 minuti, e quanto mi resta questa settimana?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'ti resta molto' })).toBeVisible({ timeout: 20_000 });
  expect(await timer(app)).toBe(1);
  const v = await app.evaluate(() => globalThis.__v);
  const ultima = v.chat[v.chat.length - 1];
  console.log(`letture ${v.letture}, chat ${v.chat.length}\n${(ultima.match(/USO DELLA SETTIMANA\n[\s\S]{0,400}/) || ['MANCA'])[0]}`);
  expect(ultima).toMatch(/USO DELLA SETTIMANA\n/);
  expect(ultima).not.toMatch(/\bcrediti\b/i);
});
