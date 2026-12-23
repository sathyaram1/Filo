// Il codice di Filo arriva nelle pagine in due tempi: un nucleo col documento, il resto dopo il primo disegno. Qui il
// resto si trattiene apposta, e quello che l'utente fa o il main manda intanto non deve andare perso.
// Regole: patterns/il-preload-delle-pagine-web-gira-in-sandbox.md.

import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const CANALE = 'filo:resto-del-preload';
const MODULO = fileURLToPath(new URL('../src/main/preloadPacchetto.js', import.meta.url));

// I pezzi del resto aspettano `lascia()`; `subito` conta chi li chiede fermando la pagina.
const trattieni = (app) => app.evaluate(({ ipcMain }, { canale, modulo }) => {
  const { pezziDelResto } = process.mainModule.require(modulo);
  const s = globalThis.__resto = { subito: [], aperto: null };
  const via = new Promise((r) => { s.aperto = r; });
  ipcMain.on(canale, (e) => { s.subito.push(e.senderFrame ? e.senderFrame.url : ''); });
  ipcMain.removeHandler(canale);
  ipcMain.handle(canale, async (_e, ingresso, quale) => {
    await via;
    const tutti = pezziDelResto(ingresso);
    return { quanti: tutti.length, pezzo: tutti[quale] };
  });
}, { canale: CANALE, modulo: MODULO });
const lascia = (app) => app.evaluate(() => globalThis.__resto.aperto());
const subito = (app, url) => app.evaluate((_e, u) => globalThis.__resto.subito.filter((x) => x === u).length, url);

const nelPreload = (app, url, code) => app.evaluate(({ webContents }, a) => webContents.getAllWebContents()
  .find((w) => w.getURL() === a.url).executeJavaScriptInIsolatedWorld(999, [{ code: a.code }]), { url, code });

test('un tasto destro dato prima che Filo sia arrivato apre il menu di Filo', async ({ app, openTab, testServer }) => {
  await trattieni(app);
  const page = await openTab(testServer.html('<p id="t">Testo da cliccare subito.</p>'));
  expect(await nelPreload(app, page.url(), 'typeof SN_MENU')).toBe('undefined');
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  expect(await subito(app, page.url())).toBe(1);
});

test('il rifiuto dei cookie parte senza aspettare il resto, e un modulo con la password non lo chiede da sé', async ({ app, openTab, testServer }) => {
  await trattieni(app);
  const page = await openTab(testServer.html('<form><input name="email"><input type="password" name="password" value="x"><input name="cvv"></form>'));
  await expect.poll(() => nelPreload(app, page.url(), 'typeof SN_COOKIES_CS')).toBe('object');
  // Il tempo dei controlli dell'avvio (avviso di sito pericoloso, campi delicati), a pagina caricata.
  await page.waitForLoadState('load');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1200)));
  expect(await subito(app, page.url()), 'ogni pagina con una password si fermerebbe ad aspettare tutto il codice').toBe(0);
});

test('un messaggio arrivato intanto si consegna una volta a chi ascolta dopo', async ({ app, openTab, testServer }) => {
  await trattieni(app);
  const page = await openTab(testServer.html('<p>Pagina</p>'));
  const url = page.url();
  await nelPreload(app, url, 'globalThis.__presto = 0; chrome.runtime.onMessage.addListener((m) => { if (m.type === "prova_presto") __presto += 1; }); 0');
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).send('filo:broadcast', { type: 'prova_presto' }), url);
  await expect.poll(() => nelPreload(app, url, '__presto')).toBe(1);
  await nelPreload(app, url, 'globalThis.__dopo = 0; chrome.runtime.onMessage.addListener((m) => { if (m.type === "prova_presto") __dopo += 1; }); 0');
  await lascia(app);
  await expect.poll(() => nelPreload(app, url, '__dopo')).toBe(1);
  expect(await nelPreload(app, url, '__presto')).toBe(1);
});

test('una pagina con un elemento chiamato come il posto dei pezzi non resta senza Filo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<a id="__filoResto">x</a><form name="__filoResto"></form><p id="t">Testo.</p>');
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
});

test('nessuna pagina di Filo si ferma a chiedere tutto il codice mentre si apre', async ({ app, openTab }) => {
  await trattieni(app);
  const pagine = ['filo://dashboard/', 'filo://options/options.html', 'filo://history/history.html', 'filo://downloads/downloads.html'];
  for (const url of pagine) {
    const page = await openTab(url);
    await page.waitForLoadState('load');
    await page.evaluate(() => new Promise((r) => setTimeout(r, 600)));
    expect(await subito(app, url), url).toBe(0);
  }
});

const daInviare = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return !!tm.tabs.find((t) => t.id === tm.activeId).formDirty;
});
// Senza, la pulizia delle schede chiuderebbe una pagina col testo dentro: nessun altro tasto lo dice più a Filo.
for (const [nome, editor] of [['una casella', '<textarea id="t"></textarea>'],
  ['un editor che incolla da sé', '<div id="t" contenteditable></div><script>t.addEventListener("paste", (e) => { e.preventDefault(); t.textContent = e.clipboardData.getData("text"); });</script>']]) {
  test(`il testo messo in ${nome} prima che Filo sia arrivato risulta da inviare`, async ({ app, openTab, testServer }) => {
    await trattieni(app);
    const page = await openTab(testServer.html(`<title>Modulo</title>${editor}`));
    await page.evaluate(() => document.getElementById('t').focus());
    expect(await nelPreload(app, page.url(), 'typeof SN_MENU')).toBe('undefined');
    await app.evaluate(({ BrowserWindow, clipboard }, incolla) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
      wc.focus();
      if (incolla) { clipboard.writeText('una lettera'); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] }); wc.paste(); return; }
      for (const keyCode of 'una lettera') for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode });
    }, nome !== 'una casella');
    await expect.poll(() => page.evaluate(() => { const t = document.getElementById('t'); return t.value || t.textContent; })).toBe('una lettera');
    await expect.poll(() => daInviare(app), { timeout: 5000 }).toBe(true);
  });
}
