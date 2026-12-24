// Verifica #2651.1, giro 1: coi passi dell'utente, il contagocce della barra prende il colore di un'altra applicazione
// in un angolo lontano dello schermo, poi Filo torna usabile com'era.
import { test, expect } from '../../fixtures/electron.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';

const PAGINA = `<!doctype html><html><head><title>Bianca</title></head><body style="margin:0;background:#ffffff">
  <input id="campo" style="position:fixed;left:20px;top:20px"></body></html>`;
const URL_LENTE = 'filo://riquadri/contagocce.html';
const lenti = (app) => app.windows().filter((w) => { try { return w.url() === URL_LENTE; } catch (_) { return false; } });
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

// Un'altra applicazione nell'angolo in basso a destra dello schermo principale, blu, 120x90.
async function altraApp(app) {
  return app.evaluate(({ BrowserWindow, screen }) => new Promise((ok) => {
    const d = screen.getPrimaryDisplay().bounds;
    const r = { x: d.x + d.width - 160, y: d.y + d.height - 130, width: 120, height: 90 };
    const w = new BrowserWindow({ ...r, frame: false, show: false, skipTaskbar: true, backgroundColor: '#3355CC', focusable: false });
    w.setAlwaysOnTop(true, 'floating');
    globalThis.__altraAppVerifica = w;
    w.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:#3355cc">'));
    w.webContents.once('did-finish-load', () => { w.showInactive(); setTimeout(() => ok({ x: r.x - d.x + 60, y: r.y - d.y + 45 }), 300); });
  }));
}

test.afterEach(async ({ app }) => { await app.evaluate(() => { try { globalThis.__altraAppVerifica?.destroy(); } catch (_) {} }).catch(() => {}); });

test('il colore di un\'altra applicazione in un angolo dello schermo finisce negli appunti, e Filo resta usabile', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const punto = await altraApp(app);
  await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
  await premiNellaBarra(app, 'colorPicker');
  await expect.poll(() => lenti(app).length, { timeout: 8000 }).toBeGreaterThan(0);
  const lente = lenti(app)[0];
  await lente.waitForFunction(() => document.getElementById('foto').width > 1, null, { timeout: 8000 });
  await lente.mouse.move(punto.x, punto.y, { steps: 4 });
  await expect(lente.locator('#codice')).toHaveText('#3355CC');
  await lente.mouse.click(punto.x, punto.y);
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#3355CC');
  await expect.poll(() => lenti(app).length, { timeout: 8000 }).toBe(0);
  // Nessuna finestra della lente rimasta sopra lo schermo, e la pagina riceve ancora quello che l'utente scrive.
  const rimaste = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && w.getTitle() === 'Contagocce').length);
  expect(rimaste).toBe(0);
  await page.locator('#campo').click();
  await page.keyboard.type('ok');
  await expect(page.locator('#campo')).toHaveValue('ok');
});
