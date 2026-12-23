// Verifica #2097, giro 6: esplorazione (non resta nel ramo).
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { vociDelMenu, aspettaGriglia, scegli, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g6');
mkdirSync(SHOTS, { recursive: true });
const pagina = (t, sfondo = '#fff') => `<!doctype html><title>${t}</title><body style="margin:0;background:${sfondo};height:1600px"><h1 style="padding:60px">${t}</h1><input id=i></body>`;
const nel = (app, corpo, arg) => app.evaluate(new Function('e', 'arg', `const { BrowserWindow, webContents, nativeTheme } = e; const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito); const tm = w._filoTabs; ${corpo}`), arg);

async function vista(app) {
  let f = null;
  await expect.poll(() => { f = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } }); return !!f; }).toBe(true);
  return f;
}
async function scendi(app) {
  await nel(app, 'if (!tm.contentFullscreen) tm.setContentFullscreen(true);');
  await expect.poll(() => nel(app, 'tm.schedeInAlto.mostra(); return tm.filaSchermoIntero.mostrata();'), { timeout: 10000 }).toBe(true);
  const f = await vista(app);
  await f.waitForTimeout(400);
  return f;
}
const foto = async (p, n) => { try { await p.screenshot({ path: join(SHOTS, n) }); } catch (e) { console.log('foto', n, String(e).slice(0, 100)); } };

test('A: aspetto chiaro/scuro, tante schede, menu', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180000);
  await testServer.openReady(openTab, pagina('Uno'));
  const page = await testServer.openReady(openTab, pagina('Una pagina con un titolo molto molto lungo che non ci sta', '#f4ecdf'));
  await foto(shell, 'shell-normale.png');
  let f = await scendi(app);
  await foto(f, 'fila-chiaro.png');
  await nel(app, "nativeTheme.themeSource = 'dark';");
  await f.waitForTimeout(600);
  await foto(f, 'fila-scuro.png');
  await nel(app, "nativeTheme.themeSource = 'light';");
  await scendi(app);
  for (const sel of ['.tab.active', '#nuova', '.vuoto', '#esci']) {
    if (!(await nel(app, 'return tm.filaSchermoIntero.mostrata();'))) f = await scendi(app);
    await f.locator(sel).click({ button: 'right' });
    await f.waitForTimeout(900);
    const v = await vociDelMenu(app);
    console.log('MENU', sel, JSON.stringify(v));
    await fotoDelMenu(app, join(SHOTS, `menu-${sel.replace(/\W/g, '')}.png`));
    const menu = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch { return false; } });
    if (menu) await menu.keyboard.press('Escape').catch(() => {});
    await f.waitForTimeout(400);
  }
  await nel(app, 'for (let i = 0; i < 40; i++) tm.openTab(arg + "?n=" + i, { activate: false });', page.url());
  await f.waitForTimeout(5000);
  f = await scendi(app);
  await foto(f, 'fila-tante.png');
  console.log('TANTE', JSON.stringify(await f.evaluate(() => {
    const a = document.querySelector('.tab.active').getBoundingClientRect(); const n = document.querySelector('#nuova').getBoundingClientRect(); const e = document.querySelector('#esci').getBoundingClientRect();
    return { a: [a.left, a.right], n: [n.left, n.right], e: [e.left, e.right], w: innerWidth };
  })));
});

test('B: barra laterale bloccata a schermo intero, tastiera, chiudi ultima, crash', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180000);
  const page = await testServer.openReady(openTab, pagina('Pagina', '#ffe'));
  await page.locator('#i').click();
  await nel(app, 'try { tm.barra.comando ? tm.barra.comando("sidebar_lock") : null; } catch (e) {} ');
  let f = await scendi(app);
  console.log('AREA', JSON.stringify(await nel(app, 'return { area: tm._areaPagina(), fila: tm.filaSchermoIntero.vista.getBounds(), pag: tm.tabs.find((t) => t.id === tm.activeId).view.getBounds(), aperta: tm.barra.aperta };')));
  await f.locator('.tab').first().click();
  await f.waitForTimeout(300);
  await f.locator('.tab').last().click();
  await f.waitForTimeout(300);
  console.log('FUOCO', await nel(app, 'const c = webContents.getFocusedWebContents(); return c ? c.getURL().slice(0,60) : null;'));
  // Il renderer della fila muore: alla discesa dopo torna.
  await nel(app, 'tm.filaSchermoIntero.vista.webContents.forcefullyCrashRenderer();');
  await page.waitForTimeout(1500);
  await nel(app, 'tm.schedeInAlto.nascondi();');
  await expect.poll(() => nel(app, 'tm.schedeInAlto.mostra(); return tm.filaSchermoIntero.mostrata();'), { timeout: 10000 }).toBe(true);
  console.log('DOPO CRASH ok');
});

test('C: chiudere tutte le schede dalla fila; menu Ingrandisci/Esci; uscita con menu aperto', async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  await testServer.openReady(openTab, pagina('Due'));
  let f = await scendi(app);
  const n0 = await nel(app, 'return tm.tabs.length;');
  for (let i = 0; i < n0; i++) {
    if (!(await nel(app, 'return tm.filaSchermoIntero.mostrata();'))) f = await scendi(app);
    await f.locator('.tab .close').last().click().catch((e) => console.log('X', String(e).slice(0, 80)));
    await f.waitForTimeout(500);
  }
  console.log('DOPO', JSON.stringify(await nel(app, 'return { n: tm.tabs.length, urls: tm.tabs.map((t) => t.url), fs: tm.contentFullscreen, giu: tm.filaSchermoIntero.mostrata() };')));
  f = await scendi(app);
  await f.locator('#esci').click({ button: 'right' });
  await f.waitForTimeout(800);
  console.log('V', JSON.stringify(await vociDelMenu(app)));
  await scegli(app, (await vociDelMenu(app)).map((v) => v.testo).find((t) => /schermo intero|Massimizza|Ingrandisci/i.test(t)));
  await expect.poll(() => nel(app, 'return tm.contentFullscreen;')).toBe(false);
});

test('D: incognito a schermo intero, tasto destro', async ({ app, shell }) => {
  test.setTimeout(120000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs && w._filoTabs.tabs.length)), { timeout: 15000 }).toBe(true);
  await shell.waitForTimeout(1500);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.setContentFullscreen(true); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs; tm.schedeInAlto.mostra(); return tm.filaSchermoIntero.mostrata(); }), { timeout: 10000 }).toBe(true);
  const f = await vista(app);
  await f.waitForTimeout(500);
  await foto(f, 'fila-incognito.png');
  for (const s of ['.vuoto', '#esci']) {
    await f.locator(s).click({ button: 'right' });
    await f.waitForTimeout(900);
    console.log('INC', s, JSON.stringify(await vociDelMenu(app)));
  }
});

test('E: shell — tasto destro su ogni elemento apre un menu', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180000);
  await testServer.openReady(openTab, pagina('Shell'));
  await app.evaluate(async () => {
    const o = Date.now(); const fine = new Date(o - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [
      { id: 'a', label: 'Pasta <b>x</b>', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000 },
      { id: 'b', label: '', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000 },
      { id: 'c', label: 'Un nome lunghissimo per una sveglia che deve starci comunque nel menu', kind: 'alarm', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, repeat: ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'], atTime: '07:00' },
    ]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10000 });
  await foto(shell, 'shell-suona.png');
  for (const s of ['#ring-indicator', '#win-min', '#win-max', '#win-close', '.tab-drag-spacer', '#tab-new', '#barra-maniglia', '.tab.active']) {
    await shell.locator(s).first().click({ button: 'right' });
    await shell.waitForTimeout(900);
    console.log('SHELL', s, JSON.stringify(await vociDelMenu(app)));
    if (s === '#ring-indicator') await fotoDelMenu(app, join(SHOTS, 'menu-suona3.png'));
    const menu = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch { return false; } });
    if (menu) await menu.keyboard.press('Escape').catch(() => {});
    await shell.waitForTimeout(400);
  }
  await shell.locator('#ring-indicator').click({ button: 'right' });
  await aspettaGriglia(app, ['Posponi di 10 minuti']);
  await scegli(app, 'Posponi di 10 minuti');
  await shell.waitForTimeout(1500);
  console.log('TIMERS', JSON.stringify(await app.evaluate(async () => ((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).map((t) => ({ id: t.id.slice(0, 8), label: t.label, r: t.ringing, rep: t.repeat, fra: Math.round((new Date(t.endsAt) - Date.now()) / 60000) })))));
});
