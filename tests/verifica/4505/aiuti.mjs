// Ciò che serve alle prove del giro 1 di #4505: la chat col guardiano finto e il giro della posta finto.
import { expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PREF = 'filo://preferences/preferences.html#aspettano';
export const righe = (p) => p.locator('#aspettano .sosp-riga');
export const usa = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
export const chiama = (name, args) => ({ name, arguments: JSON.stringify(args) });
export const risposta = (page, testo) => expect(page.locator('.dash-bubble-filo', { hasText: testo }).last()).toBeVisible({ timeout: 30_000 });
export function file(...nomi) {
  const dir = cartellaInCasa('filo-4505-');
  return nomi.map((n) => { const f = join(dir, n); writeFileSync(f, 'contenuto'); return f; });
}

// `giri`: cosa risponde la chat, in ordine. `blocca`: pezzi dell'azione che il guardiano ferma.
export async function prepara(app, giri, blocca) {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_HANDLE_FILO_CHAT)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, blocca }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
    });
    let n = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        const t = testoDi(messages[messages.length - 1]);
        const azione = t.slice(t.indexOf('AZIONE DA GIUDICARE'));
        const se = blocca.find((x) => azione.includes(x));
        return { ...base, text: JSON.stringify(se ? { esito: 'blocca', motivo: `${se} non me l'avevi chiesto.` } : { esito: 'passa', motivo: '' }) };
      }
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri, blocca });
}

// Una mail nuova di oggi, e cosa ne fa il giro della posta (`chiamate`).
export function mailDiOggi() {
  const g = new Date().toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return { id: 'n1', da: 'Studio Bianchi', indirizzo: 'studio@x.it', oggetto: 'Visita', nuovo: true, data: `${g}, 00:01`, breve: '00:01', testo: 'La visita è fissata.' };
}
export async function giro(app, chiamate) {
  await app.evaluate((_e, chiamate) => {
    const G = globalThis.SN_POSTA_GIRO_MAIN;
    G.imposta({ attendi: async () => {}, copia: { ...G._dip.copia, chiudi: () => {} },
      chiama: async ({ messages }) => ({ text: '', toolCalls: messages.some((m) => m.role === 'assistant') ? [] : chiamate }) });
  }, chiamate);
}
export const faiIlGiro = (app) => app.evaluate(async () => { await globalThis.SN_POSTA_GIRO_MAIN.controlla(); return globalThis.SN_POSTA_GIRO_MAIN.finito(); });
