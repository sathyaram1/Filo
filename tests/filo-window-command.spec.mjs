// #419 — L'agente della home deve poter COMANDARE i controlli del browser Filo
// (schermo intero, riduci a icona, menu), non solo spiegare a parole dove
// cliccare. Il caso emblematico è "metti a schermo intero": la funzione esiste
// nel browser ma l'agente non aveva alcuna azione per attivarla.
//
// Verifica sul comportamento osservabile: l'azione COMANDO_FINESTRA con
// comando "fullscreen" porta DAVVERO la view attiva a coprire l'intera finestra
// (contenuto a tutto schermo, barra nascosta), e un secondo comando la
// ripristina. Senza il fix l'azione non è registrata → verrebbe rifiutata dal
// dispatch e lo schermo intero non si attiverebbe mai.

import { test, expect } from './fixtures/electron.mjs';
import { serverLento } from './helpers/serverLento.mjs';

// Esegue un'azione Filo nel main process, come farebbe la chat della home.
const execAction = (app, action) =>
  app.evaluate((_electron, { action }) =>
    globalThis.SN_EXECUTE_FILO_ACTION(action), { action });

function readActiveView(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tabs = win._filoTabs;
    const active = tabs.tabs.find((t) => t.id === tabs.activeId);
    const b = active.view.getBounds();
    const restingTop = tabs.chromeCompact ? tabs.tabRowHeight : tabs.shellHeight;
    return { y: b.y, contentFullscreen: tabs.contentFullscreen, restingTop };
  });
}

test('COMANDO_FINESTRA fullscreen mette e toglie lo schermo intero', async ({ app, openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForFunction(
    () => !!(window.chrome && chrome.runtime && chrome.runtime.sendMessage), null, { timeout: 8000 });

  // Stato iniziale: la view sta sotto la barra della shell.
  const before = await readActiveView(app);
  expect(before.contentFullscreen).toBe(false);
  expect(before.y).toBe(before.restingTop);
  expect(before.y).toBeGreaterThan(0);

  // L'agente comanda lo schermo intero: l'azione viene ESEGUITA (registrata,
  // livello 1) e il contenuto va davvero a tutto schermo.
  const r = await execAction(app, { type: 'COMANDO_FINESTRA', comando: 'fullscreen' });
  expect(r.executed).toBe(true);

  await expect.poll(async () => (await readActiveView(app)).contentFullscreen).toBe(true);
  const during = await readActiveView(app);
  expect(during.y).toBe(0); // la view copre la barra → barra nascosta

  // Un secondo comando toglie lo schermo intero (simmetria: se lo metti, lo togli).
  const r2 = await execAction(app, { type: 'COMANDO_FINESTRA', comando: 'fullscreen' });
  expect(r2.executed).toBe(true);
  await expect.poll(async () => (await readActiveView(app)).contentFullscreen).toBe(false);
  const after = await readActiveView(app);
  expect(after.y).toBe(after.restingTop);
});

test('COMANDO_FINESTRA con comando non ammesso non esegue nulla', async ({ app, openTab }) => {
  await openTab('filo://editor/editor.html');
  const r = await execAction(app, { type: 'COMANDO_FINESTRA', comando: 'distruggi' });
  expect(r.executed).toBe(false);
  const view = await readActiveView(app);
  expect(view.contentFullscreen).toBe(false);
});

// #2097 — le voci del tasto destro sui pulsanti della finestra, sull'incognito e sugli scaricamenti, dette a parole.
const comanda = (app, comando, { confirmed = false, incognito = false, ...altro } = {}) => app.evaluate(({ BrowserWindow }, { action, confirmed, incognito }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !!w._filoIncognito === incognito);
  return globalThis.SN_EXECUTE_FILO_ACTION(action, { confirmed, sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
}, { action: { type: 'COMANDO_FINESTRA', comando, ...altro }, confirmed, incognito });
const finestre = (app, incognito) => app.evaluate(({ BrowserWindow }, incognito) => BrowserWindow.getAllWindows()
  .filter((w) => !w.isDestroyed() && w._filoTabs && !!w._filoIncognito === incognito).length, incognito);

test('a parole: ingrandisci e rimpicciolisci la finestra', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  // Senza un gestore di finestre il contenitore non ingrandisce niente: si guarda cosa viene chiesto alla finestra.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__grande = false;
    w.isMaximized = () => globalThis.__grande;
    w.maximize = () => { globalThis.__grande = true; };
    w.unmaximize = () => { globalThis.__grande = false; };
  });
  const grande = () => app.evaluate(() => globalThis.__grande);
  expect((await comanda(app, 'maximize')).executed).toBe(true);
  expect(await grande()).toBe(true);
  expect((await comanda(app, 'maximize')).output).toMatchObject({ gia: true });
  expect((await comanda(app, 'restore')).executed).toBe(true);
  expect(await grande()).toBe(false);
});

test('a parole: chiudi la finestra ed esci da Filo chiedono prima un sì, e senza non succede niente', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(({ app: a }) => { globalThis.__uscite = 0; a.quit = () => { globalThis.__uscite += 1; }; });
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => finestre(app, true), { timeout: 10_000 }).toBe(1);

  for (const c of ['close', 'quit']) {
    const r = await comanda(app, c, { incognito: true });
    expect(r.executed, `«${c}» è partito senza un sì`).toBe(false);
  }
  await shell.waitForTimeout(500);
  expect(await finestre(app, true)).toBe(1);
  expect(await app.evaluate(() => globalThis.__uscite)).toBe(0);

  expect((await comanda(app, 'quit', { confirmed: true })).executed).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__uscite)).toBe(1);
  // Chiude la finestra da cui è stato chiesto, non un'altra.
  expect((await comanda(app, 'close', { confirmed: true, incognito: true })).executed).toBe(true);
  await expect.poll(() => finestre(app, true), { timeout: 10_000 }).toBe(0);
  expect(await finestre(app, false)).toBe(1);
});

test('a parole: dall\'incognito si torna a una finestra normale anche se era chiusa', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => finestre(app, true), { timeout: 10_000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).destroy());
  await expect.poll(() => finestre(app, false)).toBe(0);
  expect((await comanda(app, 'normal_window', { incognito: true })).executed).toBe(true);
  await expect.poll(() => finestre(app, false), { timeout: 15_000 }).toBe(1);
});

test('a parole: pausa, riprendi, copia il link e annulla uno scaricamento in corso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const niente = await comanda(app, 'download_pause');
  expect(niente.executed, 'senza scaricamenti non finge').toBe(false);
  const srv = await serverLento('parole-2097.pdf');
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/parole.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    const stato = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
      .find((r) => r.filename === 'parole-2097.pdf')?.state;
    await expect.poll(stato, { timeout: 15_000 }).toBe('progressing');
    expect((await comanda(app, 'download_pause', { cerca: 'un altro' })).executed).toBe(false);
    expect((await comanda(app, 'download_pause', { cerca: 'parole' })).executed).toBe(true);
    await expect.poll(stato).toBe('paused');
    expect((await comanda(app, 'download_resume')).executed).toBe(true);
    await expect.poll(stato).toBe('progressing');
    const link = await comanda(app, 'download_link');
    expect(link.executed).toBe(true);
    expect(JSON.stringify(link), 'il nome e l\'indirizzo, scelti dal sito, non tornano al modello').not.toMatch(/parole/);
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`${srv.base}/parole.pdf`);
    await app.evaluate(({ clipboard }) => {
      globalThis.__scriviVero = clipboard.writeText;
      clipboard.writeText = async () => { throw new Error('occupati'); };
    });
    const nonPreso = await comanda(app, 'download_link');
    await app.evaluate(({ clipboard }) => { clipboard.writeText = globalThis.__scriviVero; });
    expect(nonPreso.executed, 'gli appunti non l\'hanno preso: non finge').toBe(false);
    expect((await comanda(app, 'download_cancel')).executed).toBe(true);
    await expect.poll(stato).not.toBe('progressing');
  } finally {
    await srv.close();
  }
});
