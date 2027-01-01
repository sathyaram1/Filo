// La home coi suggerimenti scritti da un modello finto (`voci`: [{ text, action }]), e la chat che risponde «Eccomi.» e
// si conta. Una prova che vuole un turno lento mette sopra il suo copione (helpers/copione.mjs).
import { expect } from '../fixtures/electron.mjs';
import { home } from './chatFinta.mjs';

// Senza strumenti risponde il modello della home, coi suggerimenti; con gli strumenti la chat.
async function modelli(app, voci) {
  await app.evaluate(async (_e, voci) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    const orig = { c: P.completeWithFallback, s: P.streamCompleteWithFallback };
    globalThis.__ripristinaModelli = () => { P.completeWithFallback = orig.c; P.streamCompleteWithFallback = orig.s; };
    globalThis.__chiamateChat = [];
    const homeJson = JSON.stringify({ message: 'Bentornato.', suggestions: voci.map((v, i) => ({ icon: 'note', importance: 5 - i, ...v })) });
    const rispondi = async (o) => {
      const base = { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!Array.isArray(o.tools) || !o.tools.length) return { ...base, text: homeJson };
      globalThis.__chiamateChat.push(JSON.parse(JSON.stringify(o.messages)));
      try { o.onDelta && o.onDelta('Eccomi.'); } catch (_) {}
      return { ...base, text: 'Eccomi.' };
    };
    P.completeWithFallback = rispondi;
    P.streamCompleteWithFallback = rispondi;
  }, voci);
}
export const chiamateChat = (app) => app.evaluate(() => globalThis.__chiamateChat.length);
export const ultimaDellUtente = (app) => app.evaluate(() => {
  const m = globalThis.__chiamateChat[globalThis.__chiamateChat.length - 1] || [];
  const u = [...m].reverse().find((x) => x.role === 'user');
  return JSON.stringify(u ? u.content : '');
});
export const ripristinaModelli = (app) => app.evaluate(() => { try { globalThis.__ripristinaModelli?.(); } catch (_) {} });

/** La home con la carta dei suggerimenti a vista: { page, campo, suggerimento(etichetta) }. */
export async function homeConSuggerimenti(app, voci, { apri = null } = {}) {
  const prima = await home(app);
  await modelli(app, voci);
  // Il modello della home scrive i suggerimenti; la home li mostra aprendosi, senza richiamarlo (#869).
  const r = await prima.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_generate_dashboard', force: true }));
  expect(r && r.suggestions && r.suggestions.length, 'il modello della home non ha dato suggerimenti').toBeGreaterThan(0);
  if (!apri) await prima.reload();
  const page = apri ? await apri('filo://newtab/') : await home(app);
  const carta = page.locator('.dash-carta[data-tipo="suggerimenti"]');
  const suggerimento = (testo) => carta.locator('.dash-carta-voce', { hasText: testo });
  await expect(suggerimento(voci[0].text)).toBeVisible({ timeout: 15_000 });
  return { page, carta, campo: page.locator('#input'), suggerimento };
}

/** I messaggi della conversazione che contiene `testo`. `propria`: le parole dell'utente, quando non sono tutte sue. */
export const conversazioneCon = (app, testo) => app.evaluate(async (_e, t) => {
  for (const c of await globalThis.SN_FILO_CHATS.list()) {
    const chat = await globalThis.SN_FILO_CHATS.get(c.id);
    if (!chat || !chat.messages.some((m) => m.text === t)) continue;
    return {
      messaggi: chat.messages.map((m) => ({ role: m.role, text: m.text, daModello: !!m.daModello, ...(typeof m.propria === 'string' ? { propria: m.propria } : {}) })),
    };
  }
  return { messaggi: [] };
}, testo);
