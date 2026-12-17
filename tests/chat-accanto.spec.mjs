// #2259 — Spiegazione e Aiuto sono la chat della home accanto alla pagina: dalla spiegazione di una selezione si chiede a
// Filo di aprire una pagina e la apre, come nella home; il tasto dell'Aiuto apre la stessa chat e la richiude.
// Senza il lavoro il tasto della spiegazione apriva il riquadro sopra la selezione, che non sa aprire niente.

import { test, expect } from './fixtures/electron.mjs';
import { modelloFinto, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { clickConfirm, aspettaConfermaPronta } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA = '<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Commenti</title></head>'
  + '<body style="margin:0;padding:40px;font:16px sans-serif">'
  + '<p id="commento" style="font-size:20px">Check out the newest METR published article about internal models.</p></body></html>';

const comando = (app, nome) => app.evaluate(({ BrowserWindow }, c) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  globalThis.__filoShortcuts.dispatch(c, win);
}, nome);

// Lo stato della chat accanto e lo spazio che lascia alla pagina, letti dal main.
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const c = tm.chatAccanto;
  const attiva = tm.tabs.find((t) => t.id === tm.activeId);
  const vista = c.vista && !c.vista.webContents.isDestroyed() ? c.vista : null;
  return {
    aperta: c.aperta,
    schede: tm.tabs.length,
    pagina: attiva ? attiva.view.getBounds() : null,
    chat: vista ? vista.getBounds() : null,
    visibile: vista ? vista.getVisible() : false,
    larghezza: w.getContentSize()[0],
  };
});

async function chatAccanto(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((p) => p.url().includes('accanto=1')) || null;
    return !!page;
  }, { timeout: 10_000, message: 'la chat accanto non c\'è' }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible({ timeout: 8000 });
  return page;
}

async function preparaChat(app, giri) {
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }); });
  await modelloFinto(app, giri);
}

test('la spiegazione di una selezione è la chat della home accanto alla pagina, e lì Filo apre la pagina chiesta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const articolo = testServer.html('<title>METR</title><h1>Articolo METR</h1>');
  await preparaChat(app, [
    { text: 'È un invito a leggere un articolo di METR sui modelli interni.' },
    { text: '', toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: articolo }) }] },
    { text: 'Fatto.' },
  ]);
  const page = await testServer.openReady(openTab, PAGINA);
  const prima = await stato(app);
  // Tre clic veri: la selezione la fa l'utente, come col mouse.
  await page.locator('#commento').click({ clickCount: 3 });
  await comando(app, 'explain-selection');

  const chat = await chatAccanto(app);
  // La selezione entra come riferimento in grassetto e la spiegazione parte da sola, col modello della home.
  await expect(chat.locator('.dash-bubble-user')).toContainText('Spiegami questo testo', { timeout: 10_000 });
  await expect(chat.locator('.dash-bubble-user .dash-rif, .dash-bubble-user b', { hasText: 'Selezione da 127.0.0.1' }).first()).toBeVisible();
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'articolo di METR' })).toBeVisible({ timeout: 10_000 });
  const primaChiamata = JSON.stringify((await chiamateAlModello(app))[0]);
  expect(primaChiamata, 'il modello legge la selezione').toContain('newest METR published article');
  // Il riquadro sopra la selezione non nasce più: la spiegazione è la chat.
  const s = await stato(app);
  expect(s.aperta).toBe(true);
  expect(s.visibile).toBe(true);
  expect(s.pagina.width, 'la chat stringe la pagina, non la copre').toBeLessThan(prima.pagina.width);
  expect(s.chat.x).toBe(s.pagina.x + s.pagina.width);
  await chat.screenshot({ path: 'tests/.shots/chat-accanto-spiegazione.png' });

  // Quello che la vecchia spiegazione non sapeva fare: aprire l'articolo.
  await chat.locator('#input').fill('aprimi l\'articolo');
  await chat.locator('#sendBtn').click();
  // L'indirizzo l'ha scelto Filo dopo aver letto testo di altri: come nella home, chiede il sì prima di aprirlo.
  const bottone = chat.locator('.dash-bubble-filo .dash-action-btn-primary');
  await expect(bottone).toBeVisible({ timeout: 15_000 });
  await chat.screenshot({ path: 'tests/.shots/chat-accanto-conferma.png' });
  await bottone.click();
  await aspettaConfermaPronta(chat);
  await clickConfirm(chat, 'ok', { timeout: 10_000 });
  await expect.poll(async () => (await stato(app)).schede, { timeout: 15_000 }).toBe(prima.schede + 1);
  await ripristina(app);
});

test('il tasto dell\'Aiuto su un sito apre la stessa chat accanto alla pagina e la richiude; la X la chiude', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await preparaChat(app, [{ text: 'Ciao.' }]);
  await testServer.openReady(openTab, PAGINA);
  const prima = await stato(app);

  await comando(app, 'open-help-sidebar');
  const chat = await chatAccanto(app);
  await expect.poll(async () => (await stato(app)).aperta).toBe(true);
  // Aperta dall'Aiuto la chat non manda niente da sola: aspetta la domanda.
  await expect(chat.locator('.dash-bubble-user')).toHaveCount(0);
  await expect(chat.locator('.dash-accanto-chiudi')).toBeVisible();
  await chat.screenshot({ path: 'tests/.shots/chat-accanto-aiuto.png' });

  await comando(app, 'open-help-sidebar');
  await expect.poll(async () => (await stato(app)).aperta).toBe(false);
  await expect.poll(async () => (await stato(app)).pagina.width).toBe(prima.pagina.width);

  await comando(app, 'open-help-sidebar');
  await expect.poll(async () => (await stato(app)).visibile).toBe(true);
  await chat.locator('.dash-accanto-chiudi').click();
  await expect.poll(async () => (await stato(app)).aperta).toBe(false);
  expect((await stato(app)).visibile).toBe(false);
  await ripristina(app);
});

// La spiegazione breve del menu chiama il modello anche lei: qui ogni chiamata ha la stessa risposta.
async function modelloPerTutti(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.EXPLAIN]: 'deepseek-flash', [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamateAccanto = [];
    const risposta = async ({ attempts, messages, onDelta }) => {
      globalThis.__chiamateAccanto.push(JSON.stringify(messages));
      const text = 'È un invito a leggere un articolo di METR.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
  });
}

test('tasto destro su un commento selezionato, freccetta della spiegazione: la spiegazione parte nella chat accanto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloPerTutti(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#commento').click({ clickCount: 3 });
  await page.locator('#commento').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu.locator('.sn-menu-inline-explain .sn-menu-inline-body')).toContainText('METR', { timeout: 30_000 });
  await menu.locator('.sn-menu-inline-arrow').click();
  const chat = await chatAccanto(app);
  await expect(chat.locator('.dash-bubble-user').first()).toContainText('Spiegami questo testo', { timeout: 10_000 });
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'articolo di METR' }).first()).toBeVisible({ timeout: 15_000 });
  expect((await stato(app)).visibile).toBe(true);
});

test('Alt+E premuto davvero su una selezione apre la chat accanto con la spiegazione partita', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await modelloPerTutti(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#commento').click({ clickCount: 3 });
  await app.evaluate(({ BrowserWindow, webContents }, u) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const manda = (ev) => (webContents.getFocusedWebContents() || wc).sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'E', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'E', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
  }, page.url());
  const chat = await chatAccanto(app);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'articolo di METR' }).first()).toBeVisible({ timeout: 15_000 });
  expect(await app.evaluate(() => globalThis.__chiamateAccanto.some((c) => c.includes('newest METR published article')))).toBe(true);
});
