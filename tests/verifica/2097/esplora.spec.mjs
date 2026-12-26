// Esplorazione del giro 9: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { aspettaGriglia, aspettaMenu, vociDelMenu, scegli, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const pagina = (titolo, corpo = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:80px 40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1><input id="i">${corpo}</body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const f = tm.filaSchermoIntero;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const fc = webContents.getFocusedWebContents();
  return { giu: !!(f && f.mostrata()), n: tm.tabs.length, attiva: t && t.title, url: t && t.url, carica: tm.tabs.some((x) => x.loading), intero: tm.contentFullscreen, page: tm.pageFullscreen,
    b: t && t.view && t.view.getBounds(), fuoco: fc ? fc.getURL().slice(0, 60) : null, titoli: tm.tabs.map((x) => x.title) };
});
async function giu(app, page) {
  await expect.poll(async () => (await stato(app)).carica, { timeout: 30_000 }).toBe(false);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true); });
  await page.waitForTimeout(800);
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(500); }
    return (await stato(app)).giu;
  }, { timeout: 15_000 }).toBe(true);
  let fila = null;
  await expect.poll(() => { fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } }); return !!fila; }).toBe(true);
  await fila.waitForTimeout(400);
  return fila;
}
const tasti = (app, t) => app.evaluate(({ webContents }, t) => {
  const wc = webContents.getFocusedWebContents(); if (!wc) return 'nessuno';
  for (const ch of t) { wc.sendInputEvent({ type: 'keyDown', keyCode: ch }); wc.sendInputEvent({ type: 'char', keyCode: ch }); wc.sendInputEvent({ type: 'keyUp', keyCode: ch }); }
  return wc.getURL();
}, t);
const fotoFinestra = async (app, nome) => {
  // composizione vera dello schermo virtuale
  const { execFileSync } = await import('node:child_process');
  try { execFileSync('import', ['-window', 'root', join(SHOTS, nome)], { env: process.env }); return true; } catch (e) { console.log('foto no', e.message); return false; }
};

test('e1 tastiera, nuova scheda, scorciatoie', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('<b>Due</b> & un titolo lunghissimo '.repeat(8)));
  await page.locator('#i').click();
  const fila = await giu(app, page);
  console.log('prima', JSON.stringify(await stato(app)), 'inner', await page.evaluate(() => innerHeight));
  await fotoFinestra(app, 'e1-giu.png');
  await fila.locator('.tab', { hasText: 'Uno' }).click();
  await page.waitForTimeout(600);
  console.log('dopo clic Uno', JSON.stringify(await stato(app)));
  await fila.locator('.tab').last().click();
  await page.waitForTimeout(600);
  console.log('tasti a', await tasti(app, 'ciao'));
  console.log('campo', await page.locator('#i').inputValue(), JSON.stringify(await stato(app)));
  await fila.locator('#nuova').click();
  await page.waitForTimeout(2500);
  console.log('nuova', JSON.stringify(await stato(app)), await tasti(app, 'prova'));
  const home = app.windows().filter((w) => w.url().startsWith('filo://newtab')).at(-1);
  await page.waitForTimeout(500);
  console.log('composer', await home.evaluate(() => { const a = document.activeElement; return [a.tagName, a.id, a.value || a.textContent]; }));
  await fotoFinestra(app, 'e1-home.png');
  console.log('fine', JSON.stringify(await stato(app)));
});

test('e2 menu aperto dalla fila, Esc, duplica, foto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Due'));
  const fila = await giu(app, page);
  await fila.locator('.tab', { hasText: 'Uno' }).click({ button: 'right' });
  await aspettaGriglia(app, ['Duplica']);
  await page.waitForTimeout(500);
  await fotoFinestra(app, 'e2-menu.png');
  await scegli(app, 'Duplica');
  await page.waitForTimeout(1500);
  console.log('duplicata', JSON.stringify(await stato(app)));
  // vuoto della fila
  await fila.locator('.vuoto').click({ button: 'right' });
  await aspettaGriglia(app, ['Barra laterale']);
  await scegli(app, 'Barra laterale');
  await page.waitForTimeout(900);
  await fotoFinestra(app, 'e2-barra.png');
  console.log('barra', JSON.stringify(await stato(app)));
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.barra.chiudi && tm.barra.chiudi(); });
});

test('e3 rapide: su e giu, entra ed esce, video, X fino a vuoto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Due', '<div id="v" style="background:teal;height:200px">v</div><script>v.onclick=()=>v.requestFullscreen()</script>'));
  await giu(app, page);
  await app.evaluate(async ({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    for (let i = 0; i < 12; i++) { tm.setContentFullscreen(i % 2 === 1); await new Promise((r) => setTimeout(r, 40)); tm.schedeInAlto.mostra(); await new Promise((r) => setTimeout(r, 30)); tm.schedeInAlto.nascondi(); }
    tm.setContentFullscreen(false);
  });
  await page.waitForTimeout(1200);
  console.log('fuori', JSON.stringify(await stato(app)));
  const f = await giu(app, page);
  await page.mouse.move(300, 500); await page.mouse.move(301, 500);
  await page.waitForTimeout(900);
  console.log('risalita', JSON.stringify(await stato(app)));
  await page.locator('#v').click();
  await page.waitForTimeout(1200);
  await page.mouse.move(400, 0); await page.waitForTimeout(700);
  console.log('video', JSON.stringify(await stato(app)));
  await page.evaluate(() => document.exitFullscreen()); await page.waitForTimeout(900);
  const f2 = await giu(app, page);
  for (let i = 0; i < 4; i++) {
    const c = f2.locator('.tab .close').first();
    if (!(await c.count())) break;
    await c.click({ timeout: 3000 }).catch((e) => console.log('X no', e.message.split('\n')[0]));
    await shell.waitForTimeout(900);
    try { console.log('chiusa', i, JSON.stringify(await stato(app))); } catch (e) { console.log('finestra chiusa?', e.message.slice(0, 80)); break; }
  }
});

test('e4 ogni elemento visibile della shell ha un menu', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180_000);
  const page = await testServer.openReady(openTab, pagina('Due'));
  await app.evaluate(async () => {
    const fine = new Date(Date.now() - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 'a', label: 'Pasta', kind: 'timer', startedAt: fine, endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 600000 }]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  const punti = await shell.evaluate(() => [...document.querySelectorAll('header *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 3 && r.height > 3 && getComputedStyle(e).visibility !== 'hidden' && (e.id || /tab|btn|badge/.test(e.className?.baseVal ?? e.className)); })
    .map((e) => { const r = e.getBoundingClientRect(); return { n: e.id || String(e.className), x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }));
  for (const p of punti) {
    await shell.mouse.click(p.x, p.y, { button: 'right' });
    await shell.waitForTimeout(500);
    const g = await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')); return m ? m.webContents.executeJavaScript('[...document.querySelectorAll("button.item,.cella")].map((c)=>c.getAttribute("aria-label")||c.textContent.trim()).filter((v,i,a)=>a.indexOf(v)===i).join(" | ")') : null; });
    console.log(p.n, p.x, p.y, '=>', g);
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')); if (m) m.hide(); });
    await shell.waitForTimeout(200);
  }
  const fila = await giu(app, page);
  await page.waitForTimeout(500);
  await fotoFinestra(app, 'e4-suona-intero.png');
});

test('e5 tema scuro, tante schede, senza spazio', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await app.evaluate(({ nativeTheme, BrowserWindow }, u) => { nativeTheme.themeSource = 'dark'; const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const a = tm.activeId; for (let i = 0; i < 25; i++) tm.openTab(`${u}?${i}`, { activate: false }); tm.activate(a); }, page.url());
  const fila = await giu(app, page);
  await fila.waitForTimeout(500);
  await fotoFinestra(app, 'e5-scuro.png');
  await fila.locator('#nuova').hover(); await fila.waitForTimeout(900);
  await fotoFinestra(app, 'e5-nome.png');
  // Ctrl+Tab con la fila giù
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.at(-1).id); });
  await fila.waitForTimeout(700);
  console.log('attiva in vista', await fila.evaluate(() => { const r = document.querySelector('.tab.active').getBoundingClientRect(); return [r.left, r.right, innerWidth]; }));
});
