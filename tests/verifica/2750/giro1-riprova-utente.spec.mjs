// Verifica #2750, giro 1: «Riprova» con un errore di rete (non i crediti), e un Riprova che fallisce di nuovo e poi
// riesce, nell'Aiuto, nel riquadro e nella home dal tasto destro. La risposta arriva, la domanda resta una.
// La rete caduta si ritenta già da sola una volta: la prova la fa cadere finché non dice basta.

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
    globalThis.__rotta = false;
    globalThis.__mie = 0;
    const risposta = (messages) => {
      const tutto = JSON.stringify(messages || []);
      const sistema = String(((messages || []).find((m) => m.role === 'system') || {}).content || '');
      if (tutto.includes('preparare la dashboard')) return '{"message":"","suggestions":[]}';
      const mia = !!globalThis.__bersaglio && tutto.includes(globalThis.__bersaglio);
      if (mia) globalThis.__mie += 1;
      // Rete caduta: nessuno stato HTTP, il messaggio di Node.
      if (mia && globalThis.__rotta) throw new TypeError('fetch failed');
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
const rete = (app, rotta, testo) => app.evaluate((_, [r, t]) => { globalThis.__rotta = r; if (t) globalThis.__bersaglio = t; }, [rotta, testo]);
const mie = (app) => app.evaluate(() => globalThis.__mie);

test('Aiuto: rete caduta, il Riprova fallisce di nuovo, il secondo dal tasto destro risponde', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await rete(app, true, 'riassumi il documento');
  await chiediAllAiuto(editor, 'riassumi il documento');
  const errore = editor.locator('.sn-sidebar-msg-assistant.sn-sidebar-msg-error');
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  await expect(editor.locator('.sn-sidebar-riprova')).toBeVisible();
  const prima = await mie(app);
  await editor.locator('.sn-sidebar-riprova').click();
  // Rifatta e caduta di nuovo: un errore solo a schermo, col suo Riprova nuovo.
  await expect.poll(() => mie(app), { timeout: 30_000 }).toBeGreaterThan(prima);
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(1, { timeout: 30_000 });
  await rete(app, false);
  await errore.click({ button: 'right' });
  await menuDi(editor).voce('Riprova').first().click();
  await expect(editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Eccola, finalmente.' })).toBeVisible({ timeout: 30_000 });
  await expect(errore).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-msg-user')).toHaveCount(1);
});

test('riquadro: rete caduta, il Riprova fallisce di nuovo, il secondo risponde', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming, null, { timeout: 8000 });
  await rete(app, true, 'gatto nero');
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
  const prima = await mie(app);
  await errore.locator('.sn-msg-riprova').click();
  await expect.poll(() => mie(app), { timeout: 20_000 }).toBeGreaterThan(prima);
  await expect(errore.locator('.sn-msg-riprova')).toHaveCount(1, { timeout: 20_000 });
  await rete(app, false);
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
  await rete(app, true, 'quanto dista la luna?');
  await page.locator('#input').fill('quanto dista la luna?');
  await page.locator('#sendBtn').click();
  const errore = page.locator('.dash-bubble-filo', { has: page.locator('.dash-bubble-actions') });
  await expect(errore).toBeVisible({ timeout: 30_000 });
  await rete(app, false);
  await errore.click({ button: 'right' });
  await menuDi(page).voce('Riprova').first().click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccola, finalmente.' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dash-bubble-user', { hasText: 'quanto dista la luna?' })).toHaveCount(1);
});
