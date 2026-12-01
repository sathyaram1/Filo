// Verifica #2385, giro 2: il tasto destro sopra una pagina nella bolla apre il menu di Filo, come sopra ogni bolla.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: 'Ecco lo schema.', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);

test('r2 il tasto destro sopra la pagina apre il menu di Filo', async ({ app }) => {
  const TESTO = '<!doctype html><body style="margin:0;font:15px system-ui"><p id="t" style="padding:20px">Il nucleo custodisce il DNA.</p></body>';
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', TESTO, 'Testo')));
    await chiedi(page, 'una pagina col testo');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    // Controllo: il tasto destro sul testo di una bolla apre il menu di Filo.
    await page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last().click({ button: 'right' });
    await expect(page.locator('.sn-menu').first()).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await expect(page.locator('.sn-menu')).toHaveCount(0, { timeout: 5000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    // Sopra la pagina, sul suo testo: il menu deve aprirsi lo stesso.
    await app.evaluate(async ({ BrowserWindow }, i) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const v = w._filoTabs.pagineBolle.vive.get(i);
      const r = await v.wc.executeJavaScript('(() => { const b = document.getElementById("t").getBoundingClientRect(); return { x: Math.round(b.x + 40), y: Math.round(b.y + b.height / 2) }; })()');
      v.wc.focus();
      v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'right', clickCount: 1 });
      v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'right', clickCount: 1 });
    }, id);
    await expect(page.locator('.sn-menu').first(), 'il tasto destro sulla pagina non apre niente').toBeVisible({ timeout: 5000 });
  } finally {
    await ripristina(app);
  }
});
