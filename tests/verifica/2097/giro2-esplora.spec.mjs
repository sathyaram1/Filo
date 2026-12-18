// Esplorazione del giro 2 di #2097: schermo intero con un timer che suona, schermo pieno di un video, molte schede.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const pagina = (titolo) => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1>
  <button id="vai">pieno</button>
  <script>document.getElementById('vai').addEventListener('click', () => document.documentElement.requestFullscreen().catch(() => {}));</script></body></html>`;

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const f = tm.filaSchermoIntero;
  const viste = (w.contentView.children || []).map((v) => {
    let url = ''; try { url = v.webContents.getURL().slice(0, 80); } catch (_) {}
    let vis = true; try { vis = v.getVisible ? v.getVisible() : true; } catch (_) {}
    return { url, b: v.getBounds(), vis };
  }).filter((v) => v.vis && v.b.width > 0 && v.b.height > 0);
  return {
    schermoIntero: !!tm.contentFullscreen, pageFullscreen: !!tm.pageFullscreen,
    visibili: tm.schedeInAlto.visibili, pagina: t.view.getBounds(),
    fila: f && f.mostrata() ? f.vista.getBounds() : null, viste, finestra: w.getContentSize(),
  };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);
async function vistaDellaFila(app) {
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!p;
  }, { timeout: 8000 }).toBe(true);
  return p;
}

test('esplora: timer che suona a schermo intero, la fila scesa', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Suona'));
  await app.evaluate(async () => {
    const ora = Date.now();
    const fine = new Date(ora - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [
      { id: 't-pasta', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 600000).toISOString(), endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 600000 },
    ]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).pagina.y).toBe(0);
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  await expect.poll(async () => (await stato(app)).fila, { timeout: 5000 }).not.toBeNull();
  const fila = await vistaDellaFila(app);
  await fila.screenshot({ path: join(SHOTS, 'giro2-fila-suona.png') });
  const s = await stato(app);
  const testoFila = await fila.evaluate(() => document.body.innerText + ' | ' + [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(','));
  console.log('ESPLORA-SUONA', JSON.stringify({ viste: s.viste, testoFila }));
  // La carta nell'angolo: cosa offre il suo tasto destro?
  const angolo = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avvisi.html'); } catch (_) { return false; } });
  const carte = await angolo.evaluate(() => [...document.querySelectorAll('.shell-notif')].map((c) => {
    const b = c.getBoundingClientRect(); return { t: c.innerText.slice(0, 80), x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }));
  console.log('ESPLORA-ANGOLO', JSON.stringify(carte));
  if (carte.length) {
    await angolo.mouse.click(carte[0].x, carte[0].y, { button: 'right' });
    await page.waitForTimeout(1500);
    const menu = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch (_) { return false; } });
    const voci = menu ? await menu.evaluate(() => [...document.querySelectorAll('.cella, .item')].map((e) => e.getAttribute('aria-label') || e.textContent.trim())) : null;
    console.log('ESPLORA-ANGOLO-MENU', JSON.stringify(voci));
  }
});

test('esplora: schermo pieno chiesto da una pagina, puntatore in alto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Video'));
  await page.click('#vai');
  await expect.poll(async () => (await stato(app)).pageFullscreen, { timeout: 8000 }).toBe(true);
  const prima = await stato(app);
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  await page.waitForTimeout(1500);
  const dopo = await stato(app);
  console.log('ESPLORA-PIENO', JSON.stringify({ prima: prima.pagina, dopo: dopo.pagina, fila: dopo.fila, visibili: dopo.visibili }));
  expect(dopo.pagina).toEqual(prima.pagina);
});

test('esplora: trenta schede a schermo intero', async ({ app, openTab, testServer }) => {
  let page = null;
  for (let i = 0; i < 30; i++) page = await testServer.openReady(openTab, pagina(`Scheda numero ${i} con un titolo abbastanza lungo <b>x</b>`));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).pagina.y).toBe(0);
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  await expect.poll(async () => (await stato(app)).fila, { timeout: 5000 }).not.toBeNull();
  const fila = await vistaDellaFila(app);
  await fila.screenshot({ path: join(SHOTS, 'giro2-fila-trenta.png') });
  const m = await fila.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; };
    return { vw: innerWidth, attiva: r('.tab.active'), nuova: r('#nuova'), esci: r('#esci'), n: document.querySelectorAll('.tab').length };
  });
  console.log('ESPLORA-TRENTA', JSON.stringify(m));
  expect(m.attiva.r).toBeLessThanOrEqual(m.vw);
  expect(m.esci.r).toBeLessThanOrEqual(m.vw);
});
