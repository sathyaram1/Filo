// Aiuti delle prove della verifica #1878: modello finto che registra le chiamate della chat, invio di un messaggio, e il
// controllo «la richiesta di prima sta intera in testa a quella dopo».
import { expect } from '@playwright/test';

// Copione: `text`, `toolCalls`, `scorre` (scrive piano finché lo si ferma).
export async function modello(app, copione) {
  await app.evaluate(async (_e, copione) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      theme: 'light',
      terminal: { enabled: false },
    });
    globalThis.__chiamate = [];
    const rispondi = async (o) => {
      const base = { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [] };
      const m0 = o.messages && o.messages[0];
      if (!(m0 && m0.role === 'system' && String(m0.content || '').startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic()))) {
        return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      }
      const n = globalThis.__chiamate.push(JSON.parse(JSON.stringify(o.messages))) - 1;
      const v = copione[n] || { text: `Risposta ${n}.` };
      if (v.scorre) {
        const text = v.scorre + ' e poi ancora, piano piano,'.repeat(300);
        for (let i = 0; i < text.length; i += 8) {
          if (o.signal && o.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
          try { o.onDelta && o.onDelta(text.slice(i, i + 8)); } catch (_) {}
          await new Promise((r) => setTimeout(r, 30));
        }
        return { ...base, text, toolCalls: [], finishReason: 'stop' };
      }
      const calls = v.toolCalls || [];
      for (const c of calls) { try { o.onToolCall && o.onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      try { if (v.text) o.onDelta && o.onDelta(v.text); } catch (_) {}
      return { ...base, text: v.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
  }, copione);
}

export const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);

export async function apriHome(openTab) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  return home;
}

export async function scrivi(app, home, testo) {
  const prima = (await chiamate(app)).length;
  await home.bringToFront();
  await home.locator('#input').fill(testo);
  await home.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
}

// Ogni richiesta che apre un turno dell'utente contiene intera, in testa, quella del turno prima.
export function sempreInCoda(lista) {
  for (let i = 1; i < lista.length; i++) {
    const [prima, dopo] = [lista[i - 1], lista[i]];
    const k = prima.findIndex((m, j) => JSON.stringify(m) !== JSON.stringify(dopo[j]));
    expect(k, `la richiesta ${i + 1} ha riscritto il messaggio ${k} della richiesta ${i}`).toBe(-1);
  }
}
