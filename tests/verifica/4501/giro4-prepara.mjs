// Chat, Aiuto e guardiano finti per le prove del giro 4. `verdetti`: il primo il cui `se` sta nell'azione decide.
import { expect } from '../../fixtures/electron.mjs';

export const usa = (id, name, arg) => ({ id, name, arguments: JSON.stringify(arg) });
export const guardate = (app) => app.evaluate(() => globalThis.__guardiano);
export const chatViste = (app) => app.evaluate(() => globalThis.__chat);

export async function prepara(app, { giri = [], aiuto = [], verdetti = [], ignota = 'tre' }) {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_HANDLE_FILO_CHAT)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, aiuto, verdetti, ignota }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__inviati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__inviati.push(p.text); return { id: 'finto' }; };
    globalThis.__guardiano = [];
    globalThis.__ignote = [];
    globalThis.__chat = [];
    let a = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      const ultimo = testoDi(messages[messages.length - 1]);
      if (sistema === globalThis.SN_GUARDIANO.ISTRUZIONI_IGNOTA) {
        globalThis.__ignote.push(ultimo);
        return { ...base, text: JSON.stringify({ costo: ignota, motivo: '' }) };
      }
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        globalThis.__guardiano.push(ultimo);
        const v = verdetti.find((x) => ultimo.slice(ultimo.indexOf('AZIONE DA GIUDICARE')).includes(x.se || '')) || { esito: 'passa' };
        if (v.ms) await new Promise((r) => setTimeout(r, v.ms));
        if (v.esito === 'muto') throw new Error('503');
        return { ...base, text: JSON.stringify({ esito: v.esito, motivo: v.motivo || '' }) };
      }
      if (messages.some((m) => testoDi(m).includes('# Protocollo di risposta'))) return { ...base, text: JSON.stringify(aiuto[a++] || {}) };
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(globalThis.__chat.length, giri.length - 1)];
      globalThis.__chat.push(messages.map(testoDi).join('\n'));
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) onToolCall?.({ id: c.id, name: c.name });
      if (giro.text) onDelta?.(giro.text);
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri, aiuto, verdetti, ignota });
}
