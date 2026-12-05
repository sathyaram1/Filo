import { test, expect } from '../../fixtures/electron.mjs';

test.use({ accoglienzaFatta: false });

test('debug basta così', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let page = null;
  await expect.poll(() => Boolean(page = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_LESSON]: 'deepseek-flash', [C.ACTIONS.FILO_COMPACT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__log = [];
    const reply = (messages) => {
      const all = JSON.stringify(messages || []);
      if (all.includes('integrare le nuove lezioni')) return 'PROFILO:\nAnna, insegnante.';
      if (all.includes('analizzare l')) { globalThis.__log.push('lesson'); return 'LEZIONE: L\'utente si chiama Anna ed è un\'insegnante.'; }
      if (all.includes('preparare la dashboard')) return JSON.stringify({ message: 'Buongiorno Anna.', suggestions: [] });
      if (all.includes('Sei il controllo rapido degli errori')) return '';
      if (all.includes('proponi SUGGERIMENTI')) return '[][][][nessuno]';
      return JSON.stringify({ text: 'Dimmi pure.', actions: [] });
    };
    P.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => { const text = reply(messages); try { onDelta && onDelta(text); } catch (_) {} return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} }; };
    P.completeWithFallback = async ({ attempts, messages }) => ({ text: reply(messages), model: attempts[0].model, provider: attempts[0].provider, usage: {} });
  });
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  await page.locator('#input').fill('sono Anna, insegno lettere alle medie');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Dimmi pure.' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  console.log('dopo turno 1', await page.locator('.dash-imparato').count(), JSON.stringify(await app.evaluate(() => globalThis.__log)));
  await page.locator('#input').fill('basta così');
  await page.locator('#sendBtn').click();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'home', { timeout: 40_000 });
  await page.waitForTimeout(3000);
  console.log('dopo chiusura', await page.locator('.dash-imparato').count(), JSON.stringify(await app.evaluate(() => globalThis.__log)));
  const chats = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.map((c) => ({ id: c.id, m: c.messages.map((m) => ({ r: m.role, t: String(m.text).slice(0, 25), ts: m.ts, s: m.spontaneo, e: (m.esiti || []).map((v) => v.type + ':' + (v.turno || '')) })) }))));
  console.log(JSON.stringify(chats, null, 1));
});
