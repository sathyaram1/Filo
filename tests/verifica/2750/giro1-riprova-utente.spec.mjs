// Verifica #2750, giro 1: «Riprova» con un errore di rete (non i crediti), e un Riprova che fallisce di nuovo e poi
// riesce, nell'Aiuto, nel riquadro e nella home dal tasto destro. La risposta arriva, la domanda resta una.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';

async function prepara(app) {
  await app.evaluate(async () => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [A.HELP]: 'deepseek-flash', [A.FILO_CHAT]: 'deepseek-flash', [A.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__guasti = 0;
    globalThis.__mie = 0;
    const risposta = (messages) => {
      const tutto = JSON.stringify(messages || []);
      const sistema = String(((messages || []).find((m) => m.role === 'system') || {}).content || '');
      if (tutto.includes('preparare la dashboard')) return '{"message":"","suggestions":[]}';
      const mia = !!globalThis.__bersaglio && tutto.includes(globalThis.__bersaglio);
      if (mia) globalThis.__mie += 1;
      if (mia && globalThis.__guasti > 0) {
        globalThis.__guasti -= 1;
        // Rete caduta: nessuno stato HTTP, il messaggio di Node.
        throw new TypeError('fetch failed');
      }
      if (sistema.includes('# Protocollo di risposta')) return JSON.stringify({ text: 'Eccola, finalmente.', status: 'done' });
      return 'Eccola, finalmente.';
    };
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...P,
      complete: async ({ messages }) => ({ text: risposta(messages), usage: {}, toolCalls: [], finishReason: 'stop' }),
      streamComplete: async ({ messages, onDelta }) => {
        const text = risposta(messages);
        try { onDelta && onDelta(text); } catch (_) {}
        return { text, usage: {}, toolCalls: [], finishReason: 'stop' };
      },
    };
  });
}
const guasti = (app, n, testo) => app.evaluate((_, [k, t]) => { globalThis.__guasti = k; globalThis.__bersaglio = t; globalThis.__mie = 0; }, [n, testo]);

test('Aiuto: rete caduta due volte, Riprova fallisce e il secondo Riprova risponde', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await guasti(app, 2, 'riassumi il documento');
  await chiediAllAiuto(editor, 'riassumi il documento');
  const errore = editor.locator('.sn-sidebar-msg-assistant.sn-sidebar-msg-error');
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  await expect(editor.locator('.sn-sidebar-riprova')).toBeVisible();
  await editor.locator('.sn-sidebar-riprova').click();
  // Fallisce di nuovo: un errore solo a schermo, col suo Riprova nuovo.
  await expect.poll(() => app.evaluate(() => globalThis.__guasti), { timeout: 30_000 }).toBe(0);
  for (const ms of [1000, 5000, 15000]) {
    await editor.waitForTimeout(ms);
    console.log('DEBUG', ms, await app.evaluate(() => globalThis.__mie), JSON.stringify(await editor.locator('.sn-sidebar').first().innerText().catch((e) => String(e))));
  }
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(1, { timeout: 30_000 });
  await errore.click({ button: 'right' });
  await menuDi(editor).voce('Riprova').first().click();
  await expect(editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Eccola, finalmente.' })).toBeVisible({ timeout: 30_000 });
  await expect(errore).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-msg-user')).toHaveCount(1);
});

test('riquadro: rete caduta due volte, il Riprova sotto il secondo errore risponde', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming, null, { timeout: 8000 });
  await guasti(app, 2, 'gatto nero');
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: 'gatto', sentence: 'il gatto nero dorme' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const errore = page.locator('.sn-popup .sn-msg-assistant.sn-msg-error');
  await expect(errore).toHaveCount(1, { timeout: 20_000 });
  await errore.locator('.sn-msg-riprova').click();
  await expect.poll(() => app.evaluate(() => globalThis.__guasti), { timeout: 20_000 }).toBe(0);
  await expect(errore.locator('.sn-msg-riprova')).toHaveCount(1, { timeout: 20_000 });
  await errore.locator('.sn-msg-riprova').click();
  await expect(page.locator('.sn-popup .sn-msg-assistant')).toHaveCount(1);
  await expect(page.locator('.sn-popup .sn-msg-assistant')).toContainText('Eccola, finalmente.', { timeout: 20_000 });
  await expect(errore).toHaveCount(0);
});

test('home: rete caduta, Riprova dal tasto destro sulla bolla d’errore risponde', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await prepara(app);
  const page = await home(app);
  await guasti(app, 1, 'quanto dista la luna?');
  await page.locator('#input').fill('quanto dista la luna?');
  await page.locator('#sendBtn').click();
  const errore = page.locator('.dash-bubble-filo', { has: page.locator('.dash-bubble-actions') });
  await expect(errore).toBeVisible({ timeout: 20_000 });
  await errore.click({ button: 'right' });
  await menuDi(page).voce('Riprova').first().click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccola, finalmente.' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dash-bubble-user', { hasText: 'quanto dista la luna?' })).toHaveCount(1);
});
