// Verifica #1705 giro 1: i suggerimenti della home per le altre strade (tasto destro, tastiera, due suggerimenti,
// testi insoliti) non spediscono niente prima dell'Invio.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const A = 'Riprendi i tuoi appunti';
const A_RIC = 'apri https://esempio.test/raccolta';
const B = 'Leggi le notizie';
const B_RIC = 'riassumimi le notizie di oggi';
const LUNGA = 'Pianifica la settimana';
const LUNGA_RIC = `<b>ciao</b> 😀 ${'parola '.repeat(1500)}fine`;

async function modelli(app) {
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
      { icon: 'note', text: d.LUNGA, importance: 3, action: { type: 'CHAT', prompt: d.LUNGA_RIC } },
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
  }, { A, A_RIC, B, B_RIC, LUNGA, LUNGA_RIC });
}
const chiamateChat = (app) => app.evaluate(() => globalThis.__chiamateChat.length);

async function suggerimenti(app) {
  const prima = await home(app);
  await modelli(app);
  const r = await prima.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_generate_dashboard', force: true }));
  expect(r && r.suggestions && r.suggestions.length).toBeGreaterThan(0);
  await prima.reload();
  const page = await home(app);
  const carta = page.locator('.dash-carta[data-tipo="suggerimenti"]');
  await expect(carta.locator('.dash-carta-voce', { hasText: A })).toBeVisible({ timeout: 15_000 });
  return { page, carta };
}

test.afterEach(async ({ app }) => { await app.evaluate(() => { try { globalThis.__ripristinaModelli?.(); } catch (_) {} }); });

test('esplora: due suggerimenti di fila', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: A }).click();
  await expect(campo).toHaveValue(A_RIC);
  await carta.locator('.dash-carta-voce', { hasText: B }).click();
  await page.waitForTimeout(500);
  console.log('DUE:', JSON.stringify(await campo.inputValue()));
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, 'v1705-due.png') });
  expect(await chiamateChat(app)).toBe(0);
});

test('esplora: tasto destro, tastiera, testo lungo', async ({ app }) => {
  const { page, carta } = await suggerimenti(app);
  const campo = page.locator('#input');
  await carta.locator('.dash-carta-voce', { hasText: A }).click({ button: 'right' });
  await page.waitForTimeout(400);
  const voce = page.getByText(`Apri «${A}»`);
  console.log('MENU visibile:', await voce.isVisible().catch(() => false));
  await page.screenshot({ path: join(SHOTS, 'v1705-menu.png') });
  await voce.click();
  await expect(campo).toHaveValue(A_RIC);
  await page.waitForTimeout(500);
  expect(await chiamateChat(app)).toBe(0);
  await campo.fill('');
  await carta.locator('.dash-carta-voce', { hasText: B }).focus();
  await page.keyboard.press('Enter');
  await expect(campo).toHaveValue(B_RIC);
  await page.waitForTimeout(500);
  expect(await chiamateChat(app)).toBe(0);
  await campo.fill('');
  await carta.locator('.dash-carta-voce', { hasText: LUNGA }).click();
  await expect(campo).toHaveValue(LUNGA_RIC.trim());
  await page.screenshot({ path: join(SHOTS, 'v1705-lunga.png') });
  await page.waitForTimeout(500);
  expect(await chiamateChat(app)).toBe(0);
  await expect(page.locator('.dash-bubble-user')).toHaveCount(0);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const ultimo = await app.evaluate(() => JSON.stringify(globalThis.__chiamateChat.at(-1).filter((m) => m.role === 'user').at(-1)));
  console.log('INVIATO contiene fine:', ultimo.includes('fine'), ultimo.length);
});
