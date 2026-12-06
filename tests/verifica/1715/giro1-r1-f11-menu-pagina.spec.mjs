// #1715 giro 1, rilievo 1: F11 col menu del tasto destro di una pagina aperto lo lascia aperto, mentre clic sull'icona
// ed Esc lo chiudono prima (#858.1: il cambio di modalità chiude i menu di Filo, da qualunque strada).

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const schermoIntero = (app) => app.evaluate(({ BrowserWindow }) =>
  !!BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.contentFullscreen);
const PAGINA = '<!doctype html><body style="margin:0;padding:40px;height:1400px;font:16px sans-serif"><p id="t" style="margin-top:300px">parola dentro una frase</p></body>';

test('r1 F11 col menu del tasto destro della pagina aperto: si entra e il menu è chiuso', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(() => schermoIntero(app), { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
});

test('r1 F11 a schermo intero col menu del tasto destro della pagina aperto: si esce e il menu è chiuso', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await premi(app, 'scheda', 'F11');
  await expect.poll(() => schermoIntero(app), { timeout: 5000 }).toBe(true);
  await pausa(700);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(() => schermoIntero(app), { timeout: 5000 }).toBe(false);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
});
