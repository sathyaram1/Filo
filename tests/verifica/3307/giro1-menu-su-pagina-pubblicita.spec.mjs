// Verifica #3307 giro 1: su una pagina che apre una pubblicità a ogni pressione, il menu di Filo compare e la voce
// scelta fa il suo lavoro, col tasto destro dato come dal mouse vero e col menu aperto da tastiera.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return t.url || ''; } });
});
const aperteSu = async (app, u) => (await schede(app)).filter((x) => x.replace(/\?$/, '') === u).length;

const AGGRESSIVA = "['pointerdown','mousedown','mouseup','contextmenu','auxclick','keydown'].forEach(function(e){document.addEventListener(e,function(){window.open(AD)},true)})";

const inviaAllaScheda = (app, eventi) => app.evaluate(async ({ BrowserWindow }, eventi) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
  wc.focus();
  for (const e of eventi) {
    if (e.pausa) { await new Promise((r) => setTimeout(r, e.pausa)); continue; }
    wc.sendInputEvent(e);
  }
}, eventi);

test('tasto destro dal mouse su una pagina piena di pubblicità: il menu compare, «Apri in nuova tab» apre il collegamento, nessuna pubblicità', async ({ app, openTab, testServer }) => {
  const ad = testServer.html('<title>AD</title>');
  const dest = testServer.html('<title>DEST</title>');
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px"><a id="l" href="${dest}" style="font-size:28px">collegamento</a>
    <script>var AD=${JSON.stringify(ad)};${AGGRESSIVA}</script></body>`);
  // L'attivazione che regala ogni evaluate di Playwright scade dopo 5 s: prima la pagina passerebbe comunque.
  await page.waitForTimeout(5600);
  const b = await page.locator('#l').boundingBox();
  const p = { x: Math.round(b.x + 10), y: Math.round(b.y + b.height / 2) };
  await inviaAllaScheda(app, [
    { type: 'mouseMove', ...p },
    { type: 'mouseDown', ...p, button: 'right', clickCount: 1 },
    { pausa: 80 },
    { type: 'mouseUp', ...p, button: 'right', clickCount: 1 },
  ]);
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(1500);
  expect(await aperteSu(app, ad), 'il tasto destro non regala la pubblicità').toBe(0);
  await expect(menu.locator('button', { hasText: 'Apri in nuova tab' })).toHaveCount(1);
  await menu.locator('button', { hasText: 'Apri in nuova tab' }).click();
  await expect.poll(() => aperteSu(app, dest), { timeout: 6000 }).toBe(1);
  expect(await aperteSu(app, ad)).toBe(0);
});

test('menu aperto da tastiera (Maiusc+F10) su una pagina che apre una pubblicità a ogni tasto: il menu compare, nessuna pubblicità', async ({ app, openTab, testServer }) => {
  const ad = testServer.html('<title>AD</title>');
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px"><a id="l" href="https://example.com/x" style="font-size:28px">collegamento</a>
    <script>var AD=${JSON.stringify(ad)};${AGGRESSIVA}</script></body>`);
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.getElementById('l').focus());
  await inviaAllaScheda(app, [
    { type: 'keyDown', keyCode: 'Shift', modifiers: ['shift'] },
    { type: 'keyDown', keyCode: 'F10', modifiers: ['shift'] },
    { pausa: 50 },
    { type: 'keyUp', keyCode: 'F10', modifiers: ['shift'] },
    { type: 'keyUp', keyCode: 'Shift' },
  ]);
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(1500);
  expect(await aperteSu(app, ad), 'il tasto del menu non regala la pubblicità').toBe(0);
});
