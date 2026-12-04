// Verifica #1705 giro 1: chi clicca un suggerimento e poi ci ripensa e ne clicca un altro trova nel campo il secondo,
// non le due richieste incollate in una frase sola che partirebbe intera.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const A = 'Riprendi i tuoi appunti';
const A_RIC = 'apri https://esempio.test/raccolta';
const B = 'Leggi le notizie';
const B_RIC = 'riassumimi le notizie di oggi';

async function suggerimenti(app) {
  const prima = await home(app);
  await app.evaluate(async (_e, d) => {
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
    const homeJson = JSON.stringify({ message: 'Bentornato.', suggestions: [
      { icon: 'note', text: d.A, importance: 5, action: { type: 'CHAT', prompt: d.A_RIC } },
      { icon: 'note', text: d.B, importance: 4, action: { type: 'CHAT', prompt: d.B_RIC } },
    ] });
    const rispondi = async (o) => {
      const base = { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!Array.isArray(o.tools) || !o.tools.length) return { ...base, text: homeJson };
      globalThis.__chiamateChat.push(1);
      return { ...base, text: 'Eccomi.' };
    };
    P.completeWithFallback = rispondi;
    P.streamCompleteWithFallback = rispondi;
  }, { A, A_RIC, B, B_RIC });
  const r = await prima.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_generate_dashboard', force: true }));
  expect(r && r.suggestions && r.suggestions.length).toBeGreaterThan(0);
  await prima.reload();
  const page = await home(app);
  const carta = page.locator('.dash-carta[data-tipo="suggerimenti"]');
  await expect(carta.locator('.dash-carta-voce', { hasText: A })).toBeVisible({ timeout: 15_000 });
  return { page, carta };
}

test.afterEach(async ({ app }) => { await app.evaluate(() => { try { globalThis.__ripristinaModelli?.(); } catch (_) {} }); });

test('r1 il secondo suggerimento cliccato prende il posto del primo nel campo, la bozza dell\'utente resta', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: A }).click();
  await expect(campo).toHaveValue(A_RIC);
  await carta.locator('.dash-carta-voce', { hasText: B }).click();
  await expect(campo, 'le due richieste sono finite insieme nel campo').toHaveValue(B_RIC, { timeout: 3_000 });

  await campo.fill('ricordami il pane');
  await carta.locator('.dash-carta-voce', { hasText: A }).click();
  await carta.locator('.dash-carta-voce', { hasText: B }).click();
  await expect(campo).toHaveValue(`ricordami il pane ${B_RIC}`, { timeout: 3_000 });
  expect(await app.evaluate(() => globalThis.__chiamateChat.length)).toBe(0);
});
