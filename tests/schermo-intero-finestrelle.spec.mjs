// #1715 — entrando e uscendo dallo schermo intero ciò che l'utente sta usando resta al suo posto: i menu di Filo si
// chiudono al cambio di modalità (#858.1), e un menu o la barra laterale aperti dalla fila la tengono giù (#1343.2, #1343.5).

import { test, expect } from './fixtures/electron.mjs';
import { barraPage, comandaBarra, menuAperto, pannelloFermo, premi, statoBarra } from './helpers/barra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const SITO = (titolo) => `<!doctype html><html><head><title>${titolo}</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1><p id="p">Pagina di prova.</p></body></html>`;

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { schermoIntero: !!tm.contentFullscreen, finestra: w.isFullScreen(), visibili: tm.schedeInAlto.visibili, alto: t.view.getBounds().y };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);
// Il tasto vero a chi ha il fuoco: aperto il menu è lui (prende la tastiera per Esc e frecce).
const f11AlMenu = (app) => app.evaluate(({ webContents }) => {
  const wc = webContents.getFocusedWebContents();
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
  return wc.getURL().slice(0, 15);
});
const menuChiuso = async (app) => (await menuAperto(app, { tetto: 300 })) === null;
const allaShell = (app, ev) => app.evaluate(({ BrowserWindow }, e) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).webContents.sendInputEvent(e);
}, ev);
// Un passaggio sopra la pagina, come quello del puntatore che va dalla fila alla finestrella attraversandola: il mouse
// di Playwright arriva senza tasti premuti (sendInputEvent li darebbe per premuti).
const sullaPagina = (page, x, y) => page.mouse.move(x, y);

async function tastoDestroSuImpostazioni(app) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#nav .ico[data-id="impostazioni"]').click({ button: 'right' });
  const menu = await menuAperto(app);
  expect(menu, 'il menu della voce si apre').not.toBeNull();
  await pausa(300);
}

test('F11 col menu di una voce della barra aperto: entra a schermo intero e il menu si chiude, anche all\'uscita (#858.1)', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO('Pagina'));
  await tastoDestroSuImpostazioni(app);
  await f11AlMenu(app);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuChiuso(app), { timeout: 4000, message: 'il menu non resta appeso sopra la finestra che cambia forma' }).toBe(true);

  await tastoDestroSuImpostazioni(app);
  await f11AlMenu(app);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(false);
  await expect.poll(() => menuChiuso(app), { timeout: 4000 }).toBe(true);
});

// Il menu del tasto destro di una pagina sta nel suo documento: F11 non passa da lì (#1715.1).
const FRASE = '<!doctype html><body style="margin:0;padding:40px;height:1400px;font:16px sans-serif"><p id="t" style="margin-top:300px">parola dentro una frase</p></body>';
const menuNellaPagina = (page) => menuDi(page).locator('.sn-menu').count();

test('F11 col menu del tasto destro di una pagina aperto: entra e il menu si chiude, e così all\'uscita (#1715.1)', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, FRASE);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuNellaPagina(page), { timeout: 3000, message: 'entrando il menu della pagina si chiude' }).toBe(0);

  await pausa(700);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(false);
  await expect.poll(() => menuNellaPagina(page), { timeout: 3000, message: 'uscendo il menu della pagina si chiude' }).toBe(0);
});

test('F11 col menu aperto dentro un riquadro incorporato: si chiude anche quello (#1715.1)', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="r" style="margin:40px">parola dentro il riquadro</p></body>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;height:1400px">
    <iframe id="f" src="${dentro}" style="display:block;width:600px;height:300px;border:0;margin:60px"></iframe></body>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#r');
  await riquadro.locator('#r').click({ button: 'right' });
  await expect(menuDi(riquadro).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuDi(riquadro).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
  await schermoIntero(app, false);
});

test('lo schermo intero chiesto dalla pagina chiude anche lui il menu aperto (#858.1)', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO('Video'));
  await tastoDestroSuImpostazioni(app);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript('document.documentElement.requestFullscreen().catch(() => {}); true', true);
  });
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuChiuso(app), { timeout: 4000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 8000 }).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(false);
});

// Le schede scoperte: due schede, così la fila ha una scheda su cui aprire il menu.
async function scopri(app, openTab, testServer) {
  await testServer.openReady(openTab, SITO('Prima'));
  const page = await testServer.openReady(openTab, SITO('Seconda'));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await page.mouse.move(400, 200);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  return page;
}

test('col menu di una scheda aperto la fila resta anche se il puntatore passa sulla pagina; chiuso, se ne va (#1343.2)', async ({ app, shell, openTab, testServer }) => {
  const page = await scopri(app, openTab, testServer);
  const scheda = shell.locator('.tab:has-text("Prima")').first();
  const box = await scheda.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await scheda.click({ button: 'right' });
  const menu = await menuAperto(app);
  expect(menu, 'il menu della scheda si apre').not.toBeNull();
  await allaShell(app, { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 20) });
  await sullaPagina(page, Math.round(box.x + box.width / 2), 30);
  await menu.mouse.move(20, 20);
  await menu.mouse.move(30, 40, { steps: 3 });
  await pausa(1200);
  expect((await stato(app)).visibili, 'col menu aperto la fila resta').toBe(true);
  expect(await menuAperto(app, { tetto: 300 }), 'e il menu resta aperto, attaccato alla sua scheda').not.toBeNull();

  await menu.keyboard.press('Escape');
  await expect.poll(() => menuChiuso(app), { timeout: 4000 }).toBe(true);
  await sullaPagina(page, 400, 300);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000, message: 'chiuso il menu e lontani, la fila se ne va' }).toBe(false);
});

test('la barra laterale aperta dalla fila tiene giù la fila: Home resta sotto il puntatore fermo (#1343.5)', async ({ app, shell, openTab, testServer }) => {
  const page = await scopri(app, openTab, testServer);
  const maniglia = shell.locator('#barra-maniglia');
  const box = await maniglia.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await maniglia.click();
  const barra = await barraPage(app);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  const prima = await statoBarra(app);
  await allaShell(app, { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 4) });
  const home = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  await sullaPagina(page, 400, 200);
  await barra.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 3 });
  await pausa(1500);
  const dopo = await statoBarra(app);
  expect(dopo.aperta).toBe(true);
  expect(dopo.bounds.y, 'la barra non si sposta sotto il puntatore').toBe(prima.bounds.y);
  expect((await stato(app)).visibili, 'la fila c\'è ancora').toBe(true);

  await comandaBarra(app, 'chiudi');
  await sullaPagina(page, 400, 300);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000, message: 'chiusa la barra e lontani, la fila se ne va' }).toBe(false);
});
