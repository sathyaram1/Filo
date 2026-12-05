// Verifica #1835, giro 1, rilievo 1: alla chiusura dell'intervista la compattazione parte subito dopo la lezione, e la
// × di «Ho imparato» deve toglierla lo stesso, anche se il riordino l'ha riscritta con parole sue (come fa un modello vero).
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ accoglienzaFatta: false });

async function newtabPage(app) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_LESSON]: 'deepseek-flash',
        [C.ACTIONS.FILO_COMPACT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__chatReplies = [];
    const reply = (messages) => {
      const all = JSON.stringify(messages || []);
      // Il riordino cita la lezione da cui nasce la riga, ma la scrive con parole sue.
      if (all.includes('integrare le nuove lezioni')) return 'PROFILO:\nAnna, insegnante delle medie. (fonti: L1)';
      if (all.includes('analizzare l')) return 'LEZIONE: L\'utente si chiama Anna ed è un\'insegnante.';
      if (all.includes('preparare la dashboard')) return JSON.stringify({ message: 'Buongiorno Anna.', suggestions: [] });
      if (all.includes('Sei il controllo rapido degli errori')) return '';
      if (all.includes('proponi SUGGERIMENTI')) return '[][][][nessuno]';
      return globalThis.__chatReplies.shift() || JSON.stringify({ text: 'Dimmi pure.', actions: [] });
    };
    P.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const text = reply(messages);
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.completeWithFallback = async ({ attempts, messages }) => ({ text: reply(messages), model: attempts[0].model, provider: attempts[0].provider, usage: {} });
  });
}

async function chiudiIntervista(app, shell) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await prepara(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  await app.evaluate(() => { globalThis.__chatReplies.push(JSON.stringify({ text: 'Ci siamo capiti. Buon lavoro, Anna.', actions: [{ type: 'ONBOARDING', spunta: ['profilo'], fine: true }] })); });
  await page.locator('#input').fill('sono Anna, insegnante');
  await page.locator('#sendBtn').click();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'home', { timeout: 40_000 });
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText('Ho imparato: L\'utente si chiama Anna', { timeout: 15_000 });
  await expect(page.locator('.dash-bubble-filo[data-spontaneo="1"]')).toContainText('Buongiorno Anna', { timeout: 40_000 });
  return { page, riga };
}

test('r2 alla chiusura dell’intervista «Ho imparato» si vede nella home appena arrivata, senza scorrere', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const { page, riga } = await chiudiIntervista(app, shell);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/1835-chiusura-in-vista.png' });
  await expect(riga).toBeInViewport();
});

test('r1 alla chiusura dell’intervista la × di «Ho imparato» toglie la lezione dal profilo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const { page, riga } = await chiudiIntervista(app, shell);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO || '', { timeout: 15_000 }).toContain('insegnante');
  await page.screenshot({ path: 'tests/.shots/1835-chiusura-imparato.png' });

  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/1835-chiusura-dopo-x.png' });
  // Successo per l'utente: la riga dice che non lo ricorda più, e il profilo non lo porta più al modello.
  await expect(riga).toContainText('Non lo ricordo più');
  expect((await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO || '').not.toContain('insegnante');
});
