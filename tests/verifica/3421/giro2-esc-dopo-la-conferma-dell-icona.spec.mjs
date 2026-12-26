// Verifica #3421 giro 2, l'incontro con #3136: a schermo pieno del sito, col menu che resta un attimo dopo il clic
// sull'icona, l'Esc continua a chiudere prima il menu aperto e poi la modalità.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto, menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><title>Video</title><body style="margin:0;font:20px sans-serif">
  <div id="player" style="background:#fff;padding:120px 80px"><span id="p">parola</span> <button id="fs">schermo intero</button></div>
  <script>document.getElementById('fs').addEventListener('click', () => document.getElementById('player').requestFullscreen());</script></body>`;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const nelMain = (app, cosa) => app.evaluate(({ BrowserWindow }, c) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return c === 'pieno' ? !!t.contentFullscreen : !!t.strato.saluto;
}, cosa);
// L'Esc arriva a chi ha la tastiera nella finestra, come quello vero.
const esc = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const scheda = t.tabs.find((x) => x.id === t.activeId).view.webContents;
  const strato = t.strato.vista && t.strato.vista.webContents;
  const wc = strato && strato.isFocused() ? strato : (webContents.getFocusedWebContents() || scheda);
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Escape' });
});

for (const chiusura of ['subito', 'conferma']) {
  test(`a schermo pieno, Copia dal menu (chiusura «${chiusura}»), menu riaperto: Esc lo chiude, il secondo esce`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await testServer.openReady(openTab, SITO);
    await app.evaluate((_e, x) => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { chiusura: x } }), chiusura);
    const menu = menuDi(page);
    await page.locator('#fs').click();
    await expect.poll(() => nelMain(app, 'pieno'), { timeout: 8000 }).toBe(true);
    await pausa(700);

    const copia = async () => {
      await app.evaluate(({ clipboard }) => clipboard.writeText(''));
      await page.locator('#p').dblclick();
      await page.locator('#p').click({ button: 'right' });
      await expect(menu.icona('copy')).toBeVisible();
      await pausa(300);
      await menu.icona('copy').click();
      await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('parola');
    };

    await copia();
    await page.locator('#p').click({ button: 'right' });
    await expect.poll(() => menuAperto(page), { timeout: 5000 }).toBe(true);
    await pausa(500);
    await esc(app); await pausa(1000);
    expect(await menuAperto(page), 'il primo Esc chiude il menu').toBe(false);
    expect(await nelMain(app, 'pieno'), 'la modalità resta').toBe(true);

    // Usata un'icona, il menu non c'è più: un Esc solo esce.
    await copia();
    await expect.poll(() => nelMain(app, 'saluto')).toBe(false);
    await pausa(500);
    await esc(app);
    await expect.poll(() => nelMain(app, 'pieno'), { timeout: 5000 }).toBe(false);
  });
}
