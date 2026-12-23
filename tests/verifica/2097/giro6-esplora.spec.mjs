// Verifica #2097, giro 6: esplorazione (non resta nel ramo).
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { vociDelMenu, aspettaGriglia, scegli, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g6');
mkdirSync(SHOTS, { recursive: true });
test.describe.configure({ retries: 0 });
const pagina = (t, sfondo = '#fff') => `<!doctype html><title>${t}</title><body style="margin:0;background:${sfondo};height:1600px"><a id=top href="#x" style="position:absolute;top:4px;left:380px">link in cima</a><h1 style="padding:60px">${t}</h1><input id=i></body>`;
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
const suonano = (app) => app.evaluate(async () => {
  const o = Date.now(); const fine = new Date(o - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', [
    { id: 'a', label: 'Pasta', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000 },
    { id: 'b', label: 'Forno', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 1200000 },
    { id: 'c', label: 'Palestra', kind: 'alarm', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, repeat: ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'], atTime: '07:00' },
  ]);
  globalThis.SN_BROADCAST_LIVE?.();
});
const timers = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).map((t) => ({ id: t.id.slice(0, 8), label: t.label, r: !!t.ringing, rep: (t.repeat || []).length, fra: Math.round((new Date(t.endsAt) - Date.now()) / 60000) })));
const menuPagina = (app) => app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch { return false; } });

test('F: tre scadenze: varianti e posponi tutte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  await testServer.openReady(openTab, pagina('Shell'));
  await suonano(app);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10000 });
  await shell.locator('#ring-indicator').click({ button: 'right' });
  await shell.waitForTimeout(900);
  const m = menuPagina(app);
  for (const nome of ['Ferma «Pasta»', 'Posponi di 5 minuti']) {
    await m.locator(`[aria-label="${nome}"]`).hover();
    await m.waitForTimeout(200);
    console.log('RIGA', nome, '->', await m.locator('.nome').innerText(), '| title', await m.locator(`[aria-label="${nome}"]`).getAttribute('title'));
  }
  await m.locator('[aria-label="Ferma «Pasta»"]').click({ button: 'right' });
  await shell.waitForTimeout(900);
  console.log('VARIANTI FERMA', JSON.stringify(await vociDelMenu(app)));
  await fotoDelMenu(app, join(SHOTS, 'varianti-ferma.png'));
  await menuPagina(app).keyboard.press('Escape');
  await shell.waitForTimeout(400);
  await shell.locator('#ring-indicator').click({ button: 'right' });
  await shell.waitForTimeout(900);
  await menuPagina(app).locator('[aria-label="Posponi di 5 minuti"]').click({ button: 'right' });
  await shell.waitForTimeout(900);
  console.log('VARIANTI POSPONI', JSON.stringify(await vociDelMenu(app)));
  await scegli(app, 'Posponi di 10 minuti');
  await shell.waitForTimeout(1500);
  console.log('TIMERS 10', JSON.stringify(await timers(app)));
  for (let i = 0; i < 3; i++) {
    await suonano(app);
    await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10000 });
    await shell.locator('#ring-indicator').click({ button: 'right' });
    await aspettaGriglia(app, ['Posponi di 5 minuti']);
    await scegli(app, i === 1 ? 'Ripeti con la stessa durata' : 'Posponi di 5 minuti');
    await shell.waitForTimeout(1500);
    console.log('TIMERS', i, JSON.stringify(await timers(app)), await shell.locator('#ring-ind-label').innerText().catch(() => ''));
  }
});

test('G: scuro, gesto vero sul bordo, entra ed esci in fretta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, pagina('Vera', '#222'));
  await nel(app, 'tm.setContentFullscreen(true);');
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__r = 0; addEventListener('resize', () => { window.__r++; }); });
  const t0 = Date.now();
  await page.mouse.move(400, 300); await page.mouse.move(400, 0);
  await expect.poll(() => nel(app, 'return tm.filaSchermoIntero.mostrata();'), { intervals: [20], timeout: 5000 }).toBe(true);
  console.log('SCESA in', Date.now() - t0, 'ms; resize', await page.evaluate(() => window.__r));
  const f = await vista(app);
  await f.emulateMedia({ colorScheme: 'dark' });
  await f.waitForTimeout(500);
  await foto(f, 'fila-scuro.png');
  await f.mouse.move(400, 20);
  await f.waitForTimeout(1200);
  console.log('RESTA', await nel(app, 'return tm.filaSchermoIntero.mostrata();'));
  await page.mouse.move(400, 300);
  await expect.poll(() => nel(app, 'return tm.filaSchermoIntero.mostrata();'), { timeout: 5000 }).toBe(false);
  for (let i = 0; i < 8; i++) { await nel(app, 'tm.setContentFullscreen(!tm.contentFullscreen); tm.schedeInAlto.mostra();'); await page.waitForTimeout(30); }
  await page.waitForTimeout(2500);
  console.log('STATO', JSON.stringify(await nel(app, 'return { fs: tm.contentFullscreen, giu: tm.filaSchermoIntero.mostrata(), fila: tm.filaSchermoIntero.vista.getBounds(), pag: tm.tabs.find((t) => t.id === tm.activeId).view.getBounds(), n: w.contentView.children.length };')));
});

test('H: video a schermo pieno dopo la fila, e domanda di chiusura', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, pagina('Bloccata'));
  await nel(app, 'tm.bloccaScheda(tm.activeId, true);');
  const f = await scendi(app);
  await f.locator('.tab.active').click({ button: 'middle' });
  await f.waitForTimeout(1200);
  await foto(f, 'fila-bloccata.png');
  console.log('BLOCCATA', JSON.stringify(await nel(app, 'return { n: tm.tabs.length, giu: tm.filaSchermoIntero.mostrata() };')), await shell.locator('.shell-notif-msg').allInnerTexts());
  await f.locator('.tab').first().hover();
  await f.waitForTimeout(700);
  // Il tema cambiato mentre la fila e' giu'.
  await f.locator('#nuova').hover();
  await f.waitForTimeout(700);
  console.log('FUMETTO', JSON.stringify(await app.evaluate(async ({ BrowserWindow }) => { const r = []; for (const w of BrowserWindow.getAllWindows()) if (/fumetto/.test(w.webContents.getURL())) r.push([w.isVisible(), w.getBounds(), await w.webContents.executeJavaScript('document.body.innerText')]); return r; })));
});
