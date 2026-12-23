// Verifica #2097, giro 5: esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { aspettaGriglia, scegli, vociDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g5');
mkdirSync(SHOTS, { recursive: true });
const pagina = (titolo, bg = '#fff', extra = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:80px 40px;font:16px sans-serif;height:1400px;background:${bg}"><h1>${titolo}</h1>${extra}</body></html>`;
const foto = (nome) => { try { execFileSync('scrot', ['-o', join(SHOTS, nome + '.png')]); } catch (e) { console.log('scrot', e.message); } };
const stato = (app, inc = false) => app.evaluate(({ BrowserWindow }, inc) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === inc);
  if (!w) return null;
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const f = tm.filaSchermoIntero;
  return { fs: !!tm.contentFullscreen, vis: tm.schedeInAlto.visibili, pagina: t && t.view.getBounds(), url: t && t.url,
    fila: f && f.mostrata() ? f.vista.getBounds() : null, ids: tm.tabs.map((x) => x.id), activeId: tm.activeId, fin: w.getContentSize() };
}, inc);
const fs = (app, on, inc = false) => app.evaluate(({ BrowserWindow }, [v, inc]) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !!w._filoIncognito === inc)._filoTabs.setContentFullscreen(v);
}, [on, inc]);
const vista = async (app, n = 0) => {
  let p = null;
  await expect.poll(() => { p = app.windows().filter((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } })[n]; return !!p; }).toBe(true);
  return p;
};
// La spinta sul bordo, poi il puntatore passa davvero nella fila.
const scendi = async (app, page, inc = false) => {
  for (let i = 0; i < 12; i++) {
    if ((await stato(app, inc)).fila) break;
    await page.mouse.move(400, 300);
    await page.waitForTimeout(100);
    await page.mouse.move(400 + i, 0);
    for (let k = 0; k < 10 && !(await stato(app, inc)).fila; k++) await page.waitForTimeout(100);
    if (!(await stato(app, inc)).fila) console.log('spinta a vuoto', i, JSON.stringify(await stato(app, inc)));
  }
  const f = await vista(app);
  await f.mouse.move(700, 20);
  await f.mouse.move(705, 20);
  expect((await stato(app, inc)).fila).not.toBeNull();
  return f;
};
const fumetti = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.isVisible() && !w._filoTabs) out.push([w.webContents.getURL().slice(0, 60), w.getBounds(), (await w.webContents.executeJavaScript('document.body.innerText')).slice(0, 80)]);
  return out;
});

test('fumetti nella fila', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('Una'));
  await shell.locator('#tab-new').hover(); await shell.waitForTimeout(900);
  console.log('shell', JSON.stringify(await fumetti(app)));
  await shell.mouse.move(400, 60);
  await fs(app, true); await page.waitForTimeout(900);
  const fila = await scendi(app, page);
  await fila.locator('#esci').hover(); await fila.waitForTimeout(900);
  console.log('esci', JSON.stringify(await fumetti(app)));
  await fila.locator('#nuova').hover(); await fila.waitForTimeout(900);
  console.log('nuova', JSON.stringify(await fumetti(app)));
  await fila.locator('.tab.active .close').hover(); await fila.waitForTimeout(900);
  console.log('close', JSON.stringify(await fumetti(app)));
  await fila.locator('.tab.active .title').hover(); await fila.waitForTimeout(900);
  console.log('titolo corto', JSON.stringify(await fumetti(app)));
});

test('scuro, + in fretta, chiudi tutte', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await testServer.openReady(openTab, pagina('Una pagina qualunque', '#223'));
  const page = await testServer.openReady(openTab, pagina('Seconda pagina'));
  await fs(app, true); await page.waitForTimeout(900);
  const fila = await scendi(app, page);
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  await fila.waitForTimeout(800);
  foto('5-fs-scuro');
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
  const n = (await stato(app)).ids.length;
  for (let i = 0; i < 5; i++) await fila.locator('#nuova').click();
  await expect.poll(async () => (await stato(app)).ids.length).toBe(n + 5);
  await fila.waitForTimeout(800);
  foto('6-fs-piu');
  for (let i = 0; i < n + 5 - 1; i++) {
    const c = (await stato(app)).ids.length;
    await fila.locator('.tab.active .close').click();
    await expect.poll(async () => (await stato(app)).ids.length).toBe(c - 1);
  }
  console.log('una sola', JSON.stringify(await stato(app)));
  await fila.locator('.tab .close').click();
  await new Promise((r) => setTimeout(r, 2500));
  console.log('dopo ultima', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).map((w) => [w._filoTabs.tabs.length, w._filoTabs.contentFullscreen, w._filoTabs.tabs[0] && w._filoTabs.tabs[0].url]))));
  foto('7-fs-ultima');
});

test('menu dal tasto destro a schermo intero: duplica, barra, domanda del sito, uscita del puntatore', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, pagina('Mic', '#fff', '<button id=b style="margin-top:100px" onclick="navigator.geolocation.getCurrentPosition(()=>{},()=>{})">pos</button>'));
  await fs(app, true); await page.waitForTimeout(900);
  let fila = await scendi(app, page);
  await fila.locator('.tab.active').click({ button: 'right' });
  await aspettaGriglia(app, ['Duplica']);
  await scegli(app, 'Duplica');
  await expect.poll(async () => (await stato(app)).ids.length).toBe(3);
  await fila.waitForTimeout(1500);
  console.log('dopo duplica', JSON.stringify(await stato(app)), await fila.locator('.tab').count());
  const att0 = app.windows().filter((w) => { try { return w.url() === page.url(); } catch { return false; } }).pop();
  await scendi(app, att0);
  const box = await fila.locator('.vuoto').boundingBox();
  await fila.mouse.click(box.x + 60, box.y + 20, { button: 'right' });
  await aspettaGriglia(app, ['Barra laterale']);
  await scegli(app, 'Barra laterale');
  await fila.waitForTimeout(1200);
  foto('9-fs-barra');
  console.log('con barra', JSON.stringify(await stato(app)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.barra.chiudi(); });
  const att = app.windows().filter((w) => { try { return w.url() === page.url(); } catch { return false; } }).pop();
  await att.mouse.move(400, 300);
  await att.waitForTimeout(1200);
  console.log('risalita', JSON.stringify(await stato(app)));
  await att.locator('#b').click();
  await att.waitForTimeout(1500);
  foto('15-domanda-fs');
  console.log('domanda', JSON.stringify(await stato(app)));
  const riga = shell.locator('.permesso-riga');
  if (await riga.count()) {
    await riga.first().click({ button: 'right' });
    await shell.waitForTimeout(800);
    console.log('menu domanda', JSON.stringify(await vociDelMenu(app)));
    foto('16-domanda-menu');
  }
});
