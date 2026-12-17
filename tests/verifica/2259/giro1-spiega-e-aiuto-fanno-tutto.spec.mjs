// Verifica #2259 giro 1: coi passi dell'utente (tasto destro su un commento selezionato e freccetta della spiegazione,
// Alt+E vero, Alt+H vero) si apre la chat della home accanto alla pagina, e lì Filo apre l'articolo chiesto.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

const PAGINA = '<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Commenti</title></head>'
  + '<body style="margin:0;padding:40px;font:16px sans-serif">'
  + '<p id="commento" style="font-size:20px">Check out the newest METR published article about internal models.</p></body></html>';

// Un modello finto che risponde a tutto (anche alla spiegazione breve del menu): «aprimi» chiede NAVIGA, una volta.
async function modello(app, url) {
  await app.evaluate(async (_e, articolo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.EXPLAIN]: 'deepseek-flash', [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__v2259 = [];
    const risposta = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__v2259.push(JSON.parse(JSON.stringify(messages)));
      const ultima = messages[messages.length - 1] || {};
      const chiede = (m) => m.role === 'user' && /aprimi/i.test(JSON.stringify(m.content));
      let text = 'È un invito a leggere un articolo di METR sui modelli interni.';
      let toolCalls = [];
      if (ultima.role === 'tool') text = 'Fatto.';
      else if (chiede(ultima)) {
        text = '';
        toolCalls = [{ id: `n${globalThis.__v2259.length}`, name: 'NAVIGA', arguments: JSON.stringify({ url: articolo }) }];
      }
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls, reasoningDetails: [], finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
  }, url);
}

const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.length);
const aperta = (app) => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.chatAccanto.aperta);

async function chatAccanto(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((p) => p.url().includes('accanto=1')) || null;
    return !!page;
  }, { timeout: 15_000, message: 'la chat accanto alla pagina non si è aperta' }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible({ timeout: 8000 });
  return page;
}

// Un tasto con Alt dato dal main alla vista che ha la tastiera, come il sistema.
function altPiu(app, p, lettera) {
  return app.evaluate(async ({ BrowserWindow, webContents }, { u, k }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const manda = (ev) => (webContents.getFocusedWebContents() || wc).sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: k, modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: k, modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
  }, { u: p.url(), k: lettera });
}

async function apreLArticolo(app, chat, prima) {
  await chat.locator('#input').fill('aprimi l\'articolo');
  await chat.locator('#sendBtn').click();
  const bottone = chat.locator('.dash-bubble-filo .dash-action-btn-primary');
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  await aspettaConfermaPronta(chat);
  await clickConfirm(chat, 'ok', { timeout: 10_000 });
  await expect.poll(() => schede(app), { timeout: 15_000, message: 'l\'articolo non si è aperto' }).toBe(prima + 1);
}

test('tasto destro sul commento selezionato, freccetta della spiegazione: si apre la chat e lì Filo apre l\'articolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modello(app, testServer.html('<title>METR</title><h1>Articolo METR</h1>'));
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#commento').click({ clickCount: 3 });
  await page.locator('#commento').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu.locator('.sn-menu-inline-explain .sn-menu-inline-body')).toContainText('METR', { timeout: 30_000 });
  await menu.locator('.sn-menu-inline-arrow').click();

  const chat = await chatAccanto(app);
  await expect(chat.locator('.dash-bubble-user').first()).toContainText('Selezione da', { timeout: 10_000 });
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'articolo di METR' }).first()).toBeVisible({ timeout: 15_000 });
  await chat.screenshot({ path: 'tests/.shots/verifica-2259-dal-menu.png' }).catch(() => {});
  await apreLArticolo(app, chat, await schede(app));
});

test('Alt+E vero su una selezione apre la chat accanto con la spiegazione già partita', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modello(app, testServer.html('<title>METR</title><h1>Articolo METR</h1>'));
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#commento').click({ clickCount: 3 });
  await altPiu(app, page, 'E');
  const chat = await chatAccanto(app);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'articolo di METR' }).first()).toBeVisible({ timeout: 15_000 });
  expect(await aperta(app)).toBe(true);
});

test('Alt+H vero su un sito apre la chat accanto e anche da lì Filo apre una pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modello(app, testServer.html('<title>METR</title><h1>Articolo METR</h1>'));
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#commento').click();
  await altPiu(app, page, 'H');
  const chat = await chatAccanto(app);
  await apreLArticolo(app, chat, await schede(app));
});
