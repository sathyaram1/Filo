// #3271 giro 1 — porte provate a mano: bozza scritta mentre Filo risponde, corsia muta, incolla dal menu, cambio all'ultimo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

async function prepara(app, { corsiaMs = 0, chatMs = 0, regole = [] } = {}) {
  await app.evaluate(async (_e, { corsiaMs, chatMs, regole }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = globalThis.__prova = { chat: [], corsia: [], corsiaMs, chatMs };
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    O.embed = async ({ texts }) => ({ vectors: texts.map(() => [1, 0, 0]) });
    O.decisions = async ({ model, questions, state }) => {
      const testo = String((state && state.messaggio) || '');
      const voce = { testo, alle: Date.now(), fatta: false };
      P.corsia.push(voce);
      const r = regole.find((x) => new RegExp(x.se, 'i').test(testo)) || {};
      if (P.corsiaMs) await attesa(P.corsiaMs);
      voce.fatta = true;
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        let p = 0.02;
        if (nome === 'i_nessuna') p = r.intenzione ? 0.02 : 0.95;
        else if (nome === `i_${r.intenzione}`) p = 0.98;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      P.chat.push({ alle: Date.now() });
      const text = `risposta ${P.chat.length}`;
      if (P.chatMs) await attesa(P.chatMs);
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
  }, { corsiaMs, chatMs, regole });
}
const prova = (app) => app.evaluate(() => globalThis.__prova);
const testi = async (app) => (await prova(app)).corsia.map((c) => c.testo);
const risposto = async (page, t) => {
  await expect(page.locator('.dash-bubble-filo', { hasText: t })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
};

test('r2 la bozza scritta mentre Filo risponde è pronta quando la risposta finisce', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { chatMs: 4_000, regole: [{ se: '^tema scuro$', intenzione: 'tema_scuro' }] });
  await page.locator('#input').fill('ciao');
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await prova(app)).chat.length).toBe(1);
  await page.locator('#input').fill('tema scuro');
  await risposto(page, 'risposta 1');
  await page.waitForTimeout(1_500);
  await expect(page.locator('#input')).toHaveValue('tema scuro');
  expect(await testi(app)).toContain('tema scuro');
});

test('corsia muta: quanto aspetta un messaggio qualunque', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app);
  await page.locator('#input').fill('ciao');
  await page.locator('#sendBtn').click();
  await risposto(page, 'risposta 1');
  await app.evaluate(() => { globalThis.__prova.corsiaMs = 5_000; });
  for (let i = 2; i < 5; i += 1) {
    await page.locator('#input').fill(`raccontami la storia numero ${i} di un elefante`);
    const t0 = await page.evaluate(() => { document.getElementById('sendBtn').click(); return Date.now(); });
    await expect.poll(async () => (await prova(app)).chat.length, { timeout: 15_000 }).toBe(i);
    console.log(`[corsia muta] ${(await prova(app)).chat[i - 1].alle - t0} ms`);
    await risposto(page, `risposta ${i}`);
  }
});

test('incolla vera e trascinamento: niente parte; cambio all\'ultimo istante: vale il testo mandato', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { regole: [{ se: '^tema scuro$', intenzione: 'tema_scuro' }] });
  await page.locator('#input').click();
  await app.evaluate(async ({ clipboard, webContents }) => {
    clipboard.writeText('frase copiata altrove');
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://newtab'));
    wc.focus();
    wc.paste();
  });
  await expect(page.locator('#input')).toHaveValue(/copiata altrove/);
  await page.waitForTimeout(1_200);
  await page.keyboard.type(' e qualcosa di mio');
  await page.waitForTimeout(1_200);
  expect(await testi(app)).toEqual([]);

  await page.locator('#input').fill('');
  await page.locator('#input').fill('tema scuro');
  await expect.poll(async () => (await testi(app)).includes('tema scuro')).toBe(true);
  await page.locator('#input').press('End');
  await page.keyboard.type(' no');
  await page.keyboard.press('Enter');
  await risposto(page, 'risposta 1');
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('light');
});

test('il computer non risponde mai: lo strumento dice sconosciuto, senza numeri inventati', async ({ app }) => {
  test.setTimeout(60_000);
  await home(app);
  const testo = await app.evaluate(async (e) => {
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    S.usaLettore(() => new Promise(() => {}));
    const L = process.mainModule.require(`${e.app.getAppPath()}/src/main/services/letturaComputer`);
    const t = Date.now();
    const o = await L.leggi({ cosa: 'batteria' });
    return { ms: Date.now() - t, t: L.perModello(o), o };
  });
  console.log(JSON.stringify(testo));
  expect(testo.t).not.toMatch(/\b0%/);
});
