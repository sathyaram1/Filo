// #2914 giro 1 — chiesto a Filo, una carta di sinistra va «per prima» e «per ultima» come va «all'inizio» e «alla fine».
import { test, expect } from '../../fixtures/electron.mjs';

async function home(app) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return x.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (w) {
      await w.waitForLoadState('domcontentloaded');
      await expect(w.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
      return w;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

async function modelloFinto(app, risposte) {
  await app.evaluate(async (_e, risp) => {
    const C = globalThis.SN_CONST;
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__giro = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const r = risp[Math.min(globalThis.__giro++, risp.length - 1)];
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (r.testo) { try { onDelta && onDelta(r.testo); } catch (_) {} }
      return { ...base, text: r.testo || '', toolCalls: r.strumenti || [], finishReason: r.strumenti ? 'tool_calls' : 'stop' };
    };
  }, risposte);
}

test('r1 «per prima» e «per ultima» spostano una carta di sinistra come «all\'inizio» e «alla fine»', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Pasta', seconds: 600 });
    await globalThis.SN_FILO_MEMORY.addTimer({ label: 'Forno', seconds: 900 });
  });
  const ordine = () => page.locator('#accade > .dash-carta[data-tipo="timer"]').evaluateAll((ns) => ns.map((n) => n.querySelector('.dash-carta-tit').textContent));
  await modelloFinto(app, [
    { strumenti: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"il timer del forno","verso":"per prima"}' }] },
    { testo: 'Fatto: forno per primo.' },
  ]);
  await page.reload();
  await home(app);
  await expect.poll(ordine).toEqual(['Pasta', 'Forno']);
  await page.locator('#input').fill('metti il forno per primo');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'forno per primo' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(ordine, { timeout: 10_000 }).toEqual(['Forno', 'Pasta']);

  await modelloFinto(app, [
    { strumenti: [{ id: 'c2', name: 'CARTA_HOME', arguments: '{"operazione":"sposta","carta":"il timer del forno","verso":"per ultima"}' }] },
    { testo: 'Fatto: forno per ultimo.' },
  ]);
  await page.locator('#input').fill('e adesso mettilo per ultimo');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'forno per ultimo' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(ordine, { timeout: 10_000 }).toEqual(['Pasta', 'Forno']);
});
