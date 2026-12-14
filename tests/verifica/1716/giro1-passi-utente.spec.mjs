// Verifica #1716 giro 1: la richiesta rifatta coi passi dell'utente (menu del tasto destro di serie, azioni vere).

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, scrivi, nelMondoDiFilo } from '../../helpers/riquadri.mjs';

const DIALOGO = `<!doctype html><html><body style="margin:0;height:100vh;font-family:sans-serif">
  <p>Pagina sotto il dialogo</p>
  <dialog id="d" style="width:560px;height:380px"><p id="dp" style="font-size:22px">Testo dentro il dialogo del sito</p></dialog>
  <script>document.getElementById('d').showModal();</script>
</body></html>`;

const PIENO = `<!doctype html><html><body style="margin:0;font-family:sans-serif">
  <div id="stage" style="width:480px;height:320px;background:#000;color:#fff">
    <p id="sp" style="font-size:22px;margin:0;padding:40px">Il lettore del sito</p>
    <video width="320" height="120" style="background:#111"></video>
  </div>
</body></html>`;

async function schermoIntero(app, page) {
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const tab = tm.tabs.find((t) => t.view.webContents.getURL() === u);
    tab.view.webContents.executeJavaScript('document.getElementById("stage").requestFullscreen().catch(()=>{}); true', true);
  }, page.url());
  await page.waitForFunction(() => document.fullscreenElement && document.fullscreenElement.id === 'stage', null, { timeout: 8000 });
}

async function qrInVista(app, page) {
  await expect.poll(async () => (await statoDi(app, page, '.sn-qr-card img'))?.visibile ?? false, { timeout: 8000 }).toBe(true);
  return nelMondoDiFilo(app, page, () => {
    const T = globalThis.SN_FILO_UI._test;
    const img = T.trova('.sn-qr-card img');
    const r = img.getBoundingClientRect();
    const el = T.daPunto(r.left + r.width / 2, r.top + r.height / 2);
    return !!el && (el === img || img.contains(el));
  });
}

test('dialogo modale: «Chiedi a Filo» dal tasto destro apre l\'Aiuto e ci si scrive', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DIALOGO);
  await page.locator('#dp').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8000 });
  await menu.scegli('Chiedi a Filo');
  await expect.poll(async () => (await statoDi(app, page, '.sn-sidebar-input textarea'))?.visibile ?? false, { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(400);
  await scrivi(app, page, '.sn-sidebar-input textarea', 'ciao filo');
  await expect.poll(async () => (await statoDi(app, page, '.sn-sidebar-input textarea'))?.valore ?? '', { timeout: 4000 }).toContain('ciao filo');
});

test('dialogo modale: «QR code della pagina» dal tasto destro si apre davanti al dialogo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, DIALOGO);
  await page.locator('#dp').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8000 });
  await menu.scegli('QR code della pagina');
  expect(await qrInVista(app, page), 'il QR sta dietro il dialogo').toBe(true);
});

test('schermo intero: «QR code della pagina» dal tasto destro si vede sopra il lettore', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PIENO);
  await schermoIntero(app, page);
  await page.locator('#sp').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8000 });
  await menu.scegli('QR code della pagina');
  expect(await qrInVista(app, page), 'il QR sta sotto lo schermo intero').toBe(true);
});

test('schermo intero: feedback scritto, poi esci dallo schermo intero: il testo resta e il riquadro si vede', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PIENO);
  await schermoIntero(app, page);
  await page.locator('#sp').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8000 });
  await menu.scegli('Invia feedback');
  await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.visibile ?? false, { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(400);
  await scrivi(app, page, '.sn-fb-text', 'ciao filo');
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 8000 });
  await page.waitForTimeout(500);
  const s = await statoDi(app, page, '.sn-fb-text');
  expect(s && s.visibile, 'il riquadro è sparito uscendo dallo schermo intero').toBe(true);
  expect(s.valore).toContain('ciao filo');
});

test('sei «Copia URL» di fila dal tasto destro: quattro avvisi e «+2», e il primo si ritrova', async ({ app, shell, openTab, testServer }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { notifications: { durationSec: 0 } } }));
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.durationSec)).toBe(0);
  const link = (i) => `<p><a id="l${i}" href="${testServer.origin}/pagina-${i}" style="font-size:18px">collegamento ${i}</a></p>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:20px;font-family:sans-serif">${[1, 2, 3, 4, 5, 6].map(link).join('')}</body></html>`);
  for (let i = 1; i <= 6; i++) {
    await page.locator(`#l${i}`).click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    await menu.scegli('Copia URL');
    await expect(menu.principale).toBeHidden({ timeout: 4000 });
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain(`/pagina-${i}`);
  }
  const visibili = page.locator('.sn-toasts > .sn-toast:visible');
  await expect(visibili).toHaveCount(4);
  const piu = page.locator('.sn-toasts-testa button[data-pila="altre"]');
  await expect(piu).toHaveText('+2 avvisi');
  await piu.click();
  await expect(visibili).toHaveCount(6);
  await expect(page.locator('.sn-toasts-testa button[data-pila="riduci"]')).toBeVisible();
  await page.locator('.sn-toasts-testa button[data-pila="tutti"]').click();
  await expect(page.locator('.sn-toast')).toHaveCount(0, { timeout: 3000 });
});
