// Verifica #2832, giro 1: esplorazione. Dopo l'OK all'appunto con lezione, quanto dura la ripresa e cosa vede
// l'utente nel frattempo (blocchi del diario e loro fase), con un modello finto che risponde subito.
import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, CONFIRM_HOST, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('tempi della ripresa dopo l\'OK', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__t = [];
    let n = 0;
    const g = [
      { toolCalls: [
        { id: 'a1', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' },
        { id: 'a2', name: 'SALVA_LEZIONE', arguments: '{"testo":"L\'utente non beve caffè."}' },
      ] },
      { text: 'Segnato.' },
    ];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall }) => {
      globalThis.__t.push(Date.now());
      const giro = g[Math.min(n, g.length - 1)]; n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  });

  await page.evaluate(() => {
    window.__log = [];
    const t0 = Date.now();
    const snap = () => {
      const s = [...document.querySelectorAll('.dash-activity')].map((b) => `${b.dataset.phase}:${(b.querySelector('.dash-activity-label')?.textContent || '').slice(0, 50)}`).join(' | ');
      const send = document.querySelector('#sendBtn')?.hidden ? 'stop' : 'send';
      const last = window.__log[window.__log.length - 1];
      if (!last || last.s !== s || last.send !== send) window.__log.push({ ms: Date.now() - t0, s, send });
    };
    new MutationObserver(snap).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    snap();
  });

  await page.locator('#input').fill('ricordami di comprare il latte, e sappi che non bevo caffè');
  await page.locator('#sendBtn').click();
  const host = page.locator(CONFIRM_HOST);
  await expect(host).toBeVisible({ timeout: 10_000 });
  await scrollConfirmToEnd(page);
  const okAt = Date.now();
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Segnato.' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 30_000 });
  const fine = Date.now() - okAt;
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => window.__log);
  const chiamate = await app.evaluate(() => globalThis.__t);
  console.log('OK -> fine ripresa ms', fine, 'chiamate dopo OK ms', chiamate.map((t) => t - okAt));
  for (const r of log) console.log(r.ms, r.send, r.s);
  await page.screenshot({ path: 'tests/.shots/2832-dopo-ripresa.png' });
  await expect(page.locator('.dash-activity')).toHaveCount(1);
  await expect(page.locator('.dash-activity')).toHaveAttribute('data-phase', 'done');
  await expect(page.locator('.dash-activity-label')).toContainText('salvato un appunto');
});
