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
  return { fila: f && f.mostrata() ? f.vista.getBounds() : null, activeId: tm.activeId, ids: tm.tabs.map((x) => x.id) };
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
const molte = (app, url, n) => app.evaluate(({ BrowserWindow }, { url, n }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const a = tm.activeId;
  for (let i = 0; i < n; i++) tm.openTab(url + '?n=' + i, { activate: false });
  tm.activate(a);
}, { url, n });
// Il centro della X della i-esima scheda, letto in un colpo solo.
const xDi = (p, i) => p.evaluate((i) => { const c = document.querySelectorAll('.tab .close')[i]; if (!c) return null; const r = c.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }, i);
async function premi(p, b, ms) {
  await p.mouse.move(b.x, b.y);
  await p.waitForTimeout(60);
  await p.mouse.down();
  await p.waitForTimeout(ms);
  await p.mouse.up();
}

test('foto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  await openTab('filo://preferences/preferences.html');
  const page = await testServer.openReady(openTab, pagina('Una pagina molto lunga che non ci sta di sicuro nella sua linguetta di sempre'));
  foto('g4-prima.png');
  await schermoIntero(app, true);
  await page.waitForTimeout(1500);
  await scendi(app, page);
  const f = await vista(app);
  await f.waitForTimeout(500);
  foto('g4-fila-chiaro.png');
  await f.locator('#nuova').hover();
  await f.waitForTimeout(900);
  foto('g4-fila-hover.png');
  await page.mouse.move(400, 300);
  await expect.poll(async () => (await stato(app)).fila).toBeNull();
  await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); await globalThis.SN_STORAGE.setSettings({ ...s, theme: 'dark' }); });
  await scendi(app, page);
  await f.waitForTimeout(600);
  foto('g4-fila-scuro.png');
});

for (const dove of ['normale', 'intero']) {
  test(`X in fila: ${dove}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120000);
    const page = await testServer.openReady(openTab, pagina('Davanti'));
    await molte(app, page.url(), 14);
    await page.waitForTimeout(4000);
    let f = shell;
    if (dove === 'intero') { await schermoIntero(app, true); await page.waitForTimeout(1000); await scendi(app, page); f = await vista(app); await f.waitForTimeout(400); }
    // La stessa X, col puntatore fermo, come chi chiude cinque schede di fila.
    const b = await xDi(f, 6);
    let chiuse = 0;
    const xs = [];
    for (let i = 0; i < 6; i++) {
      const n = (await stato(app)).ids.length;
      xs.push((await xDi(f, 6) || {}).x);
      await premi(f, b, 80);
      await f.waitForTimeout(250);
      if ((await stato(app)).ids.length < n) chiuse += 1;
    }
    console.log(dove, 'puntatore a', b.x, 'X della scheda', JSON.stringify(xs), 'chiuse', chiuse, 'di 6', JSON.stringify(await stato(app)));
  });
  test(`X con titolo vivo: ${dove}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120000);
    await testServer.openReady(openTab, pagina('Viva', 'let n=0;setInterval(()=>{document.title="Viva "+(++n)},1000)'));
    const page = await testServer.openReady(openTab, pagina('Davanti'));
    await molte(app, page.url(), 14);
    await page.waitForTimeout(4000);
    let f = shell;
    if (dove === 'intero') { await schermoIntero(app, true); await page.waitForTimeout(1000); await scendi(app, page); f = await vista(app); await f.waitForTimeout(400); }
    let chiuse = 0;
    for (let i = 0; i < 12; i++) {
      const n = (await stato(app)).ids.length;
      await premi(f, await xDi(f, 3), 100);
      await f.waitForTimeout(337);
      if ((await stato(app)).ids.length < n) chiuse += 1;
    }
    console.log(dove, 'titolo vivo: chiuse', chiuse, 'di 12');
  });
  test(`rotella: ${dove}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(150000);
    const page = await testServer.openReady(openTab, pagina('Davanti'));
    await molte(app, page.url(), 40);
    await page.waitForTimeout(6000);
    const m = (p, s) => p.evaluate((q) => { const e = document.querySelector(q); return { sl: e.scrollLeft, sw: e.scrollWidth, cw: e.clientWidth }; }, s);
    let f = shell; let s = '#tabs';
    if (dove === 'intero') { await schermoIntero(app, true); await page.waitForTimeout(1000); await scendi(app, page); f = await vista(app); s = '#schede'; await f.waitForTimeout(400); }
    await f.mouse.move(300, 25);
    await f.mouse.wheel(0, 400);
    await f.waitForTimeout(400);
    console.log(dove, 'rotella', JSON.stringify(await m(f, s)));
    await f.evaluate((s) => { document.querySelector(s).scrollLeft = 300; }, s);
    console.log(dove, 'a mano', JSON.stringify(await m(f, s)));
    await page.evaluate(() => { document.title = 'Cambiata'; });
    await f.waitForTimeout(600);
    console.log(dove, 'dopo un titolo', JSON.stringify(await m(f, s)));
    foto(`g4-molte-${dove}.png`);
  });
}
