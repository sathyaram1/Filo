// #1381 giro 1: sonde della verifica sulla Chat pura.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CHAT_PURA = 'filo://chatpura/chatpura.html';
const CATALOGO = [
  { id: 'qwen/qwen3-nuovo', name: 'Qwen3 Nuovo', created: 1_800_000_000, pricing: { prompt: '0.0000002', completion: '0.0000008' }, architecture: { output_modalities: ['text'] } },
  { id: 'openai/gpt-chiuso', name: 'GPT Chiuso', created: 1_790_000_000, pricing: { prompt: '0.000002', completion: '0.00001' }, architecture: { output_modalities: ['text'] } },
];

// Modelli finti: ogni chiamata risponde «Risposta <n> di <modello>», n che cresce; __cp_attesa trattiene le risposte.
async function configura(app, { crediti = false } = {}) {
  await app.evaluate(async (_e, a) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.CHAT_PURA]: '' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__cp_chiamate = [];
    globalThis.__cp_n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, signal }) => {
      const at = attempts[0];
      globalThis.__cp_chiamate.push({ model: at.model, attempts: attempts.map((x) => x.model), messages: JSON.parse(JSON.stringify(messages)) });
      const fermata = () => Object.assign(new Error('fermata'), { name: 'AbortError' });
      if (signal && signal.aborted) throw fermata();
      if (globalThis.__cp_attesa) {
        await Promise.race([globalThis.__cp_attesa, new Promise((_, no) => {
          if (signal) signal.addEventListener('abort', () => no(fermata()), { once: true });
        })]);
      }
      globalThis.__cp_n += 1;
      const text = `Risposta ${globalThis.__cp_n} di ${at.model}`;
      onDelta && onDelta(text);
      return { model: at.model, provider: at.provider, servedBy: 'HostFinto', usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    globalThis.SN_CHAT_PURA_SVC.leggiCatalogo = async () => a.catalogo;
    const K = globalThis.SN_WALLET_MAIN;
    if (K) {
      if (!globalThis.__cp_keySource) globalThis.__cp_keySource = K.keySourceOf;
      K.keySourceOf = async (k) => (a.crediti ? 'personal' : globalThis.__cp_keySource(k));
    }
  }, { catalogo: CATALOGO, crediti });
}
const chiamate = (app) => app.evaluate(() => globalThis.__cp_chiamate || []);
const registro = (app) => app.evaluate(() => globalThis.SN_TEST_MODELS.registry);

async function aggiungi(page, cerca, nome) {
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill(cerca);
  await page.locator('.cp-opzione', { hasText: nome }).first().click();
  await page.keyboard.press('Escape');
}
async function chiedi(page, testo) {
  await page.locator('#domanda').fill(testo);
  await page.locator('#domanda').press('Enter');
}
async function apriPagina(openTab) {
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  return page;
}

test('Ferma dal tasto destro su una risposta ferma solo quel modello', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  await app.evaluate(() => { globalThis.__cp_attesa = new Promise((r) => { globalThis.__cp_sblocca = r; }); });
  const page = await apriPagina(openTab);
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await chiedi(page, 'Una domanda lenta');
  const celle = page.locator('.cp-turno').last().locator('.cp-risposta');
  await expect(celle.locator('.cp-rotella')).toHaveCount(2);
  await celle.nth(1).click({ button: 'right' });
  await menuDi(page).voce('Ferma').click();
  await expect(celle.nth(1)).toHaveAttribute('data-stato', 'fermata', { timeout: 10_000 });
  await app.evaluate(() => { globalThis.__cp_attesa = null; globalThis.__cp_sblocca(); });
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
});

test('Rifai la risposta: la risposta di prima si ritrova', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const page = await apriPagina(openTab);
  await chiedi(page, 'Che cos\'è il tempo?');
  const cella = page.locator('.cp-risposta').first();
  await expect(cella).toContainText('Risposta 1 di', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText('Risposta 2 di', { timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/cp-g1-rifai.png' });
  // La prima risposta, quella che l'utente aveva letto, c'è ancora da qualche parte nella conversazione.
  const conv = await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    return JSON.stringify(await S.leggi((await S.elenco())[0].id));
  });
  expect(conv).toContain('Risposta 1 di');
});

test('coi crediti di Filo un modello escluso scritto per indirizzo non compare fra le scelte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app, { crediti: true });
  const page = await apriPagina(openTab);
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill('openai/gpt-chiuso');
  await expect(page.locator('#scelte')).not.toContainText('Indirizzo scritto', { timeout: 3000 }).catch(() => {});
  await page.screenshot({ path: 'tests/.shots/cp-g1-indirizzo.png' });
  const opzioni = await page.locator('.cp-opzione').allTextContents();
  test.info().annotations.push({ type: 'opzioni', description: JSON.stringify(opzioni) });
  if (opzioni.length) {
    await page.locator('.cp-opzione').first().click();
    await page.keyboard.press('Escape');
    await chiedi(page, 'Ciao');
    await page.waitForTimeout(4000);
    const testi = await page.locator('.cp-risposta').allTextContents();
    test.info().annotations.push({ type: 'celle', description: JSON.stringify(testi) });
    test.info().annotations.push({ type: 'chiamate', description: JSON.stringify((await chiamate(app)).map((c) => c.model)) });
    await page.screenshot({ path: 'tests/.shots/cp-g1-indirizzo-errore.png' });
  }
  expect(opzioni.filter((t) => t.includes('gpt-chiuso'))).toEqual([]);
});

test('sonda: aspetto, tema scuro, tre modelli, finestra stretta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await configura(app);
  const reg = await registro(app);
  const page = await apriPagina(openTab);
  await page.screenshot({ path: 'tests/.shots/cp-g1-vuota.png' });
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await aggiungi(page, 'qwen3 nuovo', 'Qwen3 Nuovo');
  await chiedi(page, '<b>grassetto?</b> 🌍 ' + 'parola '.repeat(60));
  await expect(page.locator('.cp-turno').last().locator('.cp-risposta').nth(2)).toContainText('Risposta', { timeout: 10_000 });
  await expect(page.locator('.cp-domanda b')).toHaveCount(0);
  await page.locator('.cp-risposta').nth(1).hover();
  await page.screenshot({ path: 'tests/.shots/cp-g1-tre-chiaro.png' });
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/cp-g1-tre-scuro.png' });
  await page.locator('#aggiungi').click();
  await page.screenshot({ path: 'tests/.shots/cp-g1-scelta-scuro.png' });
  await page.keyboard.press('Escape');
  // Allineamento: l'intestazione di ogni colonna sta sopra la sua colonna di risposte.
  const xTesta = await page.locator('.cp-modello').evaluateAll((ns) => ns.map((n) => Math.round(n.getBoundingClientRect().left)));
  const xCella = await page.locator('.cp-turno').last().locator('.cp-risposta').evaluateAll((ns) => ns.map((n) => Math.round(n.getBoundingClientRect().left)));
  test.info().annotations.push({ type: 'x', description: JSON.stringify({ xTesta, xCella }) });
  const win = await app.browserWindow(page).catch(() => null);
  test.info().annotations.push({ type: 'win', description: String(Boolean(win)) });
});

test('sonda: carta della home e menu App', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    await S.crea({ modelli: [{ ref: 'deepseek', nome: 'DeepSeek' }] });
  });
  const home = await openTab('filo://newtab/');
  const carta = home.locator('.dash-carta', { hasText: 'Chat pura' });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  await carta.scrollIntoViewIfNeeded();
  await home.screenshot({ path: 'tests/.shots/cp-g1-home.png' });
  const testo = await carta.innerText();
  test.info().annotations.push({ type: 'carta', description: testo });
});
