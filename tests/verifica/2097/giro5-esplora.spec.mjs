// Verifica #2097, giro 5: esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { aspettaGriglia, scegli, vociDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g5');
mkdirSync(SHOTS, { recursive: true });
const pagina = (titolo, bg = '#fff') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:80px 40px;font:16px sans-serif;height:1400px;background:${bg}"><h1>${titolo}</h1></body></html>`;
const foto = (nome) => { try { execFileSync('scrot', ['-o', join(SHOTS, nome + '.png')]); } catch (e) { console.log('scrot', e.message); } };
const stato = (app, inc = false) => app.evaluate(({ BrowserWindow }, inc) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === inc);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const f = tm.filaSchermoIntero;
  return { fs: !!tm.contentFullscreen, vis: tm.schedeInAlto.visibili, pagina: t && t.view.getBounds(), url: t && t.url,
    fila: f && f.mostrata() ? f.vista.getBounds() : null, ids: tm.tabs.map((x) => x.id), activeId: tm.activeId, fin: w.getContentSize() };
}, inc);
const fs = (app, on, inc = false) => app.evaluate(({ BrowserWindow }, [v, inc]) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !!w._filoIncognito === inc)._filoTabs.setContentFullscreen(v);
}, [on, inc]);
const scendi = async (app, page, inc = false) => {
  await expect.poll(async () => {
    if ((await stato(app, inc)).fila) return true;
    await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(500);
    return !!(await stato(app, inc)).fila;
  }, { timeout: 12000 }).toBe(true);
};
const vista = async (app, n = 0) => {
  let p = null;
  await expect.poll(() => { p = app.windows().filter((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } })[n]; return !!p; }).toBe(true);
  return p;
};
const chiudiMenu = async (app) => {
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) if (w.isVisible() && w.webContents.getURL().startsWith('data:text/html')) w.webContents.executeJavaScript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  });
};

test('foto: fila di sempre e fila a schermo intero, chiaro e scuro; ultima scheda; +', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150000);
  await testServer.openReady(openTab, pagina('Una pagina qualunque', '#223'));
  const page = await testServer.openReady(openTab, pagina('Seconda pagina con un titolo piuttosto lungo da leggere'));
  await page.waitForTimeout(800);
  foto('1-normale');
  await shell.screenshot({ path: join(SHOTS, '1-shell.png') });
  await fs(app, true);
  await page.waitForTimeout(1200);
  foto('2-fs-senza');
  await scendi(app, page);
  const fila = await vista(app);
  await fila.waitForTimeout(600);
  foto('3-fs-fila');
  await fila.screenshot({ path: join(SHOTS, '3-vista.png') });
  console.log('normale', JSON.stringify(await shell.evaluate(() => [...document.querySelectorAll('.tab')].map((e) => [e.innerText, Math.round(e.getBoundingClientRect().width), e.getBoundingClientRect().height, e.getBoundingClientRect().top]))));
  console.log('fs', JSON.stringify(await fila.evaluate(() => [...document.querySelectorAll('.tab')].map((e) => [e.innerText, Math.round(e.getBoundingClientRect().width), e.getBoundingClientRect().height, e.getBoundingClientRect().top]))));
  // tasto destro sulla scheda: dove si apre il menu
  await fila.locator('.tab.active').click({ button: 'right' });
  await aspettaGriglia(app, ['Duplica']);
  await fila.waitForTimeout(500);
  foto('4-fs-menu-scheda');
  await chiudiMenu(app);
  await fila.waitForTimeout(400);
  await scendi(app, page);
  // dark
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  await fila.waitForTimeout(600);
  foto('5-fs-scuro');
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
  // + molte volte in fretta
  const n = (await stato(app)).ids.length;
  for (let i = 0; i < 5; i++) await fila.locator('#nuova').click();
  await expect.poll(async () => (await stato(app)).ids.length).toBe(n + 5);
  await fila.waitForTimeout(800);
  console.log('dopo +', JSON.stringify(await stato(app)));
  foto('6-fs-piu');
  // chiudi tutte
  for (let i = 0; i < n + 5 - 1; i++) {
    const c = (await stato(app)).ids.length;
    if (!(await stato(app)).fila) { console.log('fila sparita a', c); break; }
    await fila.locator('.tab.active .close').click();
    await expect.poll(async () => (await stato(app)).ids.length).toBe(c - 1);
  }
  console.log('una sola', JSON.stringify(await stato(app)));
  if ((await stato(app)).fila) {
    await fila.locator('.tab .close').click();
    await fila.waitForTimeout(1500);
    const vive = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).map((w) => [w._filoTabs.tabs.length, w._filoTabs.contentFullscreen, w._filoTabs.tabs[0] && w._filoTabs.tabs[0].url]));
    console.log('dopo ultima', JSON.stringify(vive));
    foto('7-fs-ultima');
  }
});

test('F11 con la fila giù, Esc, tastiera alla pagina, barra laterale', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Campo</title><body style="padding:100px"><input id=i autofocus><h1>x</h1>');
  await page.locator('#i').click();
  await fs(app, true); await page.waitForTimeout(1000);
  await scendi(app, page);
  const fila = await vista(app);
  await fila.locator('.tab.active').click();
  await page.waitForTimeout(300);
  const foc = await app.evaluate(({ webContents }) => webContents.getFocusedWebContents()?.getURL());
  console.log('fuoco', foc, 'campo attivo', await page.evaluate(() => document.activeElement.id));
  const box = await fila.locator('#esci').boundingBox();
  await fila.mouse.move(box.x + 10, box.y + 10);
  await page.waitForTimeout(900);
  foto('8-tip-esci');
  console.log('tip', await fila.locator('#esci').getAttribute('data-tip'), await fila.locator('#nuova').getAttribute('data-tip'));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.barra.commuta(); });
  await page.waitForTimeout(900);
  foto('9-fs-barra');
  console.log('barra', JSON.stringify(await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.barra; return [b.aperta, b.view && b.view.getBounds && b.view.getBounds(), b.vista && b.vista.getBounds && b.vista.getBounds()]; })));
  await fs(app, false); await page.waitForTimeout(800);
  console.log('fuori', JSON.stringify(await stato(app)));
  foto('10-fuori');
  await fs(app, true); await page.waitForTimeout(1200);
  console.log('dentro di nuovo', JSON.stringify(await stato(app)));
});

test('ogni elemento della shell ha un menu', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  await testServer.openReady(openTab, pagina('X'));
  const esito = {};
  for (const sel of ['#barra-maniglia', '.tab.active', '.tab.active .close', '#tab-new', '.tab-drag-spacer', '#win-min', '#win-max', '#win-close', '.tab-row']) {
    const b = await shell.locator(sel).first().boundingBox();
    if (!b) { esito[sel] = 'assente'; continue; }
    const pos = sel === '.tab-row' ? [b.x + 300, b.y + 1] : [b.x + b.width / 2, b.y + b.height / 2];
    await shell.mouse.click(pos[0], pos[1], { button: 'right' });
    await shell.waitForTimeout(700);
    esito[sel] = await app.evaluate(async ({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
      return m ? m.webContents.executeJavaScript("[...document.querySelectorAll('.cella,.item:not(.cella)')].map(e=>e.getAttribute('aria-label')||e.textContent.trim()).join(' | ')") : null;
    });
    await chiudiMenu(app); await shell.waitForTimeout(250);
  }
  console.log('MENU', JSON.stringify(esito, null, 1));
});

test('incognito a schermo intero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const { url } = { url: (await testServer.openReady(openTab, pagina('Base'))).url() };
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.windows().some((w) => { try { return /incognito=1/.test(w.url()); } catch { return false; } }), { timeout: 10000 }).toBe(true);
  await shell.waitForTimeout(1500);
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.openTab(url); }, url);
  await shell.waitForTimeout(2500);
  const p = app.windows().filter((w) => { try { return w.url() === url; } catch { return false; } }).pop();
  foto('11-inc');
  await fs(app, true, true); await p.waitForTimeout(1000);
  await scendi(app, p, true);
  const fila = await vista(app, 0);
  await fila.waitForTimeout(500);
  foto('12-inc-fs');
  await fila.screenshot({ path: join(SHOTS, '12-vista.png') });
  const box = await fila.locator('.vuoto').boundingBox();
  await fila.mouse.click(box.x + 60, box.y + 20, { button: 'right' });
  await fila.waitForTimeout(800);
  console.log('menu inc', JSON.stringify(await vociDelMenu(app)));
  foto('13-inc-menu');
});

test('timer che suona a schermo intero e finestra dei permessi', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, pagina('Video'));
  await fs(app, true); await page.waitForTimeout(800);
  await app.evaluate(async () => {
    const ora = Date.now(); const fine = new Date(ora + 1500).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 't1', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 600000).toISOString(), endsAt: fine, paused: false, durataMs: 600000 }]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await page.waitForTimeout(9000);
  console.log('stato suona', JSON.stringify(await stato(app)), await shell.locator('#ring-indicator').isVisible());
  foto('14-suona');
});
