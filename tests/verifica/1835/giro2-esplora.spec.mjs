// Verifica #1835, giro 2: la riga «Ho imparato» e la sua × in casi che i giri passati non hanno provato.
import { test, expect } from '../../fixtures/electron.mjs';

const LEZIONE = 'L’utente è vegetariano.';

async function newtabPage(app) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

// `lezione`: il testo che il creatore di lezioni restituisce; `riordino`: quello del compattatore; `ritardoLezione` e
// `ritardoChat` in ms.
async function configura(app, { lezione = `LEZIONE: ${LEZIONE}`, riordino = 'PREFERENZE:\nÈ vegetariano (fonti: L1)', ritardoLezione = 0, ritardoChat = 0 } = {}) {
  await app.evaluate(async (_e, o) => {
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
    globalThis.__o = o;
    globalThis.__chat = [];
    const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const x = globalThis.__o;
      if (joined.includes('analizzare l\'ultima interazione')) {
        if (x.ritardoLezione) await attendi(x.ritardoLezione);
        return { ...base, text: /INTERAZIONE:\nUTENTE: [^\n]*(vegetarian|alcol|nota)/i.test(joined) ? x.lezione : 'NULLA DA IMPARARE' };
      }
      if (joined.includes('integrare le nuove lezioni')) return { ...base, text: x.riordino };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      globalThis.__chat.push(joined);
      if (x.ritardoChat && globalThis.__chat.length > 1) await attendi(x.ritardoChat);
      return { ...base, text: `Risposta ${globalThis.__chat.length}.` };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, { lezione, riordino, ritardoLezione, ritardoChat });
}

const lezioni = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer());
const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());

async function apri(app, shell) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  return newtabPage(app);
}

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
}

test('esplora: riordino che unisce due lezioni in una riga, poi la ×', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const page = await apri(app, shell);
  await configura(app, { lezione: 'LEZIONE: L’utente non beve alcol.' });
  await scrivi(page, 'non bevo alcol');
  await expect(page.locator('.dash-imparato')).toHaveCount(1, { timeout: 15_000 });
  await app.evaluate(() => { globalThis.__o.lezione = 'LEZIONE: L’utente è vegetariano.'; globalThis.__o.riordino = 'PREFERENZE:\nÈ vegetariano e non beve alcol (fonti: L1, L2)'; });
  await scrivi(page, 'sono vegetariano');
  await expect(page.locator('.dash-imparato')).toHaveCount(2, { timeout: 15_000 });
  const q = await openTab('filo://quaderno/quaderno.html');
  await q.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 10_000 }).toContain('vegetariano');
  await q.close();
  await page.bringToFront();
  const riga = page.locator('.dash-imparato').last();
  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/1835-g2-unita.png' });
  console.log('[esplora] riga dopo ×:', await riga.innerText());
  console.log('[esplora] PREFERENZE dopo ×:', (await memoria(app)).PREFERENZE);
});

test('esplora: dopo la ×, la lezione si rimette senza andare nel quaderno', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await apri(app, shell);
  await configura(app);
  await scrivi(page, 'sono vegetariano');
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await riga.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(riga).toContainText('Non lo ricordo più');
  console.log('[esplora] bottoni nella riga dopo ×:', await riga.locator('button:visible').count(), await riga.innerHTML());
  await page.locator('body').click({ position: { x: 600, y: 300 } });
  await page.keyboard.press('Control+Z');
  await page.waitForTimeout(1000);
  console.log('[esplora] lezioni dopo Ctrl+Z:', JSON.stringify(await lezioni(app)));
});

test('esplora: lezione con markup resta testo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await apri(app, shell);
  await configura(app, { lezione: 'LEZIONE: <img src=x onerror="window.__xss=1"><b>grassetto</b> è vegetariano' });
  await scrivi(page, 'sono vegetariano');
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText('Ho imparato', { timeout: 15_000 });
  await page.waitForTimeout(500);
  console.log('[esplora] xss:', await page.evaluate(() => window.__xss), 'img:', await riga.locator('img').count(), 'testo:', await riga.innerText());
});

test('esplora: un secondo messaggio prima che la lezione arrivi', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await apri(app, shell);
  await configura(app, { ritardoLezione: 3000, ritardoChat: 6000 });
  await scrivi(page, 'sono vegetariano');
  await page.locator('#input').fill('e cosa mangio stasera?');
  await page.locator('#sendBtn').click();
  await page.waitForTimeout(4000);
  console.log('[esplora] righe durante il secondo turno:', await page.locator('.dash-imparato').count());
  await page.screenshot({ path: 'tests/.shots/1835-g2-corsa-durante.png' });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta 2.' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/.shots/1835-g2-corsa-dopo.png' });
  const dove = await page.locator('.dash-bubble-filo').evaluateAll((bs) => bs.map((b) => `${(b.querySelector('.dash-bubble-text, p') || b).innerText.slice(0, 30)} | righe=${b.querySelectorAll('.dash-imparato').length}`));
  console.log('[esplora] bolle dopo:', JSON.stringify(dove));
});

test('esplora: tema scuro e lezione lunga', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await apri(app, shell);
  const lunga = 'L’utente è vegetariano da quando aveva sedici anni, non mangia nemmeno pesce, preferisce ricette veloci da preparare la sera dopo il lavoro e vuole sempre sapere le calorie di ogni piatto che gli si propone, con le dosi per due persone.';
  await configura(app, { lezione: `LEZIONE: ${lunga}` });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { theme: 'dark' } }));
  await scrivi(page, 'sono vegetariano');
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText('Ho imparato', { timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/1835-g2-scuro-lunga.png' });
  await riga.getByRole('button', { name: 'Non ricordarlo' }).hover();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/1835-g2-scuro-hover.png' });
  console.log('[esplora] lezione salvata:', JSON.stringify((await lezioni(app)).map((l) => l.text)));
});
