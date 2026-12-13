// #590.14, #2376 — Ctrl+Tab per uso recente, come Alt+Tab: un colpo porta alla scheda usata prima e il secondo torna,
// tenendo Ctrl si scorre l'elenco delle recenti (che compare solo così), Ctrl+PagSu/PagGiù seguono la barra, e nelle
// Preferenze si torna all'ordine della barra o si spegne. Vale dalla pagina, dalla fila delle schede, dalla barra
// laterale e da una pagina di Filo. Logica pura: tests/unit/schedeRecenti.test.mjs; tasti: src/shared/tasti.js.

import { writeFileSync, mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { barraPage, statoBarra, pannelloFermo, premi } from './helpers/barra.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return { ids: w._filoTabs.tabs.map((t) => t.id), attiva: w._filoTabs.activeId };
});
const attiva = async (app) => (await schede(app)).attiva;
const porta = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(id);
}, id);

// Gli eventi veri della tastiera, nella vista che ha il fuoco: la scheda davanti, la fila delle schede o la barra. Il
// rilascio di Ctrl va dove la tastiera è adesso, come farebbe il sistema: Filo, preso il Tab, la porta sulla fila delle
// schede, perché Chromium non fa vedere alla vista che ha preso un tasto il rilascio che segue.
function tasti(app, dove, eventi) {
  return app.evaluate(async ({ BrowserWindow, webContents }, { dove, eventi }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    const wc = dove === 'shell' ? w.webContents : dove === 'barra' ? w._filoTabs.barra.vista.webContents : t.view.webContents;
    for (const e of eventi) {
      const rilascio = e.type === 'keyUp' && e.keyCode === 'Control';
      const qui = rilascio ? (webContents.getFocusedWebContents() || w.webContents) : wc;
      qui.sendInputEvent(e);
      await new Promise((r) => setTimeout(r, 20));
    }
  }, { dove, eventi });
}
const CTRL = ['control'];
const ctrlGiu = { type: 'keyDown', keyCode: 'Control', modifiers: CTRL };
const ctrlSu = { type: 'keyUp', keyCode: 'Control', modifiers: [] };
const tab = (shift = false) => [
  { type: 'keyDown', keyCode: 'Tab', modifiers: shift ? ['control', 'shift'] : CTRL },
  { type: 'keyUp', keyCode: 'Tab', modifiers: shift ? ['control', 'shift'] : CTRL },
];
// Un colpo solo: Ctrl giù, Tab, Ctrl su.
const colpo = (app, dove = 'tab', shift = false) => tasti(app, dove, [ctrlGiu, ...tab(shift), ctrlSu]);

const URL_ELENCO = 'filo://shell/recenti.html';
const elenco = (app) => app.evaluate(async ({ BrowserWindow }, url) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL() === url);
  if (!w) return { visibile: false, righe: [] };
  const righe = await w.webContents.executeJavaScript(
    "[...document.querySelectorAll('#elenco .riga')].map((r) => ({ titolo: r.querySelector('.titolo').textContent, scelta: r.classList.contains('scelta') }))");
  return { visibile: w.isVisible(), righe };
}, URL_ELENCO);

// A, B, C aperte in fila; davanti per ultime A e poi C: l'ordine recente è C, A, B.
async function treSchede(app, openTab, testServer) {
  const pagine = {};
  for (const n of ['A', 'B', 'C']) pagine[n] = await openTab(testServer.html(`<!doctype html><title>${n}</title><h1>${n}</h1><input id="q">`));
  const { ids } = await schede(app);
  const [a, b, c] = ids.slice(-3);
  await porta(app, a);
  await porta(app, c);
  await expect.poll(() => attiva(app)).toBe(c);
  return { a, b, c, pagine };
}

const modoSalvato = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).ctrlTab?.modo);

test('un colpo di Ctrl+Tab porta alla scheda usata prima, il secondo torna; nessun elenco si apre', async ({ app, openTab, testServer }) => {
  const { a, c, pagine } = await treSchede(app, openTab, testServer);
  // Il Tab non arriva alla pagina, e chi scrive non perde il testo.
  await pagine.C.evaluate(() => {
    window.__tabVisti = 0;
    addEventListener('keydown', (e) => { if (e.key === 'Tab') window.__tabVisti++; }, true);
  });
  await pagine.C.locator('#q').click();
  await pagine.C.keyboard.type('ciao');
  const t0 = Date.now();
  await colpo(app);
  await expect.poll(() => attiva(app), { timeout: 5000 }).toBe(a);
  console.log(`[#2376] Ctrl+Tab: scheda davanti in ${Date.now() - t0} ms`);
  await new Promise((r) => setTimeout(r, 500));
  expect((await elenco(app)).visibile, 'un colpo solo non apre l\'elenco').toBe(false);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(c);
  expect(await pagine.C.evaluate(() => window.__tabVisti)).toBe(0);
  await expect(pagine.C.locator('#q')).toHaveValue('ciao');
});

test('tenendo Ctrl, due Tab portano a B e l\'elenco delle recenti è visibile; Ctrl+Maiusc+Tab scorre al contrario', async ({ app, openTab, testServer }) => {
  const { b, c } = await treSchede(app, openTab, testServer);
  const t0 = Date.now();
  await tasti(app, 'tab', [ctrlGiu, ...tab(), ...tab()]);
  await expect.poll(async () => (await elenco(app)).visibile, { timeout: 5000 }).toBe(true);
  console.log(`[#2376] elenco delle recenti in vista ${Date.now() - t0} ms dopo il primo Tab`);
  // Finché Ctrl è giù la scheda davanti non cambia: si sceglie nell'elenco, le schede di passaggio non si caricano.
  expect(await attiva(app)).toBe(c);
  await expect.poll(async () => (await elenco(app)).righe.slice(0, 3).map((r) => r.titolo)).toEqual(['C', 'A', 'B']);
  expect((await elenco(app)).righe.find((r) => r.scelta).titolo).toBe('B');
  await tasti(app, 'tab', tab(true));
  await expect.poll(async () => (await elenco(app)).righe.find((r) => r.scelta)?.titolo).toBe('A');
  await tasti(app, 'tab', tab());
  await expect.poll(async () => (await elenco(app)).righe.find((r) => r.scelta)?.titolo).toBe('B');

  await tasti(app, 'tab', [ctrlSu]);
  await expect.poll(() => attiva(app)).toBe(b);
  await expect.poll(async () => (await elenco(app)).visibile).toBe(false);

  // La foto dell'elenco, chiaro e scuro: il tema si prende alla comparsa (nei test la finestra è trasparente, si
  // cattura il suo contenuto). Esc chiude senza cambiare scheda.
  mkdirSync('tests/.shots', { recursive: true });
  for (const tema of ['light', 'dark']) {
    await app.evaluate(({ nativeTheme }, tema) => { nativeTheme.themeSource = tema; }, tema);
    await tasti(app, 'tab', [ctrlGiu, ...tab(), ...tab()]);
    await expect.poll(async () => (await elenco(app)).visibile, { timeout: 5000 }).toBe(true);
    const png = await app.evaluate(async ({ BrowserWindow }, url) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL() === url);
      return (await w.webContents.capturePage()).toPNG().toString('base64');
    }, URL_ELENCO);
    writeFileSync(`tests/.shots/ctrl-tab-elenco-${tema}.png`, Buffer.from(png, 'base64'));
    await tasti(app, 'shell', [{ type: 'keyDown', keyCode: 'Escape', modifiers: CTRL }, ctrlSu]);
    await expect.poll(async () => (await elenco(app)).visibile).toBe(false);
  }
  expect(await attiva(app)).toBe(b);
});

test('Esc con Ctrl giù chiude l\'elenco e resta sulla scheda di partenza; un clic su una riga porta lì', async ({ app, openTab, testServer }) => {
  const { a, c } = await treSchede(app, openTab, testServer);
  await tasti(app, 'tab', [ctrlGiu, ...tab(), ...tab()]);
  await expect.poll(async () => (await elenco(app)).visibile, { timeout: 5000 }).toBe(true);
  await tasti(app, 'tab', [{ type: 'keyDown', keyCode: 'Escape', modifiers: CTRL }, ctrlSu]);
  await expect.poll(async () => (await elenco(app)).visibile).toBe(false);
  await new Promise((r) => setTimeout(r, 300));
  expect(await attiva(app)).toBe(c);

  await tasti(app, 'tab', [ctrlGiu, ...tab(), ...tab()]);
  await expect.poll(async () => (await elenco(app)).visibile, { timeout: 5000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, url) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL() === url);
    return w.webContents.executeJavaScript("document.querySelectorAll('#elenco .riga')[1].click()");
  }, URL_ELENCO);
  await expect.poll(() => attiva(app)).toBe(a);
  await expect.poll(async () => (await elenco(app)).visibile).toBe(false);
  await tasti(app, 'tab', [ctrlSu]);

  // Un clic nella fila delle schede a giro aperto è una scelta col puntatore: il giro si chiude senza cambiare scheda.
  await tasti(app, 'tab', [ctrlGiu, ...tab(), ...tab()]);
  await expect.poll(async () => (await elenco(app)).visibile, { timeout: 5000 }).toBe(true);
  await tasti(app, 'shell', [{ type: 'mouseDown', x: 2, y: 2, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: 2, y: 2, button: 'left', clickCount: 1 }]);
  await expect.poll(async () => (await elenco(app)).visibile).toBe(false);
  await tasti(app, 'tab', [ctrlSu]);
  await new Promise((r) => setTimeout(r, 300));
  expect(await attiva(app)).toBe(a);
});

test('Ctrl+W con Ctrl ancora giù dopo Ctrl+Tab chiude la scheda scelta, non quella di partenza', async ({ app, openTab, testServer }) => {
  const { a, c } = await treSchede(app, openTab, testServer);
  // Dalla pagina: il Tab la prende, la tastiera passa alla fila; lì arriva Ctrl+W, come dalla tastiera vera.
  await tasti(app, 'tab', [ctrlGiu, ...tab()]);
  await tasti(app, 'shell', [{ type: 'keyDown', keyCode: 'W', modifiers: CTRL }, { type: 'keyUp', keyCode: 'W', modifiers: CTRL }, ctrlSu]);
  await expect.poll(async () => (await schede(app)).ids.includes(a)).toBe(false);
  expect((await schede(app)).ids).toContain(c);
});

test('Ctrl+Tab col fuoco sulla fila delle schede va per uso recente, e Ctrl+PagGiù/PagSu seguono la barra', async ({ app, openTab, testServer }) => {
  const { a, c } = await treSchede(app, openTab, testServer);
  await colpo(app, 'shell');
  await expect.poll(() => attiva(app)).toBe(a);
  await colpo(app, 'shell');
  await expect.poll(() => attiva(app)).toBe(c);

  const { ids } = await schede(app);
  const vicina = (id, k) => ids[(ids.indexOf(id) + k + ids.length) % ids.length];
  // C è l'ultima della barra: Ctrl+PagGiù gira alla prima, Ctrl+PagSu torna, e un altro va a quella prima.
  const pag = (code) => [ctrlGiu, { type: 'keyDown', keyCode: code, modifiers: CTRL }, ctrlSu];
  await tasti(app, 'tab', pag('PageDown'));
  await expect.poll(() => attiva(app)).toBe(vicina(c, 1));
  await tasti(app, 'tab', pag('PageUp'));
  await expect.poll(() => attiva(app)).toBe(c);
  await tasti(app, 'tab', pag('PageUp'));
  await expect.poll(() => attiva(app)).toBe(vicina(c, -1));
});

test('barra laterale aperta da tastiera: Ctrl+Tab porta alla scheda usata prima e la barra si chiude', async ({ app, openTab, testServer }) => {
  const { a, pagine } = await treSchede(app, openTab, testServer);
  await pagine.C.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  const barra = await barraPage(app);
  await premi(app, 'tab', 'B', ['control', 'shift']);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  await colpo(app, 'barra');
  await expect.poll(() => attiva(app)).toBe(a);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(false);
});

test('nelle Preferenze «ordine della barra» Ctrl+Tab segue la barra; spento, il tasto resta alla pagina', async ({ app, openTab, testServer }) => {
  const { b, c, pagine } = await treSchede(app, openTab, testServer);
  const pref = await openTab('filo://preferences/preferences.html');
  const scelta = pref.locator('#ctrlTabModo');
  await expect(scelta).toHaveValue('recenti');
  await expect(pref.locator('#ctrlTabTitolo')).toHaveText('Ctrl+Tab');
  await expect(scelta.locator('option[value="barra"]')).toContainText('scheda dopo nella barra, come Ctrl+PagGiù');
  await pref.locator('#sec-ctrl-tab').screenshot({ path: 'tests/.shots/ctrl-tab-preferenze.png' });
  await scelta.selectOption('barra');
  await expect.poll(() => modoSalvato(app)).toBe('barra');

  // Da B la barra porta a C, non alla usata prima.
  await porta(app, c);
  await porta(app, b);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(c);
  expect((await elenco(app)).visibile).toBe(false);

  await scelta.selectOption('spento');
  await expect.poll(() => modoSalvato(app)).toBe('spento');
  await porta(app, c);
  await pagine.C.evaluate(() => {
    window.__tabVisti = 0;
    addEventListener('keydown', (e) => { if (e.key === 'Tab' && e.ctrlKey) window.__tabVisti++; }, true);
  });
  await colpo(app);
  await expect.poll(() => pagine.C.evaluate(() => window.__tabVisti)).toBe(1);
  expect(await attiva(app)).toBe(c);
});

test('Opzioni → Altro elenca Ctrl+Tab per uso recente e Ctrl+PagGiù/PagSu, e da una pagina di Filo il tasto funziona', async ({ app, openTab, testServer }) => {
  await openTab(testServer.html('<!doctype html><title>UNO</title><h1>1</h1>'));
  const { attiva: uno } = await schede(app);
  const altro = await openTab('filo://options/altro.html');
  const lista = altro.locator('#shortcutsList');
  await expect(lista).toContainText('Ctrl+Tab — Torna alla scheda usata prima');
  await expect(lista).toContainText('Ctrl+PagGiù — Vai alla scheda a destra nella barra');
  await expect(lista).toContainText('Ctrl+PagSu — Vai alla scheda a sinistra nella barra');
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(uno);
});

test('«torna alla scheda di prima» chiesto in chat porta alla usata subito prima, come un colpo di Ctrl+Tab', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const homeId = await attiva(app);
  await openTab(testServer.html('<title>Pagina A</title><h1>A</h1>'));
  await openTab(testServer.html('<title>Pagina B</title><h1>B</h1>'));
  const { ids } = await schede(app);
  const a = ids[ids.length - 2];
  await porta(app, a);
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), homeId);
  await expect.poll(() => attiva(app)).toBe(homeId);
  await modelloFinto(app, [{ toolCalls: [{ id: 'm1', name: 'MOSTRA_SCHEDA', arguments: JSON.stringify({ verso: 'recente' }) }] }, { text: 'Fatto.' }]);
  await chiedi(chat, 'torna alla scheda di prima');
  await expect.poll(() => attiva(app), { timeout: 10_000, message: 'la chat non è tornata alla scheda usata prima' }).toBe(a);
});
