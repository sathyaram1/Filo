// Esplorazione del giro 7: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { vociDelMenu, aspettaMenu, scegli } from '../../helpers/menuLinguetta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test.describe.configure({ retries: 0 });
const SHOTS = join(process.cwd(), 'tests', '.shots', 'g7');
mkdirSync(SHOTS, { recursive: true });
const scatto = async (page, nome) => { await page.waitForTimeout(500); try { execFileSync('scrot', ['-o', join(SHOTS, `${nome}.png`)]); } catch (e) { console.log('scrot', e.message); } };
const pagina = (t) => `<!doctype html><title>${t}</title><body style="margin:0;padding:60px;font:16px sans-serif;height:1400px;background:linear-gradient(#def,#fff)"><h1>${t}</h1></body>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs; const f = tm.filaSchermoIntero;
  const a = tm.tabs.find((x) => x.id === tm.activeId);
  return { giu: !!(f && f.mostrata()), fila: f && f.vista ? f.vista.getBounds() : null, ids: tm.tabs.map((x) => x.id), intero: tm.contentFullscreen, pag: a.view.getBounds(), url: a.url,
    pieno: tm.pageFullscreen, barra: tm.barra.aperta, inset: tm.topInset };
});
async function intero(app, page) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true));
  await page.waitForTimeout(900);
}
async function scendi(app, page) {
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(600); }
    return (await stato(app)).giu;
  }, { timeout: 15_000 }).toBe(true);
  let f; await expect.poll(() => !!(f = app.windows().find((w) => w.url().startsWith('filo://shell/fila-schermo-intero.html')))).toBe(true);
  return f;
}
const suonano = (app, voci) => app.evaluate(async (_e, voci) => {
  const fine = new Date(Date.now() - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', voci.map((v) => ({ kind: 'timer', startedAt: new Date(Date.now() - 600000).toISOString(),
    endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000, ...v })));
  globalThis.SN_BROADCAST_LIVE?.();
}, voci);
const chiudiMenu = async (app) => { const m = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch { return false; } }); if (m) await m.keyboard.press('Escape').catch(() => {}); };

test('E1 timer che suona a schermo intero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await intero(app, page);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 'x', label: 'Pasta <img src=x onerror=alert(1)>', kind: 'timer', startedAt: new Date(Date.now() - 600000).toISOString(), endsAt: new Date(Date.now() + 1500).toISOString(), durataMs: 600000 }]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await page.waitForTimeout(9000);
  const f = await scendi(app, page);
  await scatto(page, 'e1-suona-intero');
  const av = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  console.log('AVVISI', av ? await av.evaluate(() => document.body.innerText) : 'nessuna vista');
  if (av && await av.locator('.shell-notif.show').count()) {
    await av.locator('.shell-notif.show').first().click({ button: 'right' });
    await page.waitForTimeout(700);
    console.log('MENU CARTA', JSON.stringify(await vociDelMenu(app)));
    await scatto(page, 'e1-menu-carta');
    await chiudiMenu(app);
  }
});

test('E2 finestra: tasto destro su ogni elemento visibile della shell', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await suonano(app, [{ id: 'a', label: 'Una etichetta lunghissima che non ci sta mai nella pastiglia in cima alla fila delle schede perché è lunghissima' }, { id: 'b', label: '<b>Forno</b>' }]);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  for (const sel of ['#ring-indicator', '#barra-maniglia', '.tab.active', '#tab-new', '.tab-drag-spacer', '#win-min', '#win-max', '#win-close']) {
    await shell.locator(sel).first().click({ button: 'right' });
    await page.waitForTimeout(700);
    console.log(sel, JSON.stringify((await vociDelMenu(app) || []).map((v) => v.testo + (v.spenta ? ' (spenta)' : ''))));
    await scatto(page, `e2-${sel.replace(/\W/g, '')}`);
    await chiudiMenu(app);
    await page.waitForTimeout(300);
  }
});

test('E3 schermo intero: video a schermo pieno, barra dal menu, sottomenu, uscita', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Altra scheda'));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await intero(app, page);
  let f = await scendi(app, page);
  await scatto(page, 'e3-fila');
  const box = await f.locator('.vuoto').boundingBox();
  await f.mouse.click(box.x + box.width / 2, 20, { button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Barra laterale'));
  await scatto(page, 'e3-menu-vuoto');
  await scegli(app, 'Barra laterale');
  await page.waitForTimeout(900);
  console.log('dopo barra', JSON.stringify(await stato(app)));
  await scatto(page, 'e3-barra');
  await page.mouse.click(700, 400);
  await page.waitForTimeout(1200);
  console.log('clic sulla pagina', JSON.stringify(await stato(app)));
  f = await scendi(app, page);
  await page.evaluate(() => { document.body.tabIndex = 0; });
  await page.mouse.click(700, 400);
  await page.evaluate(() => document.documentElement.requestFullscreen()).catch((e) => console.log('rfs', e.message));
  await page.waitForTimeout(700);
  console.log('pieno del sito', JSON.stringify(await stato(app)));
  await scatto(page, 'e3-pieno');
  await page.evaluate(() => document.exitFullscreen()).catch(() => {});
  await page.waitForTimeout(900);
  console.log('uscito dal pieno', JSON.stringify(await stato(app)));
  if (!(await stato(app)).intero) await intero(app, page);
  f = await scendi(app, page);
  await f.locator('#esci').click();
  await page.waitForTimeout(900);
  console.log('uscito', JSON.stringify(await stato(app)));
  await scatto(page, 'e3-fuori');
});

test('E4 tastiera alla pagina mentre la fila è giù e dopo un clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Campo</title><body style="padding:80px"><textarea id="t" autofocus></textarea></body>');
  await intero(app, page);
  await page.locator('#t').click();
  const f = await scendi(app, page);
  const digita = (t) => app.evaluate(({ webContents }, t) => { const w = webContents.getFocusedWebContents(); if (!w) return 'nessuno'; for (const c of t) w.sendInputEvent({ type: 'char', keyCode: c }); return w.getURL(); }, t);
  console.log('fuoco', await digita('abc'));
  await page.waitForTimeout(200);
  console.log('val', await page.locator('#t').inputValue());
  await f.locator('.tab.active').click();
  await page.waitForTimeout(400);
  console.log('fuoco', await digita('def'));
  await page.waitForTimeout(200);
  console.log('val', await page.locator('#t').inputValue());
  // F6 a finestra stretta
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setFullScreen(false); w.setSize(500, 500); });
  await page.waitForTimeout(700);
  console.log(JSON.stringify(await stato(app)));
  await scatto(page, 'e4-stretta');
});

test('E5 una domanda di permesso e il pannello download a schermo intero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, pagina('Chiede'));
  await intero(app, page);
  await page.mouse.click(300, 300);
  page.evaluate(() => navigator.geolocation.getCurrentPosition(() => {}, () => {})).catch(() => {});
  await page.waitForTimeout(1500);
  console.log('domanda', JSON.stringify(await stato(app)));
  await scatto(page, 'e5-domanda');
  const riga = shell.locator('.permesso-riga').first();
  if (await riga.count()) {
    await riga.click({ button: 'right', position: { x: 60, y: 10 } });
    await page.waitForTimeout(700);
    console.log('menu', JSON.stringify(await vociDelMenu(app)));
    await scatto(page, 'e5-menu');
    await chiudiMenu(app);
  }
});
