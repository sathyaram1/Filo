// Verifica #2097, giro 5: il nome del quadrato in fondo alla fila a schermo intero sta dentro lo schermo.
import { test, expect } from '../../fixtures/electron.mjs';

const conTab = `BrowserWindow.getAllWindows().find((w) => w._filoTabs)`;
const nelMain = (app, corpo) => app.evaluate(new Function('e', `const { BrowserWindow } = e; const w = ${conTab}; const tm = w._filoTabs; ${corpo}`));

test('r1 il nome «Esci da schermo intero» si legge per intero', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Una</title><h1>Una</h1>');
  await nelMain(app, 'tm.setContentFullscreen(true);');
  let fila = null;
  await expect.poll(() => {
    fila = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } });
    return !!fila;
  }).toBe(true);
  await expect.poll(() => nelMain(app, 'tm.schedeInAlto.mostra(); return !!tm.filaSchermoIntero.mostrata();')).toBe(true);
  await fila.waitForTimeout(500);
  await nelMain(app, 'tm.schedeInAlto.mostra();');
  await fila.locator('#esci').hover();

  // Il fumetto è una finestra a sé: quanto esce dal bordo destro di quella di Filo.
  const misura = () => app.evaluate(async ({ BrowserWindow }) => {
    const madre = BrowserWindow.getAllWindows().find((w) => w._filoTabs).getContentBounds();
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed() || !w.webContents.getURL().endsWith('/fumetto.html')) continue;
      const testo = await w.webContents.executeJavaScript('document.body.innerText.trim()');
      const b = w.getBounds();
      if (testo && b.width < 300) return { testo, fuori: b.x + b.width - (madre.x + madre.width) };
    }
    return null;
  });
  await expect.poll(misura).not.toBeNull();
  const m = await misura();
  expect(m.testo).toMatch(/schermo intero/i);
  expect(m.fuori, 'pixel del nome oltre il bordo destro').toBeLessThanOrEqual(0);
});
