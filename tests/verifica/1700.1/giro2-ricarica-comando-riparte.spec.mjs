// #1700.1, dopo il riallineamento: il comando partito subito che non chiude il turno (#3269) fa ripartire il lavoro, e la
// home ricaricata in mezzo riprende quel turno: un timer solo, una risposta sola, il seguito di nuovo nella casella.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const DOMANDA = 'metti un timer di 10 minuti, e come si chiama il mio gatto?';

// Conversazioni vecchie: senza, la ricerca dei ricordi non parte e il modello è chiamato prima che la corsia risponda.
async function semina(app) {
  await app.evaluate(async (_e, ora) => {
    const E = globalThis.SN_FILO_EVENTI;
    const T = E.TIPI;
    const ev = [];
    for (let i = 0; i < 12; i += 1) {
      const chat = `vecchia-${i}`;
      const di = (piu, autore) => ({ ts: new Date(ora - (6 + i) * 86400000 + piu).toISOString(), dispositivo: 'prova', autore });
      ev.push(E.crea(T.CHAT_APERTA, { chat }, di(0, 'utente')));
      ev.push(E.crea(T.MESSAGGIO, { chat, msg: { role: 'user', text: `parliamo di argomento ${i}` } }, di(1000, 'utente')));
      ev.push(E.crea(T.MESSAGGIO, { chat, msg: { role: 'filo', text: 'Certo.' } }, di(5000, 'filo')));
      ev.push(E.crea(T.CHAT_CHIUSA, { chat }, di(600000, 'utente')));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, Date.now());
}

// Corsia veloce che riconosce il timer, modello della chat fermo finché la prova non lo lascia andare.
async function prepara(app) {
  await app.evaluate(async (_e) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, autonomia: { livello: 'default' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    await process.mainModule.require(`${_e.app.getAppPath()}/src/main/services/pavimentoIsolato`).prepara();
    globalThis.__chat = [];
    globalThis.__aperto = new Promise((ok) => { globalThis.__lascia = ok; });
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    // Ricerca dei ricordi lenta: la corsia arriva prima che il modello sia chiamato, e la sua chiamata è una sola.
    O.embed = async ({ texts }) => {
      await new Promise((r) => setTimeout(r, 2500));
      return { vectors: texts.map(() => [1, 0.05]) };
    };
    O.decisions = async ({ model, questions }) => {
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        const p = nome === 'i_nessuna' ? 0.02 : (nome === 'i_timer' || nome === 'f_promemoria') ? 0.98 : 0.02;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta, signal }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      globalThis.__chat.push(messages.map(testoDi).join('\n'));
      await Promise.race([globalThis.__aperto, new Promise((_ok, ko) => {
        if (signal) signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; ko(e); }, { once: true });
      })]);
      const text = globalThis.__chat.length === 1 ? 'Il gatto è Briciola.' : 'Risposta al seguito.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
  });
}
const timer = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length);
const chiamate = (app) => app.evaluate(() => globalThis.__chat.length);
async function inMezzo(app) {
  const page = await home(app);
  await semina(app);
  await prepara(app);
  await chiedi(page, DOMANDA);
  await expect.poll(() => timer(app), { timeout: 15_000 }).toBe(1);
  await expect.poll(() => chiamate(app), { timeout: 15_000 }).toBe(1);
  return page;
}
async function ricarica(page) {
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dash-bubble-user', { hasText: 'timer di 10 minuti' })).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
}

test('comando partito subito, home ricaricata mentre il turno riparte: un timer, una risposta, il seguito in casella', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await inMezzo(app);
  await page.locator('#input').fill('e il cane?');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
  await ricarica(page);
  await expect(page.locator('#input')).toHaveValue('e il cane?', { timeout: 10_000 });
  await app.evaluate(() => globalThis.__lascia());
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il gatto è Briciola.' })).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#stopBtn')).toBeHidden();
  expect(await timer(app)).toBe(1);
  expect(await chiamate(app)).toBe(1);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.dash-bubble-user', { hasText: 'gatto?' })).toHaveCount(1);
  await expect(page.locator('.dash-bubble-user', { hasText: 'e il cane?' })).toHaveCount(1);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il gatto è Briciola.' })).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/giro2-comando-riparte.png' });
});

test('comando partito subito, home ricaricata e poi fermata: il quadrato ferma il turno ripartito', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await inMezzo(app);
  await ricarica(page);
  await page.waitForFunction(() => Date.now() - Number(document.getElementById('stopBtn').dataset.comparso || 0) >= 520);
  await page.locator('#stopBtn').click();
  await expect(page.locator('.dash-bubble-fermato')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 5_000 });
  expect(await timer(app)).toBe(1);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dash-bubble-user', { hasText: 'timer di 10 minuti' })).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#stopBtn')).toBeHidden();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Briciola' })).toHaveCount(0);
});
