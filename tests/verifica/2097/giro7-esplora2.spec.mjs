// Esplorazione del giro 7: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { aspettaMenu, scegli, vociDelMenu } from '../../helpers/menuLinguetta.mjs';

test.describe.configure({ retries: 0 });
const SHOTS = join(process.cwd(), 'tests', '.shots', 'g7');
mkdirSync(SHOTS, { recursive: true });
const scatto = async (page, nome) => { await page.waitForTimeout(500); try { execFileSync('scrot', ['-o', join(SHOTS, `${nome}.png`)]); } catch (e) { console.log('scrot', e.message); } };
const pagina = (t) => `<!doctype html><title>${t}</title><body style="margin:0;padding:60px;font:16px sans-serif;height:1400px;background:#222;color:#eee"><h1>${t}</h1><textarea id=t></textarea></body>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs; const f = tm.filaSchermoIntero;
  const a = tm.tabs.find((x) => x.id === tm.activeId);
  return { giu: !!(f && f.mostrata()), n: tm.tabs.length, intero: tm.contentFullscreen, pag: a && a.view.getBounds(), url: a && a.url, vis: tm.schedeInAlto.visibili };
});
const intero = async (app, page, v = true) => { await app.evaluate(({ BrowserWindow }, v) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v), v); await page.waitForTimeout(900); };
async function scendi(app, page) {
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(600); }
    return (await stato(app)).giu;
  }, { timeout: 15_000 }).toBe(true);
  let f; await expect.poll(() => !!(f = app.windows().find((w) => w.url().startsWith('filo://shell/fila-schermo-intero.html')))).toBe(true);
  return f;
}
const chiudiMenu = async (app) => { const m = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch { return false; } }); if (m) await m.keyboard.press('Escape').catch(() => {}); };

test('E10 timer vero che scade a schermo intero: menu della carta e dell\'avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await intero(app, page);
  await shell.evaluate(() => window.filoShell.message({ type: 'filo_add_timer', label: 'Pasta', seconds: 3 }));
  await page.waitForTimeout(9000);
  console.log('scaduto', JSON.stringify(await stato(app)), 'avviso', await shell.locator('#ring-indicator').isVisible());
  await scatto(page, 'e10-scaduto');
  // si torna a schermo intero mentre suona
  await intero(app, page);
  console.log('di nuovo intero', JSON.stringify(await stato(app)));
  await scendi(app, page).catch(() => console.log('fila non scende'));
  await scatto(page, 'e10-intero-suona');
  const av = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  if (av && await av.locator('.shell-notif.show').count()) {
    await av.locator('.shell-notif.show').first().click({ button: 'right', position: { x: 40, y: 12 } });
    await page.waitForTimeout(800);
    console.log('MENU CARTA', JSON.stringify((await vociDelMenu(app) || []).map((v) => v.testo)));
    await scatto(page, 'e10-menu-carta');
    if ((await vociDelMenu(app) || []).some((v) => v.testo === 'Posponi di 5 minuti')) {
      await scegli(app, 'Posponi di 5 minuti');
      await page.waitForTimeout(1500);
      console.log('dopo', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('filo_timers')).map((t) => [t.ringing, (new Date(t.endsAt) - Date.now()) / 1000]))), 'carte', await av.locator('.shell-notif.show').count());
    }
  } else console.log('nessuna carta');
});

test('E11 sequenze veloci e uscite con la fila giù', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  for (let i = 0; i < 3; i++) await testServer.openReady(openTab, pagina('S' + i));
  let page = await testServer.openReady(openTab, pagina('Davanti'));
  await intero(app, page);
  let f = await scendi(app, page);
  for (let i = 0; i < 4; i++) { await f.locator('.tab').nth(i).click({ noWaitAfter: true }); }
  await page.waitForTimeout(500);
  console.log('4 clic', JSON.stringify(await stato(app)));
  await f.locator('#nuova').click(); await f.locator('#nuova').click();
  await page.waitForTimeout(1500);
  console.log('due +', JSON.stringify(await stato(app)));
  // Esc con la fila giù
  await intero(app, page, false);
  console.log('uscita con fila giù', JSON.stringify(await stato(app)));
  await intero(app, page, true); await intero(app, page, false); await intero(app, page, true);
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.title === 'Davanti').id); });
  await page.waitForTimeout(600);
  f = await scendi(app, page);
  // chiudi tutte le schede dalla fila
  for (let k = 0; k < 9; k++) {
    const n = await f.locator('.tab').count(); if (!n) break;
    await f.locator('.tab.active .close').click({ timeout: 4000 }).catch((e) => console.log('X', e.message.split('\n')[0]));
    await page.waitForTimeout(600).catch(() => {});
    const s = await stato(app).catch(() => null); if (!s) { console.log('finestra via'); break; }
    console.log('dopo X', JSON.stringify(s));
    if (s.n <= 1) break;
  }
});

test('E12 tastiera e tema scuro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  const page = await testServer.openReady(openTab, pagina('Scrivo'));
  await testServer.openReady(openTab, pagina('Altra'));
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.title === 'Scrivo').id); });
  await intero(app, page);
  await page.locator('#t').click();
  const f = await scendi(app, page);
  await scatto(page, 'e12-scuro');
  const chi = () => app.evaluate(({ webContents }) => { const w = webContents.getFocusedWebContents(); return w ? w.getURL() : 'nessuno'; });
  console.log('fuoco con fila giù', await chi());
  await f.locator('.tab.active').click();
  await page.waitForTimeout(400);
  console.log('fuoco dopo clic', await chi(), page.url(), 'campo', await page.evaluate(() => document.activeElement.id));
  await f.locator('.tab.active').hover();
  await f.locator('.tab.active').click({ button: 'right' });
  await page.waitForTimeout(700);
  console.log(JSON.stringify((await vociDelMenu(app) || []).map((v) => v.testo)));
  await scatto(page, 'e12-menu-scheda');
  await scegli(app, 'Blocca');
  await page.waitForTimeout(700);
  await scatto(page, 'e12-bloccata');
});

test('E13 domanda di scaricamento: tasto destro su riga in attesa, eseguibile, vuoto del pannello', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await testServer.openReady(openTab, pagina('Davanti'));
  const it = (id, state, x = {}) => ({ id, state, filename: `${id}.pdf`, url: `https://esempio.test/${id}.pdf`, received: 10, total: 100, savePath: `/tmp/${id}.pdf`, at: Date.now(), startedAt: Date.now(), ...x });
  await app.evaluate(({ BrowserWindow }, l) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    for (const i of l) w.webContents.send('shell:download', { kind: 'ask', item: i });
  }, [it('attesa', 'pending'), it('pausa', 'paused'), it('corre', 'progressing')]);
  await shell.waitForTimeout(1500);
  console.log('righe', await shell.locator('#dl-panel .dl-row').count(), await shell.locator('#dl-panel').innerText().catch(() => 'niente'));
  await scatto(shell, 'e13-pannello');
  for (const r of await shell.locator('#dl-panel .dl-row').all()) {
    await r.click({ button: 'right', position: { x: 30, y: 8 } });
    await shell.waitForTimeout(700);
    console.log(JSON.stringify((await vociDelMenu(app) || []).map((v) => v.testo + (v.spenta ? ' (spenta)' : ''))));
    await chiudiMenu(app); await shell.waitForTimeout(300);
  }
  const p = await shell.locator('#dl-panel').boundingBox();
  if (p) { await shell.mouse.click(p.x + 6, p.y + 6, { button: 'right' }); await shell.waitForTimeout(700); console.log('testata', JSON.stringify((await vociDelMenu(app) || []).map((v) => v.testo))); }
});
