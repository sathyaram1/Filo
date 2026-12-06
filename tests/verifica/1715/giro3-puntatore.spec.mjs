// Sonde #1343.2 e #1343.5 col puntatore del sistema che segue quello della prova.

import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, statoBarra, puntatoreCheSegue, comandaBarra } from '../../helpers/barra.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGINA = `<!doctype html><html><head><title>Sito</title></head><body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <h1>Schermo intero</h1></body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  return { visibili: tm.schedeInAlto.visibili, punto: globalThis.__puntoFinto || null };
});
const menuPopup = (app) => app.evaluate(async ({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) {
    // Una finestrella messa da parte fuori dallo schermo non è aperta.
    if (w._filoTabs || w.isDestroyed() || !w.isVisible() || w.getBounds().x < -10000) continue;
    try { if (await w.webContents.executeJavaScript("!!document.querySelector('.menu')")) return w.getBounds(); } catch (_) {}
  }
  return null;
});
const finto = (app, x, y) => app.evaluate((_, p) => { globalThis.__puntoFinto = p; }, { x, y });
const origine = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).getContentBounds());

async function scopri(app, openTab, testServer) {
  await puntatoreCheSegue(app);
  await testServer.openReady(openTab, '<!doctype html><html><head><title>Prima</title></head><body><h1>Prima</h1></body></html>');
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.setContentFullscreen(true));
  await pausa(600);
  const o = await origine(app);
  await finto(app, o.x + 400, o.y + 200);
  await page.mouse.move(400, 200);
  await page.mouse.move(400, 0, { steps: 4 });
  await finto(app, o.x + 400, o.y);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  return { page, o };
}

test('scheda: menu aperto, puntatore del sistema dentro il menu, la fila resta', async ({ app, shell, openTab, testServer }) => {
  const { page, o } = await scopri(app, openTab, testServer);
  const el = shell.locator('.tab:has-text("Prima")').first();
  const box = await el.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await finto(app, o.x + box.x + box.width / 2, o.y + box.y + box.height / 2);
  await shell.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect.poll(() => menuPopup(app), { timeout: 3000 }).not.toBeNull();
  const mb = await menuPopup(app);
  await app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents.sendInputEvent(e),
    { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 20) });
  await finto(app, mb.x + 30, mb.y + Math.round(mb.height * 0.7));
  await pausa(1500);
  expect((await stato(app)).visibili, 'fila giù col puntatore nel menu').toBe(true);
  expect(await menuPopup(app)).not.toBeNull();
  // Chiuso il menu con un clic sulla pagina, il puntatore sulla pagina: la fila va.
  await finto(app, o.x + 600, o.y + 500);
  await page.mouse.click(600, 500);
  await page.mouse.move(610, 510);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(false);
});

test('controllo: senza menu, clic sulla pagina e la fila va', async ({ app, openTab, testServer }) => {
  const { page, o } = await scopri(app, openTab, testServer);
  await finto(app, o.x + 600, o.y + 500);
  await page.mouse.click(600, 500);
  await page.mouse.move(610, 510);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(false);
});

test('controllo: menu della scheda chiuso con Esc, poi puntatore sulla pagina e la fila va', async ({ app, shell, openTab, testServer }) => {
  const { page, o } = await scopri(app, openTab, testServer);
  const el = shell.locator('.tab:has-text("Prima")').first();
  const box = await el.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await finto(app, o.x + box.x + box.width / 2, o.y + box.y + box.height / 2);
  await shell.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect.poll(() => menuPopup(app), { timeout: 3000 }).not.toBeNull();
  await app.evaluate(async ({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w._filoTabs || !w.isVisible()) continue;
      w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    }
  });
  await expect.poll(() => menuPopup(app), { timeout: 3000 }).toBeNull();
  await finto(app, o.x + 600, o.y + 500);
  await page.mouse.move(600, 500);
  await page.mouse.move(610, 510);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(false);
});

test('controllo: menu della scheda chiuso dal clic sulla pagina, poi ancora movimento', async ({ app, shell, openTab, testServer }) => {
  const { page, o } = await scopri(app, openTab, testServer);
  const el = shell.locator('.tab:has-text("Prima")').first();
  const box = await el.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await finto(app, o.x + box.x + box.width / 2, o.y + box.y + box.height / 2);
  await shell.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect.poll(() => menuPopup(app), { timeout: 3000 }).not.toBeNull();
  await finto(app, o.x + 600, o.y + 500);
  await page.mouse.click(600, 500);
  await expect.poll(() => menuPopup(app), { timeout: 3000 }).toBeNull();
  const s = [];
  for (let i = 0; i < 8; i++) { await page.mouse.move(600 + i * 10, 500 + i * 5); await pausa(500); s.push((await stato(app)).visibili); }
  expect(s.at(-1), JSON.stringify(s)).toBe(false);
});

test('barra dalla linguetta, puntatore del sistema sulla barra: la fila resta e Home non si muove', async ({ app, shell, openTab, testServer }) => {
  const { page, o } = await scopri(app, openTab, testServer);
  const maniglia = shell.locator('#barra-maniglia');
  const box = await maniglia.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await finto(app, o.x + box.x + box.width / 2, o.y + box.y + box.height / 2);
  await maniglia.click();
  const barra = await barraPage(app);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pausa(400);
  await app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents.sendInputEvent(e),
    { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 4) });
  const home = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  const b0 = (await statoBarra(app)).bounds;
  await finto(app, o.x + b0.x + home.x + home.width / 2, o.y + b0.y + home.y + home.height / 2);
  await barra.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 3 });
  await pausa(1500);
  const b1 = (await statoBarra(app)).bounds;
  const home1 = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  expect(b1.y + home1.y, 'Home ferma').toBe(b0.y + home.y);
  expect((await stato(app)).visibili, 'fila giù').toBe(true);
  expect((await statoBarra(app)).aperta).toBe(true);
  // Il puntatore va sulla pagina e la clicca: la barra si chiude, la fila va.
  await finto(app, o.x + 700, o.y + 500);
  await page.mouse.click(700, 500);
  await page.mouse.move(710, 510);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 5000, message: 'la fila va dopo' }).toBe(false);
});
