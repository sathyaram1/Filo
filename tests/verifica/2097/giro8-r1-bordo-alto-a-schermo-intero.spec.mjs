// #2097, giro 8 (riallineamento) — a schermo intero il bordo alto dello schermo sopra una scheda e sopra il «+» è loro:
// main lo dà alla fila di sempre (#2382.1, #2382.4), la fila scesa sopra la pagina deve fare lo stesso.

import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (t) => `<!doctype html><title>${t}</title><body style="margin:0;height:1400px"><h1>${t}</h1>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const f = tm.filaSchermoIntero;
  return { giu: !!(f && f.mostrata()), attiva: tm.activeId, quante: tm.tabs.length, carica: tm.tabs.some((t) => t.loading) };
});

async function filaScesa(app, page) {
  await expect.poll(async () => (await stato(app)).carica, { timeout: 30_000 }).toBe(false);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.isFullScreen = () => true;
    w.emit('enter-full-screen');
    w._filoTabs.setContentFullscreen(true);
  });
  await page.waitForTimeout(800);
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(500); }
    return (await stato(app)).giu;
  }, { timeout: 15_000, message: 'la fila non è scesa' }).toBe(true);
  let fila = null;
  await expect.poll(() => {
    fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!fila;
  }, { timeout: 8000 }).toBe(true);
  await expect(fila.locator('.tab')).toHaveCount((await stato(app)).quante);
  await fila.waitForTimeout(400);
  return fila;
}

test('r1 a schermo intero il clic sul primo pixel in alto sopra una scheda la attiva', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, pagina('Dietro'));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  const fila = await filaScesa(app, page);
  const prima = (await stato(app)).attiva;
  const b = await fila.locator('.tab', { hasText: 'Dietro' }).boundingBox();
  await fila.mouse.click(b.x + b.width / 3, 1);
  await expect.poll(async () => (await stato(app)).attiva, { timeout: 3000, message: 'il clic sul bordo alto non ha preso la scheda' }).not.toBe(prima);
});

test('r1 a schermo intero il clic sul primo pixel in alto sopra il «+» apre una scheda', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  const fila = await filaScesa(app, page);
  const n = (await stato(app)).quante;
  const b = await fila.locator('#nuova').boundingBox();
  await fila.mouse.click(b.x + b.width / 2, 1);
  await expect.poll(async () => (await stato(app)).quante, { timeout: 3000, message: 'il clic sul bordo alto non ha aperto la scheda' }).toBe(n + 1);
});

test('r1 a schermo intero il clic nel mezzo del «+» apre una scheda: la prova arriva davvero alla fila', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  const fila = await filaScesa(app, page);
  const n = (await stato(app)).quante;
  await fila.locator('#nuova').click();
  await expect.poll(async () => (await stato(app)).quante, { timeout: 3000 }).toBe(n + 1);
});
