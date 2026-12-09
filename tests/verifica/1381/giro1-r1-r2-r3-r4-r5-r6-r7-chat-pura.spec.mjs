// #1381 giro 1: le porte trovate dalla verifica sulla Chat pura. Modelli finti: ogni chiamata risponde
// «Risposta <n> di <modello>», con n che cresce; __cp_attesa trattiene le risposte finché la prova non le sblocca.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CHAT_PURA = 'filo://chatpura/chatpura.html';
const CATALOGO = [
  { id: 'qwen/qwen3-nuovo', name: 'Qwen3 Nuovo', created: 1_800_000_000, pricing: { prompt: '0.0000002', completion: '0.0000008' }, architecture: { output_modalities: ['text'] } },
  { id: 'openai/gpt-chiuso', name: 'GPT Chiuso', created: 1_790_000_000, pricing: { prompt: '0.000002', completion: '0.00001' }, architecture: { output_modalities: ['text'] } },
];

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
      globalThis.__cp_chiamate.push({ model: at.model, messages: JSON.parse(JSON.stringify(messages)) });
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
      // «personal» è la chiave del portafoglio: paga Filo, coi crediti.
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

test('r1 «Ferma» dal tasto destro sulla risposta di un modello ferma solo quel modello', async ({ app, openTab }) => {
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
  // L'altro modello finisce la sua risposta.
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await expect(celle.nth(0)).toContainText(`di ${reg.deepseek.model}`);
});

test('r2 «Rifai la risposta» non perde la risposta di prima', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const page = await apriPagina(openTab);
  await chiedi(page, 'Che cos\'è il tempo?');
  const cella = page.locator('.cp-risposta').first();
  await expect(cella).toContainText('Risposta 1 di', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText('Risposta 2 di', { timeout: 10_000 });
  // La risposta letta prima resta nella conversazione: da lì l'utente la ritrova.
  const conv = await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    return JSON.stringify(await S.leggi((await S.elenco())[0].id));
  });
  expect(conv).toContain('Risposta 1 di');
});

test('r3 coi crediti di Filo un modello fuori dalla politica, scritto per indirizzo, non si può scegliere', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app, { crediti: true });
  const page = await apriPagina(openTab);
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill('openai/gpt-chiuso');
  await expect(page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' })).toHaveCount(0);
  await expect(page.locator('#scelte')).toContainText(/\S/);
  await expect(page.locator('.cp-opzione', { hasText: 'gpt-chiuso' })).toHaveCount(0);
});

test('r4 una conversazione trascinata nel campo di un\'altra le porta il suo contenuto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const page = await apriPagina(openTab);
  await chiedi(page, 'Il mio colore è il verde');
  await expect(page.locator('.cp-risposta').first()).toContainText('Risposta 1 di', { timeout: 10_000 });
  await page.locator('#nuova').click();
  await expect(page.locator('.cp-turno')).toHaveCount(0);
  await page.locator('.cp-voce[data-id]').first().dragTo(page.locator('#domanda'));
  await expect(page.locator('#domanda')).not.toHaveValue('');
  await page.locator('#domanda').press('Enter');
  await expect(page.locator('.cp-risposta').first()).toContainText('Risposta 2 di', { timeout: 10_000 });
  // Il modello vede quello che c'era nella conversazione trascinata, risposta compresa.
  const ultima = (await chiamate(app)).at(-1);
  expect(JSON.stringify(ultima.messages)).toContain('Risposta 1 di');
});

test('r7 «Nuova conversazione» cliccata mentre la pagina rilegge la conversazione aperta resta sulla conversazione nuova', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const page = await apriPagina(openTab);
  await chiedi(page, 'Il mio colore è il verde');
  await expect(page.locator('.cp-risposta').first()).toContainText('Risposta 1 di', { timeout: 10_000 });
  // Una rilettura lenta (disco occupato, macchina carica), poi un cambio della conversazione aperta: arriva quando
  // l'utente è già passato alla conversazione nuova.
  await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    const leggi = S.leggi;
    S.leggi = async (id) => { await new Promise((r) => setTimeout(r, 1500)); return leggi(id); };
    await S.modifica((await S.elenco())[0].id, { op: 'rinomina', titolo: 'Colori' });
  });
  await page.waitForTimeout(400);
  await page.locator('#nuova').click();
  await expect(page.locator('.cp-turno')).toHaveCount(0);
  await page.waitForTimeout(2500);
  await expect(page.locator('.cp-turno')).toHaveCount(0);
  await chiedi(page, 'Qual è il mio colore?');
  await expect(page.locator('.cp-turno')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('.cp-voce[data-id]')).toHaveCount(2);
});

const popupAperti = (app) => app.windows().filter((w) => { try { return !w.isClosed() && w.url().startsWith('data:text/html'); } catch (_) { return false; } });

test('r5 la Chat pura sta nel menu App, con le altre app', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect.poll(() => popupAperti(app).length).toBe(0);
  await shell.evaluate(() => document.getElementById('nav-apps').click());
  await expect.poll(() => popupAperti(app).length, { message: 'il menu App non si è aperto' }).toBe(1);
  const popup = popupAperti(app)[0];
  await popup.waitForSelector('.item .lbl');
  const voci = await popup.locator('.item .lbl').allInnerTexts();
  expect(voci).toContain('Editor');
  expect(voci).toContain('Chat pura');
});

test('r6 il nome di ogni modello sta sopra la sua colonna di risposte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  const page = await apriPagina(openTab);
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await aggiungi(page, 'qwen3 nuovo', 'Qwen3 Nuovo');
  await chiedi(page, 'Tre punti di vista');
  await expect(page.locator('.cp-turno').last().locator('.cp-risposta').nth(2)).toContainText('Risposta', { timeout: 10_000 });
  const sx = (loc) => loc.evaluateAll((ns) => ns.map((n) => Math.round(n.getBoundingClientRect().left)));
  const testa = await sx(page.locator('.cp-modello'));
  const celle = await sx(page.locator('.cp-turno').last().locator('.cp-risposta'));
  expect(testa).toHaveLength(3);
  for (let i = 0; i < 3; i++) expect(Math.abs(testa[i] - celle[i]), `colonna ${i + 1}: ${testa[i]} contro ${celle[i]}`).toBeLessThanOrEqual(3);
});
