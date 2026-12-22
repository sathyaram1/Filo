// Verifica #2097, giro 4, rilievo 1: la fila scesa a schermo intero si comporta come quella di sempre. La X chiude anche
// mentre un'altra scheda si aggiorna, più X di fila cadono nello stesso punto, la rotella scorre, i nomi sono gli stessi.

import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (titolo, js = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1><script>${js}</script></body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const f = tm.filaSchermoIntero;
  return { giu: !!(f && f.mostrata()), ids: tm.tabs.map((x) => x.id), carica: tm.tabs.some((t) => t.loading) };
});
const altre = (app, url, n) => app.evaluate(({ BrowserWindow }, { url, n }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const a = tm.activeId;
  for (let i = 0; i < n; i++) tm.openTab(`${url}?n=${i}`, { activate: false });
  tm.activate(a);
}, { url, n });

// Schermo intero, puntatore contro il bordo alto: torna la vista della fila scesa.
async function filaScesa(app, page) {
  await expect.poll(async () => (await stato(app)).carica, { timeout: 20_000 }).toBe(false);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true);
  });
  await page.waitForTimeout(1000);
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(500); }
    return (await stato(app)).giu;
  }, { timeout: 15_000, message: 'la fila non è scesa' }).toBe(true);
  let fila = null;
  await expect.poll(() => {
    fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!fila;
  }, { timeout: 8000 }).toBe(true);
  await fila.waitForTimeout(400);
  return fila;
}
// Il centro della X della i-esima scheda, letto in un colpo solo: un aggiornamento può rifare i nodi fra due letture.
const croce = (p, i) => p.evaluate((i) => {
  const r = document.querySelectorAll('.tab .close')[i].getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
}, i);
async function premi(p, b) {
  await p.mouse.move(b.x, b.y);
  await p.waitForTimeout(60);
  await p.mouse.down();
  await p.waitForTimeout(100);
  await p.mouse.up();
}

test('r1 la X chiude la scheda anche se durante il clic un\'altra scheda cambia titolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const viva = await testServer.openReady(openTab, pagina('Viva'));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 2);
  const fila = await filaScesa(app, page);
  const n = (await stato(app)).ids.length;
  const b = await croce(fila, n - 1);
  await fila.mouse.move(b.x, b.y);
  await fila.waitForTimeout(100);
  await fila.mouse.down();
  await viva.evaluate(() => { document.title = 'Viva (1)'; });
  await fila.waitForTimeout(300);
  await fila.mouse.up();
  await expect.poll(async () => (await stato(app)).ids.length, { timeout: 4000, message: 'la X premuta non ha chiuso niente' }).toBe(n - 1);
});

test('r1 chiudere più schede di fila: la X della prossima cade sotto il puntatore fermo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 14);
  const fila = await filaScesa(app, page);
  const n = (await stato(app)).ids.length;
  const b = await croce(fila, 6);
  for (let i = 0; i < 4; i++) { await premi(fila, b); await fila.waitForTimeout(500); }
  expect((await stato(app)).ids.length, 'quattro clic nello stesso punto chiudono quattro schede, come nella fila di sempre').toBe(n - 4);
});

test('r1 la rotella scorre la fila quando le schede non ci stanno, e un titolo che cambia non la riporta indietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 40);
  const fila = await filaScesa(app, page);
  const scorsa = () => fila.evaluate(() => document.querySelector('#schede').scrollLeft);
  await fila.mouse.move(300, 25);
  await fila.mouse.wheel(0, 400);
  await expect.poll(scorsa, { timeout: 3000, message: 'la rotella non scorre le schede' }).toBeGreaterThan(100);
  const a = await scorsa();
  await page.evaluate(() => { document.title = 'Cambiata'; });
  await fila.waitForTimeout(600);
  expect(await scorsa(), 'la fila resta dove l\'utente l\'ha portata').toBe(a);
});

test('r1 le pagine di Filo hanno nella fila a schermo intero lo stesso nome della fila di sempre', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab('filo://preferences/preferences.html');
  const page = await testServer.openReady(openTab, pagina('Una pagina'));
  const nomi = await shell.locator('.tab .title').allTextContents();
  const fila = await filaScesa(app, page);
  expect(await fila.locator('.tab .title').allTextContents()).toEqual(nomi);
});
