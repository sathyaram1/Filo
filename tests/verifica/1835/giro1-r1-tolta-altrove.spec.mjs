// Verifica #1835, giro 1, rilievo 1 (seconda porta): la lezione tolta dal quaderno prima della × in chat. La riga non
// deve dire che la lezione è «nel tuo profilo»: non lo è più, e la × ha già il risultato voluto.
import { test, expect } from '../../fixtures/electron.mjs';

async function newtabPage(app) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
        [C.ACTIONS.FILO_LESSON]: 'deepseek-flash', [C.ACTIONS.FILO_COMPACT]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) return { ...base, text: 'LEZIONE: L’utente è vegetariano.' };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      return { ...base, text: 'Ne terrò conto.' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

test('r1 tolta dal quaderno, la × in chat non dice che la lezione è ancora nel profilo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await page.locator('#input').fill('sono vegetariano');
  await page.locator('#sendBtn').click();
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText('Ho imparato: L’utente è vegetariano.', { timeout: 20_000 });
  // Come la × del quaderno: la lezione esce dalla memoria e va fra le nascoste.
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    const [l] = await M.getLessonsBuffer();
    await M.hideLine({ lezione: { ts: l.ts, text: l.text } });
  });
  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await page.waitForTimeout(800);
  await expect(riga).not.toContainText('nel tuo profilo');
  await expect(riga).toContainText('Non lo ricordo più');
});
