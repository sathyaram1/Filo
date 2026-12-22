import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const pagina = (titolo, js = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px;background:#cde"><h1>${titolo}</h1><script>${js}</script></body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const f = tm.filaSchermoIntero;
  return { fila: f && f.mostrata() ? f.vista.getBounds() : null, activeId: tm.activeId, ids: tm.tabs.map((x) => x.id), y: tm.tabs.find((x) => x.id === tm.activeId).view.getBounds() };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);
async function vista(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } }); return !!p; }, { timeout: 8000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}
async function scendi(app, page) {
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  await expect.poll(async () => (await stato(app)).fila, { timeout: 5000 }).not.toBeNull();
}
const foto = (n) => { try { execFileSync('scrot', ['-o', join(SHOTS, n)]); } catch (e) { console.log('scrot', String(e.message).slice(0, 200)); } };

test('nomi delle schede e foto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  await openTab('filo://preferences/preferences.html');
  await openTab('filo://editor/editor.html').catch((e) => console.log('ed', e.message));
  const page = await testServer.openReady(openTab, pagina('Una pagina <b>col titolo</b> 🎉 molto lungo che non ci sta di sicuro nella sua linguetta'));
  console.log('SHELL', JSON.stringify(await shell.locator('.tab .title').allTextContents()));
  foto('g4-prima.png');
  await schermoIntero(app, true);
  await scendi(app, page);
  const f = await vista(app);
  await f.waitForTimeout(500);
  console.log('FILA', JSON.stringify(await f.locator('.tab .title').allTextContents()));
  foto('g4-fila-chiaro.png');
  await f.screenshot({ path: join(SHOTS, 'g4-fila-vista.png') });
  await f.locator('#nuova').hover();
  await f.waitForTimeout(900);
  foto('g4-fila-hover.png');
  await page.mouse.move(400, 300);
  await expect.poll(async () => (await stato(app)).fila).toBeNull();
  await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); await globalThis.SN_STORAGE.setSettings({ ...s, theme: 'dark' }); });
  await scendi(app, page);
  await f.waitForTimeout(600);
  foto('g4-fila-scuro.png');
  await f.screenshot({ path: join(SHOTS, 'g4-fila-vista-scuro.png') });
});

test('X lenta con una pagina che aggiorna il titolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90000);
  const viva = await testServer.openReady(openTab, pagina('Viva', 'let n=0;setInterval(()=>{document.title="Viva "+(++n)},300)'));
  const page = await testServer.openReady(openTab, pagina('Ferma'));
  await schermoIntero(app, true);
  await scendi(app, page);
  const f = await vista(app);
  let persi = 0;
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    for (let i = 0; i < 9; i++) tm.openTab('data:text/html,<title>N' + i + '</title>');
  });
  await f.waitForTimeout(3000);
  for (let i = 0; i < 8; i++) {
    const n = (await stato(app)).ids.length;
    const b = await f.evaluate(() => { const r = document.querySelector('.tab.active .close').getBoundingClientRect(); return { x: r.x, y: r.y }; });
    console.log('x', JSON.stringify(b));
    await f.mouse.move(b.x + 9, b.y + 9);
    await f.mouse.down();
    await f.waitForTimeout(120);
    await f.mouse.up();
    await f.waitForTimeout(600);
    if ((await stato(app)).ids.length === n) persi += 1;
  }
  console.log('X persi', persi, await viva.title());
});

test('rotella con molte schede e ritorno', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const a = tm.activeId;
    for (let i = 0; i < 40; i++) tm.openTab('data:text/html,<title>N' + i + '</title>');
    tm.activate(a);
  });
  await page.waitForTimeout(3000);
  const m = (p, s) => p.evaluate((q) => { const e = document.querySelector(q); return { sl: e.scrollLeft, sw: e.scrollWidth, cw: e.clientWidth }; }, s);
  await shell.mouse.move(300, 25);
  await shell.mouse.wheel(0, 400);
  await shell.waitForTimeout(400);
  console.log('shell', JSON.stringify(await m(shell, '#tabs')));
  await schermoIntero(app, true);
  await scendi(app, page);
  const f = await vista(app);
  await f.mouse.move(300, 25);
  await f.mouse.wheel(0, 400);
  await f.waitForTimeout(400);
  console.log('fila rotella', JSON.stringify(await m(f, '#schede')));
  await f.evaluate(() => { document.querySelector('#schede').scrollLeft = 300; });
  console.log('fila a mano', JSON.stringify(await m(f, '#schede')));
  await page.evaluate(() => { document.title = 'Cambiata'; });
  await f.waitForTimeout(600);
  console.log('fila dopo un titolo', JSON.stringify(await m(f, '#schede')));
  foto('g4-fila-molte.png');
});
