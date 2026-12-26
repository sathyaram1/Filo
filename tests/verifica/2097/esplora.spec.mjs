// Esplorazione del giro 9 coi gesti veri del sistema: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { clic, scrivi, trascina, finestraASchermo } from '../../helpers/gestiVeri.mjs';
import { aspettaGriglia, scegli } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const MUOVI = '/tmp/claude-0/-home-user-Filo/5b7a48b0-f70a-57f8-a7a0-65fa215e283e/scratchpad/muovi.py';
const muovi = (...p) => execFileSync('python3', ['-I', MUOVI, ...p.map(String)], { env: process.env });
const foto = (nome) => { try { execFileSync('import', ['-window', 'root', join(SHOTS, nome)], { env: process.env }); } catch (e) { console.log('foto no'); } };
const pagina = (titolo, corpo = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:80px 40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1><input id="i">${corpo}</body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const f = tm.filaSchermoIntero;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const fc = webContents.getFocusedWebContents();
  return JSON.stringify({ giu: !!(f && f.mostrata()), n: tm.tabs.length, attiva: t && t.title, intero: tm.contentFullscreen, page: tm.pageFullscreen,
    y: t && t.view && t.view.getBounds().y, fuoco: fc ? fc.getURL().slice(0, 60) : null, win: w.getBounds() });
});
async function intero(app, page) {
  await finestraASchermo(app);
  muovi(400, 400, 401, 401);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true); });
  await page.waitForTimeout(900);
}
async function giu(app, page) {
  muovi(500, 300, 500, 100, 500, 0, 501, 0);
  await page.waitForTimeout(900);
  let fila = null;
  await expect.poll(() => { fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } }); return !!fila; }).toBe(true);
  return fila;
}
const centro = async (l) => { const b = await l.boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };

test('v1 gesti veri: scende, clic, tastiera, +, X', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Due'));
  await intero(app, page);
  const fila = await giu(app, page);
  console.log('giu', await stato(app));
  const uno = await centro(fila.locator('.tab', { hasText: 'Uno' }));
  clic({ x: uno.x, y: 0 });
  await page.waitForTimeout(900);
  console.log('clic Uno al bordo', await stato(app));
  clic(await centro(fila.locator('.tab', { hasText: 'Due' })));
  await page.waitForTimeout(700);
  await page.locator('#i').focus();
  clic(uno); await page.waitForTimeout(500);
  clic(await centro(fila.locator('.tab', { hasText: 'Due' })));
  await page.waitForTimeout(500);
  scrivi('ciao');
  console.log('campo', await page.locator('#i').inputValue(), await stato(app));
  clic(await centro(fila.locator('#nuova')));
  await page.waitForTimeout(2500);
  scrivi('prova');
  const home = app.windows().filter((w) => w.url().startsWith('filo://newtab')).at(-1);
  await page.waitForTimeout(400);
  console.log('nuova', await stato(app), await home.evaluate(() => [document.activeElement.id, document.activeElement.value]));
  foto('v1-home.png');
  muovi(uno.x + 400, 20); await page.waitForTimeout(200);
  const nuova = await fila.locator('.tab.active .close').boundingBox();
  clic({ x: Math.round(nuova.x + 6), y: Math.round(nuova.y + 6) });
  await page.waitForTimeout(900);
  console.log('X', await stato(app));
  muovi(500, 60, 500, 200); await page.waitForTimeout(900);
  console.log('via', await stato(app));
});

test('v2 menu dalla fila coi gesti veri, Esc, barra, e domanda sotto la fila', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Due'));
  await intero(app, page);
  const fila = await giu(app, page);
  clic({ x: 800, y: 20 }, 50, 3);
  await aspettaGriglia(app, ['Barra laterale']);
  await page.waitForTimeout(700);
  console.log('menu aperto', await stato(app));
  await scegli(app, 'Barra laterale');
  await page.waitForTimeout(900);
  foto('v2-barra.png');
  console.log('barra', await stato(app));
  muovi(700, 500, 710, 500); await page.waitForTimeout(1500);
  console.log('dopo barra', await stato(app));
  await giu(app, page);
  clic({ x: 1262, y: 20 }, 50, 3);
  await aspettaGriglia(app, ['Esci da Filo']);
  await page.waitForTimeout(500);
  foto('v2-finestra.png');
  await scegli(app, 'Minimizza');
  await page.waitForTimeout(900);
  console.log('minimizzata', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).isMinimized()));
});

test('v3 suoneria a schermo intero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Due'));
  await intero(app, page);
  await app.evaluate(async () => {
    const fine = new Date(Date.now() + 1500).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 'a', label: 'Pasta', kind: 'timer', startedAt: new Date().toISOString(), endsAt: fine, paused: false, durataMs: 600000 }]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await page.waitForTimeout(9000);
  console.log('suona', await stato(app), await shell.locator('#ring-indicator').isVisible());
  foto('v3-suona.png');
  await giu(app, page);
  foto('v3-suona-giu.png');
  console.log('suona giu', await stato(app));
});

test('v4 scuro, tante schede, nome, Ctrl+Tab; X in fretta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await app.evaluate(({ nativeTheme, BrowserWindow }, u) => { nativeTheme.themeSource = 'dark'; const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const a = tm.activeId; for (let i = 0; i < 20; i++) tm.openTab(`${u}?${i}`, { activate: false }); tm.activate(a); }, page.url());
  await intero(app, page);
  const fila = await giu(app, page);
  const pn = await centro(fila.locator('#nuova'));
  muovi(pn.x - 5, 20, pn.x, 20, pn.x, 18); await page.waitForTimeout(1200);
  foto('v4-scuro-nome.png');
  await page.waitForTimeout(2000);
  const x = await fila.locator('.tab .close').nth(3).boundingBox();
  console.log('prima', await stato(app));
  for (let i = 0; i < 5; i++) clic({ x: Math.round(x.x + x.width / 2), y: Math.round(x.y + x.height / 2) }, 30);
  await page.waitForTimeout(700);
  console.log('cinque X', await stato(app));
});

test('v5 un collegamento trascinato su una scheda e sul vuoto a schermo intero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const altra = testServer.html(pagina('Arrivata'));
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Due', `<p><a id="l" href="${altra}">un collegamento da trascinare</a></p>`));
  await intero(app, page);
  const l = await centro(page.locator('#l'));
  trascina(l, { x: 700, y: 0 }, { x: 702, y: 0 }, { x: 703, y: 0 }, { x: 800, y: 18 });
  await page.waitForTimeout(1500);
  console.log('trascinato', await stato(app));
  foto('v5.png');
});
