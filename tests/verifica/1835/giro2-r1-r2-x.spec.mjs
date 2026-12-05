// Verifica #1835, giro 2. r1: la × di «Ho imparato» non toglie la lezione quando il riordino l'ha unita a un'altra
// nella stessa riga. r2: tolta con la ×, la lezione non si rimette da lì (né dal bottone, né con Annulla).
import { test, expect } from '../../fixtures/electron.mjs';

const LEZIONE = 'L’utente è vegetariano.';

async function newtabPage(app) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

// Il riordino unisce le due lezioni in una riga, come fa un modello vero con due fatti vicini; se gli si dice che
// l'utente ne ha tolta una, la riscrive senza.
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
    globalThis.__chat = [];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) {
        if (/INTERAZIONE:\nUTENTE: [^\n]*vegetarian/i.test(joined)) return { ...base, text: `LEZIONE: ${'L’utente è vegetariano.'}` };
        if (/INTERAZIONE:\nUTENTE: [^\n]*alcol/i.test(joined)) return { ...base, text: 'LEZIONE: L’utente non beve alcol.' };
        return { ...base, text: 'NULLA DA IMPARARE' };
      }
      if (joined.includes('integrare le nuove lezioni')) {
        const tolte = (joined.split('RIGHE CHE L\'UTENTE HA TOLTO')[1] || '');
        return { ...base, text: /vegetarian/i.test(tolte) ? 'PREFERENZE:\nNon beve alcol (fonti: R1)' : 'PREFERENZE:\nÈ vegetariano e non beve alcol (fonti: L1, L2)' };
      }
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      globalThis.__chat.push(joined);
      return { ...base, text: 'Ne terrò conto.' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

const memoriaNelPrompt = (prompt) => [...String(prompt).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
}

test('r1 la × toglie la lezione anche quando il riordino l’ha unita a un’altra nella stessa riga', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await expect(page.locator('.dash-imparato')).toHaveCount(1, { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  const riga = page.locator('.dash-imparato', { hasText: LEZIONE });
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  // Il riordino arriva prima della × (alla chiusura dell'intervista arriva sempre prima).
  const q = await openTab('filo://quaderno/quaderno.html');
  await q.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory().then((m) => m.PREFERENZE || '')), { timeout: 10_000 }).toContain('vegetariano');
  await q.close();
  await page.bringToFront();
  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(riga).toContainText(`Non lo ricordo più: ${LEZIONE}`, { timeout: 10_000 });
  // Il messaggio dopo non la porta più al modello, e l'altra cosa imparata resta.
  await scrivi(page, 'cosa mi consigli per cena?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).not.toContain('vegetarian');
  expect(memoriaNelPrompt(ultimo)).toContain('alcol');
});

test('r2 tolta con la ×, la lezione si rimette da dove la si è tolta', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'sono vegetariano');
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(riga).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await page.screenshot({ path: 'tests/.shots/1835-g2-dopo-x.png' });
  // Un clic sbagliato si disfa lì: col bottone che la riga offre, o con Annulla.
  const rimetti = riga.locator('button:visible');
  if (await rimetti.count()) await rimetti.first().click();
  else { await page.locator('#input').click(); await page.keyboard.press('Control+Z'); }
  await expect.poll(async () => {
    const [buf, mem] = await app.evaluate(() => Promise.all([globalThis.SN_FILO_MEMORY.getLessonsBuffer(), globalThis.SN_FILO_MEMORY.getMemory()]));
    return JSON.stringify(buf) + JSON.stringify(mem);
  }, { timeout: 10_000 }).toContain('vegetarian');
});
