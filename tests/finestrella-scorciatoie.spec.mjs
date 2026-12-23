// #2934.1 — dalla finestrella di accesso, col cursore nel campo del sito, Alt+H apre l'Aiuto come la voce della barra
// dei menu; chiusa la finestra d'origine, tasto e barra dei menu scelgono la stessa finestra (o nessuna); il doppio Ctrl
// non agisce sulla finestra dietro.
import { test, expect } from './fixtures/electron.mjs';

function sitoConAccesso(testServer, marca) {
  const login = `${testServer.html('<h1>accedi</h1><input id="nome" style="font-size:30px">')}?client_id=${marca}&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  return testServer.html(`<!doctype html><title>Sito ${marca}</title><p>testo della pagina</p>
    <button id="accedi" style="width:220px;height:60px" onclick='window.open(${JSON.stringify(login)}, "_blank", "width=480,height=600")'>Accedi con…</button>`);
}

async function apriFinestrella(app, sito, marca) {
  let pagina = null;
  await expect.poll(async () => {
    pagina = app.windows().find((w) => { try { return w.url() === sito; } catch (_) { return false; } });
    return pagina ? pagina.evaluate(() => document.documentElement.dataset.filoContentReady === '1').catch(() => false) : false;
  }, { timeout: 15000 }).toBe(true);
  await pagina.click('#accedi');
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }, m) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
    if (!w) return 'nessuna';
    try { return await w.webContents.executeJavaScript('document.documentElement.dataset.filoContentReady || "no"'); } catch (_) { return 'no'; }
  }, marca), { timeout: 15000 }).toBe('1');
  // Il cursore nel campo del nome, e un orecchio per sapere se il tasto arriva al sito.
  await app.evaluate(async ({ BrowserWindow }, m) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
    w.show(); w.focus(); w.webContents.focus();
    await w.webContents.executeJavaScript(`window.__tasti = []; addEventListener('keydown', (e) => __tasti.push((e.altKey ? 'Alt+' : '') + e.key.toUpperCase()), true);
      document.getElementById('nome').focus(); true`);
  }, marca);
}

const premiNellaFinestrella = (app, marca, keyCode, modifiers) => app.evaluate(({ BrowserWindow }, { m, k, mod }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
  w.focus();
  w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mod });
  w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mod });
}, { m: marca, k: keyCode, mod: modifiers });

const tastiArrivatiAlSito = (app, marca) => app.evaluate(async ({ BrowserWindow }, m) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
  return w.webContents.executeJavaScript('window.__tasti');
}, marca);

// La voce cliccata nella barra dei menu della finestrella: è lei la finestra a fuoco.
async function vociDelMenu(app, id, marca) {
  await expect.poll(() => app.evaluate(({ BrowserWindow }, m) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
    w.focus();
    return BrowserWindow.getFocusedWindow() === w;
  }, marca), { timeout: 5000, message: 'la finestrella deve essere davanti' }).toBe(true);
  return app.evaluate(({ Menu, BrowserWindow }, x) => {
    const scendi = (voci) => { for (const v of voci) { if (v.id === x || v.label === x) return v; const s = v.submenu && scendi(v.submenu.items); if (s) return s; } return null; };
    const v = scendi(Menu.getApplicationMenu().items);
    const f = BrowserWindow.getFocusedWindow();
    v.click(undefined, f, f && f.webContents);
    return !!v;
  }, id);
}

// Lo stato delle finestre con schede: Aiuto (la chat accanto alla pagina, #2259) a vista, barra laterale aperta.
const finestre = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => w._filoTabs && !w.isDestroyed())
  .map((w) => {
    const c = w._filoTabs.chatAccanto;
    return { incognito: !!w._filoIncognito, visibile: w.isVisible(), aiuto: c.aperta && c.vista?.getVisible() ? 'aperto' : 'chiuso', barra: !!(w._filoTabs.barra && w._filoTabs.barra.aperta) };
  }));

test('Alt+H col cursore nel campo della finestrella apre l\'Aiuto nella finestra da cui è nata, e il sito non riceve il tasto', async ({ app, openTab, testServer }) => {
  const sito = sitoConAccesso(testServer, 'h2934a');
  await openTab(sito);
  await apriFinestrella(app, sito, 'h2934a');
  await premiNellaFinestrella(app, 'h2934a', 'H', ['alt']);
  await expect.poll(async () => (await finestre(app)).map((f) => f.aiuto), { timeout: 10000, message: 'l\'Aiuto deve aprirsi nella finestra d\'origine' }).toEqual(['aperto']);
  // La X dopo dice che i tasti arrivano al sito: Alt+H no.
  await premiNellaFinestrella(app, 'h2934a', 'X', []);
  await expect.poll(() => tastiArrivatiAlSito(app, 'h2934a'), { timeout: 5000 }).toContain('X');
  expect(await tastiArrivatiAlSito(app, 'h2934a')).not.toContain('Alt+H');
});

for (const strada of ['tasto', 'barra dei menu']) {
  test(`finestrella in incognito con la sua finestra chiusa: l'Aiuto dal ${strada} non apre niente nella finestra normale`, async ({ app, shell, openTab, testServer }) => {
    const normale = sitoConAccesso(testServer, 'h2934n');
    await openTab(normale);
    const sito = sitoConAccesso(testServer, 'h2934i');
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoIncognito)), { timeout: 15000 }).toBe(true);
    await app.evaluate(({ BrowserWindow }, u) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito); w._filoTabs.openTab(u); w.show(); w.focus(); }, sito);
    await apriFinestrella(app, sito, 'h2934i');
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().filter((x) => x._filoTabs && x._filoIncognito).forEach((w) => w.close()); });
    await expect.poll(async () => (await finestre(app)).map((f) => f.incognito), { timeout: 10000 }).toEqual([false]);
    const prima = await finestre(app);
    if (strada === 'tasto') await premiNellaFinestrella(app, 'h2934i', 'H', ['alt']);
    else await vociDelMenu(app, 'assistente-laterale', 'h2934i');
    await new Promise((r) => setTimeout(r, 3000));
    expect(await finestre(app)).toEqual(prima);
    expect(await tastiArrivatiAlSito(app, 'h2934i')).not.toContain('Alt+H');
  });
}

for (const strada of ['tasto', 'barra dei menu']) {
  test(`finestrella normale con la sua finestra chiusa: l'Aiuto dal ${strada} ridà la finestra normale`, async ({ app, openTab, testServer }) => {
    const sito = sitoConAccesso(testServer, 'h2934c');
    await openTab(sito);
    await apriFinestrella(app, sito, 'h2934c');
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).close(); });
    await expect.poll(async () => (await finestre(app)).length, { timeout: 8000 }).toBe(0);
    if (strada === 'tasto') await premiNellaFinestrella(app, 'h2934c', 'H', ['alt']);
    else await vociDelMenu(app, 'assistente-laterale', 'h2934c');
    await expect.poll(async () => (await finestre(app)).map((f) => ({ incognito: f.incognito, visibile: f.visibile })), { timeout: 15000 })
      .toEqual([{ incognito: false, visibile: true }]);
  });
}

test('la barra laterale dalla barra dei menu, con davanti la finestrella, agisce sulla finestra d\'origine', async ({ app, openTab, testServer }) => {
  const sito = sitoConAccesso(testServer, 'h2934b');
  await openTab(sito);
  await apriFinestrella(app, sito, 'h2934b');
  const prima = (await finestre(app))[0].barra;
  await vociDelMenu(app, 'Barra laterale', 'h2934b');
  await expect.poll(async () => (await finestre(app))[0].barra, { timeout: 5000, message: 'la voce della barra dei menu' }).toBe(!prima);
});

test('il doppio Ctrl nel campo della finestrella non salva, non riapre e non mette a schermo intero la finestra dietro', async ({ app, openTab, testServer }) => {
  const sito = sitoConAccesso(testServer, 'h2934g');
  await openTab(sito);
  await apriFinestrella(app, sito, 'h2934g');
  const schede = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed());
    return { urls: w._filoTabs.tabs.map((t) => t.url), schermoIntero: w.isFullScreen() };
  });
  const prima = await schede();
  const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const lettera of ['A', 'F', 'Z']) {
    await premiNellaFinestrella(app, 'h2934g', 'Control', ['control']);
    await attendi(80);
    await premiNellaFinestrella(app, 'h2934g', 'Control', ['control']);
    await attendi(60);
    await premiNellaFinestrella(app, 'h2934g', lettera, []);
    await attendi(1500);
  }
  await attendi(4000);
  expect(await schede()).toEqual(prima);
  expect(await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).length)).toBe(0);
});
