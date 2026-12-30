// #2651, #2651.1 — il Contagocce: in Electron il contagocce di sistema risponde subito «annullato», quindi Filo fotografa
// lo schermo e posa sopra ogni schermo una finestra con la foto ferma e la lente. Qui è la strada vera dell'app: le
// finestre di prova colorate stanno fuori dalla pagina, come un'altra applicazione.

import { test, expect } from './fixtures/electron.mjs';
import { premiNellaBarra, mettiNellaBarra } from './helpers/barra.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

// Due metà di colori noti: a sinistra di x=200 verde, a destra arancio.
const PAGINA = `<!doctype html><html><head><title>Colori</title></head><body style="margin:0">
  <div style="position:fixed;left:0;top:0;width:200px;height:100vh;background:#12ab34"></div>
  <div style="position:fixed;left:200px;top:0;right:0;height:100vh;background:#e05a2b"></div></body></html>`;

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, testo) => clipboard.writeText(testo), t);
const URL_LENTE = 'filo://riquadri/contagocce.html';
const lenti = (app) => app.windows().filter((w) => { try { return w.url() === URL_LENTE; } catch (_) { return false; } });

// Un'altra applicazione sullo schermo principale, a 40 px dal suo angolo: nei punti dello schermo verde da x=40 a 160,
// poi arancio fino a 280, fra y=40 e 200.
async function altraApp(app) {
  await app.evaluate(({ BrowserWindow, screen }) => new Promise((ok) => {
    const d = screen.getPrimaryDisplay().bounds;
    const w = new BrowserWindow({
      x: d.x + 40, y: d.y + 40, width: 240, height: 160, frame: false, show: false, skipTaskbar: true,
      backgroundColor: '#12AB34', focusable: false,
    });
    w.setAlwaysOnTop(true, 'floating');
    globalThis.__altraApp = w;
    w.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:#12ab34">'
      + '<div style="position:fixed;left:120px;top:0;right:0;bottom:0;background:#e05a2b"></div></body>'));
    w.webContents.once('did-finish-load', () => { w.showInactive(); setTimeout(ok, 300); });
  }));
}
const togliAltraApp = (app) => app.evaluate(() => { try { globalThis.__altraApp?.destroy(); } catch (_) {} });

// La finestra della lente, con la foto già disegnata; `apri` è il gesto che la chiede.
async function lenteAperta(app, apri) {
  const t0 = Date.now();
  await apri();
  await expect.poll(() => lenti(app).length, { timeout: 8000 }).toBeGreaterThan(0);
  const lente = lenti(app)[0];
  await lente.waitForFunction(() => document.getElementById('foto').width > 1, null, { timeout: 8000 });
  return { lente, ms: Date.now() - t0 };
}
const chiusa = (app) => expect.poll(() => lenti(app).length, { timeout: 8000 }).toBe(0);

test.afterEach(async ({ app }) => { await togliAltraApp(app).catch(() => {}); });

test('dalla barra prende il colore di un\'altra applicazione, fuori dalla pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await altraApp(app);
  await scrivi(app, 'prima');
  const { lente, ms } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'));
  console.log(`[contagocce] dal clic alla foto pronta: ${ms} ms`);
  expect(ms).toBeLessThan(5000);
  // La foto dello schermo non entra mai nella pagina del sito.
  expect(await page.evaluate(() => document.querySelectorAll('canvas').length)).toBe(0);
  await lente.mouse.move(220, 100, { steps: 3 });
  await expect(lente.locator('#codice')).toHaveText('#E05A2B');
  await lente.screenshot({ path: 'tests/.shots/color-picker-schermo.png' });
  await lente.mouse.click(80, 100);
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#12AB34');
  await chiusa(app);

  const seconda = (await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'))).lente;
  await seconda.mouse.click(200, 120);
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#E05A2B');
  await chiusa(app);
});

test('le frecce spostano di un pixel o di dieci con Maiusc, Invio prende', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await altraApp(app);
  await scrivi(app, 'prima');
  let { lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'));
  await lente.mouse.move(155, 100, { steps: 3 });
  // Quattro pixel del dispositivo a destra restano nel verde (anche al 125%); due passi da dieci passano nell'arancio.
  for (let i = 0; i < 4; i++) await lente.keyboard.press('ArrowRight');
  await lente.keyboard.press('Enter');
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#12AB34');
  await chiusa(app);

  ({ lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker')));
  await lente.mouse.move(155, 100, { steps: 3 });
  await lente.keyboard.press('Shift+ArrowRight');
  await lente.keyboard.press('Shift+ArrowRight');
  await lente.keyboard.press('Enter');
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#E05A2B');
});

test('Esc e il tasto destro rinunciano senza toccare gli appunti', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await scrivi(app, 'prima');
  let { lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'));
  await lente.mouse.move(100, 100, { steps: 3 });
  await lente.keyboard.press('Escape');
  await chiusa(app);

  ({ lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker')));
  await lente.mouse.click(100, 100, { button: 'right' });
  await chiusa(app);
  await new Promise((r) => setTimeout(r, 500));
  expect(await appunti(app)).toBe('prima');
});

test('dalla fila del tasto destro fa lo stesso della barra', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await altraApp(app);
  await mettiNellaBarra(app, ['colorPicker'], 'fila:pagina');
  await scrivi(app, 'prima');
  await page.mouse.click(400, 300, { button: 'right' });
  const menu = menuDi(page);
  const { lente } = await lenteAperta(app, () => menu.locator('.sn-menu-row [data-sn-icon-id="colorPicker"]').click());
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  await lente.mouse.click(200, 120);
  await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#E05A2B');
});

test('sulla nuova scheda il contagocce si apre e copia un colore', async ({ app }) => {
  await home(app);
  await scrivi(app, 'prima');
  const { lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'));
  await lente.mouse.click(30, 30);
  await expect.poll(() => appunti(app), { timeout: 8000 }).toMatch(/^#[0-9A-F]{6}$/);
  await chiusa(app);
});

test('senza il permesso del Mac prende dalla pagina e dice perché', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(() => globalThis.SN_CONTAGOCCE._perProve.usaSistema({
    piattaforma: () => 'darwin', permessoMac: () => 'denied', apriPannello: async () => {},
  }));
  try {
    await scrivi(app, 'prima');
    const { lente } = await lenteAperta(app, () => premiNellaBarra(app, 'colorPicker'));
    // La finestra copre solo la pagina: i suoi punti sono quelli della pagina.
    const vista = await lente.evaluate(() => [innerWidth, innerHeight]);
    expect(vista).toEqual(await page.evaluate(() => [innerWidth, innerHeight]));
    await lente.mouse.click(100, 120);
    await expect.poll(() => appunti(app), { timeout: 8000 }).toBe('#12AB34');
    await chiusa(app);
    const avvisi = () => nelMondoDiFilo(app, page, () => globalThis.SN_FILO_UI._test.trovaTutti('.sn-toast').map((t) => t.textContent).join(' | '));
    await expect.poll(avvisi, { timeout: 8000 }).toContain('Registrazione schermo');
  } finally {
    await app.evaluate(() => { globalThis.SN_CONTAGOCCE._perProve.usaSistema(null); globalThis.SN_CONTAGOCCE._perProve.azzera(); });
  }
});
