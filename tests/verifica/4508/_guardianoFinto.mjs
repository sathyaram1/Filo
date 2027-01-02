// Chat e guardiano finti per le prove del giro 2 di #4508: la chat segue i giri dati, il guardiano i verdetti dati.
// `volte`: per quante volte vale un verdetto; finite, l'azione passa.
import { expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

export const usa = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
export const fileVeri = (...nomi) => {
  const d = cartellaInCasa('filo-v4508-');
  return nomi.map((n) => { const f = join(d, `${Date.now()}-${n}`); writeFileSync(f, 'x'); return f; });
};

export async function prepara(app, giri, verdetti = []) {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_HANDLE_FILO_CHAT && globalThis.SN_EXECUTE_FILO_ACTION)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, verdetti }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      const ultimo = testoDi(messages[messages.length - 1]);
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        const azione = ultimo.slice(ultimo.indexOf('AZIONE DA GIUDICARE'));
        const v = verdetti.find((x) => x.volte !== 0 && azione.includes(x.se)) || { esito: 'passa' };
        if (v.volte) v.volte -= 1;
        return { ...base, text: JSON.stringify({ esito: v.esito, motivo: v.motivo || '' }) };
      }
      if (sistema.startsWith('Filo, un assistente, voleva tenere a mente')) {
        const v = verdetti.find((x) => x.buona && ultimo.includes(x.se));
        return { ...base, text: JSON.stringify({ testo: v ? v.buona : '' }) };
      }
      if (!giri.length || !sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    globalThis.__base = globalThis.__conti ? await globalThis.__conti() : {};
  }, { giri, verdetti });
}

// Ciò che i contatori manderebbero del guardiano da quando è partito `prepara`.
export const contiDelGuardiano = (app) => app.evaluate(async () => {
  globalThis.__conti = async () => {
    const G = globalThis.SN_CONTATORI_GUARDIANO;
    const s = await globalThis.SN_CONTATORI_MAIN.letto();
    const out = Object.fromEntries(G.MAPPE.map((c) => [c, {}]));
    for (const [chiave, dati] of Object.entries(s.ore || {})) {
      const doc = G.documento({ pseudonimo: 'a'.repeat(20), chiave, app: '0.0.1', os: 'linux', dati });
      for (const c of G.MAPPE) for (const [k, n] of Object.entries(doc[c])) out[c][k] = (out[c][k] || 0) + Number(n);
    }
    return out;
  };
  const ora = await globalThis.__conti();
  const base = globalThis.__base || {};
  for (const [c, m] of Object.entries(ora)) for (const k of Object.keys(m)) { m[k] -= ((base[c] || {})[k] || 0); if (!m[k]) delete m[k]; }
  return ora;
});
