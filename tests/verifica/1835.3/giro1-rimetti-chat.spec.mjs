// Verifica #1835.3 giro 1: la lezione in due posti, toccata dal quaderno fra la × e il «Rimetti» della chat, in sequenze
// che le prove del lavoro non fanno (tutte e due cancellate, chat riaperta, rimessa e ritolta dal quaderno).
import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const LEZIONE = 'L’utente è vegetariano.';
const RIGHE_DUE_POSTI = 'PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)';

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
      if (joined.includes('integrare le nuove lezioni')) return { ...base, text: globalThis.__riordino || 'PREFERENZE:\nÈ vegetariano (fonti: L1)' };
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

const lezioni = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer());
const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());
const memoriaNelPrompt = (prompt) => [...String(prompt).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');
const rigaQ = (q, testo) => q.locator('.qd-riga').filter({ has: q.locator('.qd-testo', { hasText: new RegExp(`^${testo}$`) }) });
const LEZIONE_RE = LEZIONE.replace('.', '\\.');

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
}

async function tolta(app, page) {
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await expect(page.locator('.dash-imparato', { hasText: 'alcol' })).toContainText('Ho imparato', { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  const veg = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await app.evaluate((_e, r) => { globalThis.__riordino = r; }, RIGHE_DUE_POSTI);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 20_000 }).toMatch(/^È vegetariano$/m);
  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  expect(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.length))).toBe(2);
  return veg;
}

async function apriNascoste(openTab) {
  const q = await openTab(QUADERNO);
  await expect(q.locator('.qd-gruppo').first()).toBeVisible({ timeout: 8_000 });
  await q.locator('.qd-nascoste').evaluateAll((ds) => { for (const d of ds) d.open = true; });
  return q;
}

async function cancellaPerSempre(q, testo) {
  const r = rigaQ(q, testo);
  await r.hover();
  await r.locator('.qd-tasto[title="Cancella per sempre"]').click();
  await clickConfirm(q, 'ok');
  await expect(r).toHaveCount(0, { timeout: 5_000 });
}

const vegetarianoInMemoria = async (app) => /vegetarian/i.test(`${(await memoria(app)).PREFERENZE || ''}\n${(await lezioni(app)).map((l) => l.text).join('\n')}`);

test('tutte e due le voci cancellate per sempre dal quaderno: «Rimetti» in chat non la promette e il modello non la vede', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await tolta(app, page);
  const q = await apriNascoste(openTab);
  await cancellaPerSempre(q, 'È vegetariano');
  await cancellaPerSempre(q, LEZIONE_RE);
  await page.bringToFront();
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg.getByRole('button', { name: 'Rimetti' })).toBeHidden();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(veg.getByRole('button', { name: 'Non ricordarlo' })).toBeHidden();
  expect(await vegetarianoInMemoria(app)).toBe(false);
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).not.toMatch(/vegetarian/i);
});

test('un posto cancellato per sempre, «Rimetti» in chat, chat riaperta: la riga resta «Ho imparato» con la sua ×', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await tolta(app, page);
  const q = await apriNascoste(openTab);
  await cancellaPerSempre(q, LEZIONE_RE);
  await page.bringToFront();
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  expect(await vegetarianoInMemoria(app)).toBe(true);

  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => (l.find((c) => c.messages.some((m) => (m.esiti || []).some((v) => v.type === 'LEZIONE_IMPARATA'))) || {}).id || ''));
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat)}`);
  const riaperta = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(riaperta).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await expect(riaperta.getByRole('button', { name: 'Non ricordarlo' })).toBeVisible();
  await riaperta.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(riaperta).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  expect(await vegetarianoInMemoria(app)).toBe(false);
});

test('rimessa dal quaderno e ritolta dal quaderno, poi «Rimetti» in chat: la riga dice quello che la memoria tiene', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await tolta(app, page);
  const q = await apriNascoste(openTab);
  const r = rigaQ(q, 'È vegetariano');
  await r.hover();
  await r.locator('.qd-tasto[title="Rimetti in memoria"]').click();
  const inPref = q.locator('.qd-gruppo', { hasText: 'Cosa preferisci' }).locator(rigaQ(q, 'È vegetariano'));
  await expect(inPref).toHaveCount(1, { timeout: 5_000 });
  await inPref.hover();
  await inPref.locator('.qd-tasto[title="Togli dalla memoria"]').click();
  await expect(inPref).toHaveCount(0, { timeout: 5_000 });
  await page.bringToFront();
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  await expect(veg.getByRole('button', { name: 'Non ricordarlo' })).toBeVisible();
  expect(await vegetarianoInMemoria(app)).toBe(true);
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).toMatch(/vegetarian/i);
  // La × della chat toglie quello che c'è; la voce tolta dal quaderno resta sua, fra le nascoste.
  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  expect(await vegetarianoInMemoria(app)).toBe(false);
});
