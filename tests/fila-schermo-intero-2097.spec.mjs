// #2097 — a schermo intero le schede scese dal bordo alto stanno in una vista sopra la pagina: la pagina non si sposta
// e non rifà l'impaginazione; la fila porta davanti, chiude, apre, esce, e il suo tasto destro è quello della shell.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { aspettaGriglia, scegli } from './helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const pagina = (titolo) => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1></body></html>`;

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const f = tm.filaSchermoIntero;
  return {
    schermoIntero: !!tm.contentFullscreen,
    visibili: tm.schedeInAlto.visibili,
    pagina: t.view.getBounds(),
    fila: f && f.mostrata() ? f.vista.getBounds() : null,
    activeId: tm.activeId,
    ids: tm.tabs.map((x) => x.id),
    finestra: w.getContentSize(),
    diSistema: w.isFullScreen(),
  };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));

async function vistaDellaFila(app) {
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!p;
  }, { timeout: 8000, message: 'la vista della fila non è nata' }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}

// Il puntatore fermo contro il bordo alto: le schede scendono.
async function scendi(app, page) {
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  await expect.poll(async () => (await stato(app)).fila, { timeout: 5000, message: 'la fila non è scesa' }).not.toBeNull();
}

test('a schermo intero la fila scende sopra la pagina: la pagina non si sposta, il clic porta davanti, poi la fila risale', async ({ app, openTab, testServer }) => {
  const prima = await testServer.openReady(openTab, pagina('Prima'));
  const page = await testServer.openReady(openTab, pagina('Seconda'));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).pagina.y).toBe(0);
  // La finestra finisce di entrare a schermo intero quando il sistema lo conferma: si misura a misure ferme.
  let fermo = await stato(app);
  await expect.poll(async () => {
    await new Promise((r) => setTimeout(r, 400));
    const ora = await stato(app);
    const stabile = JSON.stringify(ora.pagina) === JSON.stringify(fermo.pagina);
    fermo = ora;
    return stabile;
  }, { timeout: 8000 }).toBe(true);
  const alta = await page.evaluate(() => window.innerHeight);
  // Ogni ridimensionamento della pagina dopo l'entrata è un salto che l'utente vede.
  await page.evaluate(() => { window.__ridimensionata = 0; addEventListener('resize', () => { window.__ridimensionata += 1; }); });

  await scendi(app, page);
  const giu = await stato(app);
  expect(giu.pagina, 'la pagina resta dov\'era').toEqual(fermo.pagina);
  expect(await page.evaluate(() => window.innerHeight), 'la pagina non rifà l\'impaginazione').toBe(alta);
  expect(await page.evaluate(() => window.__ridimensionata)).toBe(0);
  expect(giu.fila.y).toBe(fermo.pagina.y);
  expect(giu.fila.width).toBe(fermo.pagina.width);
  expect(giu.fila.height).toBe(40);

  const fila = await vistaDellaFila(app);
  await expect(fila.locator('.tab')).toHaveCount(giu.ids.length);
  await expect(fila.locator('.tab.active .title')).toHaveText('Seconda');
  await fila.screenshot({ path: join(SHOTS, 'fila-schermo-intero-2097.png') });

  // Il clic su un'altra scheda la porta davanti, e la fila resta giù sotto il puntatore.
  const idPrima = await app.evaluate(({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.tabs.find((t) => t.view.webContents.getURL() === url).id;
  }, prima.url());
  await fila.locator(`.tab[data-id="${idPrima}"]`).click();
  await expect.poll(async () => (await stato(app)).activeId).toBe(idPrima);
  await expect(fila.locator('.tab.active .title')).toHaveText('Prima');
  // La tastiera resta alla pagina: la fila non tiene il fuoco.
  await expect.poll(() => app.evaluate(({ BrowserWindow, webContents }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const f = webContents.getFocusedWebContents();
    return !!f && f === tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
  }), { timeout: 4000, message: 'il fuoco torna alla pagina davanti' }).toBe(true);
  expect((await stato(app)).fila, 'col puntatore sopra la fila resta giù').not.toBeNull();
  expect((await stato(app)).pagina).toEqual(fermo.pagina);

  // Sulla pagina la fila risale, e si resta a schermo intero.
  await prima.mouse.move(400, 300);
  await expect.poll(async () => (await stato(app)).fila, { timeout: 5000 }).toBeNull();
  const su = await stato(app);
  expect(su.schermoIntero).toBe(true);
  expect(su.visibili).toBe(false);
  expect(su.pagina).toEqual(fermo.pagina);
});

test('dalla fila a schermo intero: + apre una scheda, la X la chiude, il quadrato esce e la fila sparisce', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Sola'));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).pagina.y).toBe(0);
  await scendi(app, page);
  const fila = await vistaDellaFila(app);
  const n = (await stato(app)).ids.length;

  await fila.locator('#nuova').click();
  await expect.poll(async () => (await stato(app)).ids.length).toBe(n + 1);
  await expect(fila.locator('.tab')).toHaveCount(n + 1);
  const nuova = (await stato(app)).activeId;
  await fila.locator(`.tab[data-id="${nuova}"] .close`).click();
  await expect.poll(async () => (await stato(app)).ids.includes(nuova)).toBe(false);

  await fila.locator('#esci').click();
  await expect.poll(async () => (await stato(app)).schermoIntero).toBe(false);
  const fuori = await stato(app);
  expect(fuori.fila, 'fuori dallo schermo intero la fila non c\'è').toBeNull();
  expect(fuori.pagina.y, 'la pagina torna sotto la cornice').toBeGreaterThan(0);
});

test('tasto destro sulla fila a schermo intero: sulla scheda il suo menu, sul vuoto quello della fila con Nuova scheda', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Menu'));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).pagina.y).toBe(0);
  await scendi(app, page);
  const fila = await vistaDellaFila(app);

  await fila.locator('.tab.active').click({ button: 'right' });
  await aspettaGriglia(app, ['Duplica']);
  expect((await stato(app)).fila, 'col menu aperto la fila resta giù').not.toBeNull();
  const menu = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch (_) { return false; } });
  await menu.keyboard.press('Escape');
  await expect.poll(() => menuInVista(app)).toBe(false);
  if (!(await stato(app)).fila) await scendi(app, page);

  const n = (await stato(app)).ids.length;
  const box = await fila.locator('.vuoto').boundingBox();
  await fila.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await aspettaGriglia(app, ['Nuova scheda', 'Riapri scheda chiusa', 'Barra laterale']);
  await scegli(app, 'Nuova scheda');
  await expect.poll(async () => (await stato(app)).ids.length).toBe(n + 1);
  await expect.poll(() => menuInVista(app)).toBe(false);
});
