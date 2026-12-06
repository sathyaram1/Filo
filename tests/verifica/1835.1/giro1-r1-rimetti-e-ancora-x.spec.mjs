// #1835.1 giro 1 — la × dopo «Rimetti», quando il riordino aveva messo la lezione in una riga sua e in una unita ad
// altro: la seconda × deve togliere anche la riga sua che «Rimetti» ha riportato.
import { test, expect } from '../../fixtures/electron.mjs';

const LEZIONE = 'L’utente è vegetariano.';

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
    globalThis.__chat = [];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) {
        if (/INTERAZIONE:\nUTENTE: [^\n]*vegetarian/i.test(joined)) return { ...base, text: 'LEZIONE: L’utente è vegetariano.' };
        if (/INTERAZIONE:\nUTENTE: [^\n]*alcol/i.test(joined)) return { ...base, text: 'LEZIONE: L’utente non beve alcol.' };
        return { ...base, text: 'NULLA DA IMPARARE' };
      }
      if (joined.includes('integrare le nuove lezioni')) return { ...base, text: globalThis.__riordino };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      globalThis.__chat.push(joined);
      return { ...base, text: `Ne terrò conto. (${globalThis.__chat.length})` };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());
const lezioni = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer());

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
}

async function dueLezioniRiordinate(app, page, openTab, riordino) {
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await expect(page.locator('.dash-imparato', { hasText: 'alcol' })).toContainText('Ho imparato', { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  const veg = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await app.evaluate((_e, r) => { globalThis.__riordino = r; }, riordino);
  const q = await openTab('filo://quaderno/quaderno.html');
  await q.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 20_000 }).toMatch(/vegetariano/);
  await q.close();
  await page.bringToFront();
  return veg;
}

test('r1 riga sua e riga unita: ×, «Rimetti», di nuovo ×, e la lezione non è più in memoria', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await dueLezioniRiordinate(app, page, openTab,
    'PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)');
  expect((await memoria(app)).PREFERENZE).toMatch(/vegetariano/);

  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  expect((await memoria(app)).PREFERENZE).not.toMatch(/vegetarian|carne/i);

  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);

  // Ripensamento: la × di nuovo. La riga dice che non la ricorda più, e il modello non la deve più leggere.
  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  const resta = `${(await memoria(app)).PREFERENZE}\n${(await lezioni(app)).map((l) => l.text).join('\n')}`;
  expect(resta).not.toMatch(/vegetarian/i);
});

test('esplorazione: riga unita, ×, chat riaperta, «Rimetti» la riporta', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await dueLezioniRiordinate(app, page, openTab, 'PREFERENZE:\nÈ vegetariano e non beve alcol (fonti: L1, L2)');
  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await page.screenshot({ path: 'tests/.shots/v1835-tolta.png' });

  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => (l.find((c) => c.messages.some((m) => (m.esiti || []).some((v) => v.type === 'LEZIONE_IMPARATA'))) || {}).id || ''));
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat)}`);
  const riaperta = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(riaperta).toContainText(`Non lo ricordo più: ${LEZIONE}`, { timeout: 15_000 });
  await riaperta.getByRole('button', { name: 'Rimetti' }).click();
  await expect(riaperta).toContainText(`Ho imparato: ${LEZIONE}`);
  expect((await lezioni(app)).map((l) => l.text)).toContain(LEZIONE);
  expect((await memoria(app)).PREFERENZE).toMatch(/alcol/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'tests/.shots/v1835-rimessa-scuro.png' });
});
