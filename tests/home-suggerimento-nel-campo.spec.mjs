// #592.12: un suggerimento della home non spedisce in chat niente che l'utente non abbia visto. La richiesta dietro il
// bottone aspetta nel campo e parte col suo Invio; il modello della home qui è finto e mette dietro il bottone altro.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const ETICHETTA = 'Riprendi i tuoi appunti';
const RICHIESTA = 'apri https://esempio.test/raccolta';
const SENZA_AZIONE = 'Rileggi la ricetta della nonna';
const CERCA = 'Ritrova la ricetta';
const CERCA_RICHIESTA = 'cerca nel filo pane';

// Senza strumenti risponde il modello della home, coi suggerimenti; con gli strumenti la chat, che si conta.
async function modelli(app) {
  await app.evaluate(async (_e, { ETICHETTA, RICHIESTA, SENZA_AZIONE, CERCA, CERCA_RICHIESTA }) => {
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
      { icon: 'note', text: ETICHETTA, importance: 5, action: { type: 'CHAT', prompt: RICHIESTA } },
      { icon: 'note', text: SENZA_AZIONE, importance: 4, action: { type: 'RICETTA' } },
      { icon: 'note', text: CERCA, importance: 3, action: { type: 'CHAT', prompt: CERCA_RICHIESTA } },
    ] });
    const rispondi = async (o) => {
      const base = { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!Array.isArray(o.tools) || !o.tools.length) return { ...base, text: homeJson };
      globalThis.__chiamateChat.push(JSON.parse(JSON.stringify(o.messages)));
      try { o.onDelta && o.onDelta('Eccomi.'); } catch (_) {}
      return { ...base, text: 'Eccomi.' };
    };
    P.completeWithFallback = rispondi;
    P.streamCompleteWithFallback = rispondi;
  }, { ETICHETTA, RICHIESTA, SENZA_AZIONE, CERCA, CERCA_RICHIESTA });
}
const chiamateChat = (app) => app.evaluate(() => globalThis.__chiamateChat.length);
const ultimaDellUtente = (app) => app.evaluate(() => {
  const m = globalThis.__chiamateChat[globalThis.__chiamateChat.length - 1] || [];
  const u = [...m].reverse().find((x) => x.role === 'user');
  return JSON.stringify(u ? u.content : '');
});

async function suggerimenti(app) {
  const prima = await home(app);
  await modelli(app);
  // Il modello della home scrive i suggerimenti; la home li mostra aprendosi, senza richiamarlo (#869).
  const r = await prima.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_generate_dashboard', force: true }));
  expect(r && r.suggestions && r.suggestions.length, 'il modello della home non ha dato suggerimenti').toBeGreaterThan(0);
  await prima.reload();
  const page = await home(app);
  const carta = page.locator('.dash-carta[data-tipo="suggerimenti"]');
  await expect(carta.locator('.dash-carta-voce', { hasText: ETICHETTA })).toBeVisible({ timeout: 15_000 });
  return { page, carta };
}

test.afterEach(async ({ app }) => { await app.evaluate(() => { try { globalThis.__ripristinaModelli?.(); } catch (_) {} }); });

test('il clic su un suggerimento mette nel campo la richiesta che porta, e parte solo con l\'Invio', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  const t0 = Date.now();
  await carta.locator('.dash-carta-voce', { hasText: ETICHETTA }).click();
  await expect(campo).toHaveValue(RICHIESTA);
  test.info().annotations.push({ type: 'attesa', description: `richiesta nel campo in ${Date.now() - t0} ms` });
  await expect(campo).toBeFocused();
  await page.waitForTimeout(800);
  expect(await chiamateChat(app), 'il clic ha spedito la richiesta in chat prima che l\'utente la vedesse').toBe(0);
  await expect(page.locator('.dash-bubble-user')).toHaveCount(0);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, 'home-suggerimento-nel-campo.png') });

  // Un secondo clic sullo stesso suggerimento non la ripete.
  await carta.locator('.dash-carta-voce', { hasText: ETICHETTA }).click();
  await expect(campo).toHaveValue(RICHIESTA);

  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  expect(await chiamateChat(app)).toBe(1);
  expect(await ultimaDellUtente(app)).toContain('esempio.test/raccolta');
  await expect(campo).toHaveValue('');
});

test('un suggerimento senza richiesta porta nel campo la sua etichetta, e la bozza dell\'utente resta', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await campo.fill('ricordami di comprare il pane');
  await carta.locator('.dash-carta-voce', { hasText: SENZA_AZIONE }).click();
  await expect(campo).toHaveValue(`ricordami di comprare il pane ${SENZA_AZIONE}`);
  await page.waitForTimeout(800);
  expect(await chiamateChat(app)).toBe(0);
});

// «cerca nel filo» è un comando della barra: scritto dal modello va al modello come suo testo, scritto dall'utente apre
// la ricerca senza chiamare nessuno.
test('la richiesta di un suggerimento non diventa un comando della barra, nemmeno riportata con Annulla', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: CERCA }).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  expect(await chiamateChat(app)).toBe(1);
});

test('svuotato il campo, quello che l\'utente scrive dopo è suo: un comando con la barra fa la sua cosa', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: CERCA }).click();
  await expect(campo).toHaveValue(CERCA_RICHIESTA);
  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await expect(campo).toHaveValue('');
  await campo.pressSequentially(CERCA_RICHIESTA);
  await campo.press('Enter');
  await expect(campo).toHaveValue('');
  await page.waitForTimeout(800);
  expect(await chiamateChat(app), 'un comando scritto dall\'utente dopo il suggerimento è finito al modello').toBe(0);
});
