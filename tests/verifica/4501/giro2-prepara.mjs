// Chat, Aiuto e guardiano finti per le prove del giro 2: il prompt del guardiano resta in `__guardiano`.
import { expect } from '../../fixtures/electron.mjs';

export const usa = (id, name, arg) => ({ id, name, arguments: JSON.stringify(arg) });
export const guardate = (app) => app.evaluate(() => globalThis.__guardiano);

export async function prepara(app, { giri = [], aiuto = [], esito = 'passa', motivo = '', ignota = 'due' }) {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_HANDLE_FILO_CHAT)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, aiuto, esito, motivo, ignota }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FEEDBACK.submit = async () => ({ id: 'finto' });
    globalThis.__guardiano = [];
    let n = 0;
    let a = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      if (sistema === globalThis.SN_GUARDIANO.ISTRUZIONI_IGNOTA) return { ...base, text: JSON.stringify({ costo: ignota, motivo: '' }) };
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        globalThis.__guardiano.push(testoDi(messages[messages.length - 1]));
        return { ...base, text: JSON.stringify({ esito, motivo }) };
      }
      if (messages.some((m) => testoDi(m).includes('# Protocollo di risposta'))) return { ...base, text: JSON.stringify(aiuto[a++] || {}) };
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n++, giri.length - 1)];
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) onToolCall?.({ id: c.id, name: c.name });
      if (giro.text) onDelta?.(giro.text);
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri, aiuto, esito, motivo, ignota });
}
