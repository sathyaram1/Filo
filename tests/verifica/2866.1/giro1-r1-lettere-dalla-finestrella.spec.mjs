import { test, expect } from '../../fixtures/electron.mjs';

// Verifica #2866.1 giro 1: le lettere del doppio Ctrl da una vista di Filo nella finestrella di accesso in incognito.
test.use({ stratoDelMenu: true });

function sitoConAccesso(testServer, marca) {
  const login = `${testServer.html('<h1>accedi</h1>')}?client_id=${marca}&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  return testServer.html(`<!doctype html><title>Sito ${marca}</title>
    <button id="accedi" onclick='window.open(${JSON.stringify(login)}, "_blank", "width=480,height=600")'>Accedi con…</button>`);
}

async function preparaFinestrella(app, shell, openTab, testServer) {
  await openTab(sitoConAccesso(testServer, 'v2866n'));
  const sito = sitoConAccesso(testServer, 'v2866');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w ? w._filoTabs.tabs.length : 0;
  }), { timeout: 15000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    w._filoTabs.openTab(u); w.show(); w.focus();
  }, sito);
  let pagina = null;
  await expect.poll(async () => {
    pagina = app.windows().find((w) => { try { return w.url() === sito; } catch (_) { return false; } });
    return pagina ? pagina.evaluate(() => document.documentElement.dataset.filoContentReady === '1').catch(() => false) : false;
  }, { timeout: 10000 }).toBe(true);
  await pagina.click('#accedi');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && w._filoOrigine && w._filoOrigine._filoIncognito);
    const wc = f && f._filoStrato && f._filoStrato.vista && f._filoStrato.vista.webContents;
    return !!wc && !wc.isLoading();
  }), { timeout: 10000 }).toBe(true);
}

// La home toglie da sé `?cerca` dall'indirizzo dopo aver aperto la ricerca.
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .map((w) => `${w._filoIncognito ? 'incognito' : 'normale'}: ${w._filoTabs.tabs.map((t) => String(t.url).replace('?cerca', '')).join(' ')}`).sort());

const salvate = (app) => app.evaluate(async () => ({
  disco: (await globalThis.SN_SAVED_PAGES.list()).length,
  sessione: await globalThis.__filoStorage.runIncognito(async () => (await globalThis.SN_SAVED_PAGES.list()).length),
}));

const aSchermoIntero = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => w.isFullScreen() || (w._filoTabs && w._filoTabs.contentFullscreen))
  .map((w) => (w._filoTabs ? (w._filoIncognito ? 'incognito' : 'normale') : 'finestrella')));

// Due tocchi di Ctrl nella vista del menu della finestrella, poi la lettera (o nessuna: il box).
const doppioCtrl = (app, lettera) => app.evaluate(async ({ BrowserWindow }, k) => {
  const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && w._filoOrigine && w._filoOrigine._filoIncognito);
  const wc = f._filoStrato.vista.webContents;
  const pausa = () => new Promise((r) => setTimeout(r, 40));
  for (let i = 0; i < 2; i++) {
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
    await pausa();
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Control' });
    await pausa();
  }
  if (k) { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); }
  return true;
}, lettera);

test('la lettera di Cerca dalla finestrella apre la ricerca nella finestra in incognito, e A non salva niente', async ({ app, shell, openTab, testServer }) => {
  await preparaFinestrella(app, shell, openTab, testServer);
  const prima = await schede(app);
  await doppioCtrl(app, 'C');
  // Controllo positivo: il gesto è riconosciuto e va alla finestra da cui è nata la finestrella.
  const quante = (s) => s.split(' ').length;
  const incPrima = prima.find((s) => s.startsWith('incognito'));
  await expect.poll(async () => quante((await schede(app)).find((s) => s.startsWith('incognito')) || ''), { timeout: 8000 }).toBe(quante(incPrima) + 1);
  expect((await schede(app)).find((s) => s.startsWith('incognito')).endsWith('filo://newtab/')).toBe(true);
  const dopoCerca = await schede(app);
  expect(dopoCerca.find((s) => s.startsWith('normale'))).toBe(prima.find((s) => s.startsWith('normale')));
  // La scheda che aspetta l'accesso resta dov'era: la ricerca è in una scheda nuova.
  for (const u of prima.find((s) => s.startsWith('incognito')).replace(/^incognito: /, '').split(' ')) {
    expect(dopoCerca.find((s) => s.startsWith('incognito'))).toContain(u);
  }
  await app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && w._filoOrigine && w._filoOrigine._filoIncognito);
    f.focus();
  });
  await new Promise((r) => setTimeout(r, 800));
  await doppioCtrl(app, 'A');
  await new Promise((r) => setTimeout(r, 5000));
  expect(await schede(app)).toEqual(dopoCerca);
  expect(await salvate(app)).toEqual({ disco: 0, sessione: 0 });
});

// Il box nasce sopra la finestra dietro e, chiuso, le dà il fuoco: la finestrella dell'accesso finisce sotto.
test('r1 il box del doppio Ctrl aperto dalla finestrella, chiuso con Esc, lascia il fuoco alla finestrella', async ({ app, shell, openTab, testServer }) => {
  await preparaFinestrella(app, shell, openTab, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && w._filoOrigine && w._filoOrigine._filoIncognito);
    f.focus();
  });
  await new Promise((r) => setTimeout(r, 500));
  const chi = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getFocusedWindow();
    if (!w) return 'nessuna';
    if (w._filoTabs) return w._filoIncognito ? 'incognito' : 'normale';
    if (w._filoOrigine) return 'finestrella';
    const p = w.getParentWindow();
    return `box di ${p ? (p._filoIncognito ? 'incognito' : (p._filoTabs ? 'normale' : 'finestrella')) : '?'}`;
  });
  const prima = await chi();
  await doppioCtrl(app, null);
  await new Promise((r) => setTimeout(r, 1500));
  const durante = await chi();
  await app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getFocusedWindow();
    b.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    b.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await new Promise((r) => setTimeout(r, 1000));
  const dopo = await chi();
  expect(durante, 'il box deve comparire col fuoco').toMatch(/^box di /);
  expect({ prima, dopo }).toEqual({ prima: 'finestrella', dopo: 'finestrella' });
});

test('dal box aperto col doppio Ctrl nella finestrella, A e F non toccano la finestra dietro', async ({ app, shell, openTab, testServer }) => {
  await preparaFinestrella(app, shell, openTab, testServer);
  const prima = await schede(app);
  const boxAperto = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && String(w.webContents.getURL()).startsWith('data:') && w.isVisible() && w.getParentWindow())
    .map((w) => (w.getParentWindow()._filoIncognito ? 'incognito' : (w.getParentWindow()._filoTabs ? 'normale' : 'finestrella'))));
  for (const k of ['A', 'F']) {
    await doppioCtrl(app, null);
    await expect.poll(boxAperto, { timeout: 8000 }).not.toEqual([]);
    await app.evaluate(({ BrowserWindow }, key) => {
      const b = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && String(w.webContents.getURL()).startsWith('data:') && w.isVisible() && w.getParentWindow());
      b.webContents.sendInputEvent({ type: 'keyDown', keyCode: key });
      b.webContents.sendInputEvent({ type: 'char', keyCode: key.toLowerCase() });
      b.webContents.sendInputEvent({ type: 'keyUp', keyCode: key });
    }, k);
    await expect.poll(boxAperto, { timeout: 5000 }).toEqual([]);
    await new Promise((r) => setTimeout(r, 800));
  }
  await new Promise((r) => setTimeout(r, 4500));
  expect(await schede(app)).toEqual(prima);
  expect(await salvate(app)).toEqual({ disco: 0, sessione: 0 });
  expect(await aSchermoIntero(app)).toEqual([]);
});
