// Verifica #2097, giro 6: esplorazione (non resta nel ramo).
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { vociDelMenu, aspettaGriglia, scegli, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g6');
mkdirSync(SHOTS, { recursive: true });
test.describe.configure({ retries: 0 });
const pagina = (t, sfondo = '#fff') => `<!doctype html><title>${t}</title><body style="margin:0;background:${sfondo};height:1600px"><h1 style="padding:60px">${t}</h1><input id=i></body>`;
const nel = (app, corpo, arg) => app.evaluate(new Function('e', 'arg', `const { BrowserWindow, webContents, nativeTheme } = e; const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito); const tm = w._filoTabs; ${corpo}`), arg);
async function vista(app) {
  let f = null;
  await expect.poll(() => { f = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } }); return !!f; }).toBe(true);
  return f;
}
const suonano = (app, giro, chat) => app.evaluate(async (_e, { giro, chat }) => {
  const o = Date.now(); const fine = new Date(o - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', [
    { id: 'a' + giro, label: 'Pasta', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000, ...(chat ? { chat } : {}) },
    { id: 'b' + giro, label: 'Forno', kind: 'timer', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, durataMs: 1200000 },
    { id: 'c' + giro, label: 'Palestra', kind: 'alarm', startedAt: new Date(o - 600000).toISOString(), endsAt: fine, ringing: true, suonaDa: fine, repeat: ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'], atTime: '07:00' },
  ]);
  globalThis.SN_BROADCAST_LIVE?.();
}, { giro, chat });
const timers = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).map((t) => ({ id: t.id.slice(0, 8), label: t.label, r: !!t.ringing, rep: (t.repeat || []).length, fra: Math.round((new Date(t.endsAt) - Date.now()) / 60000) })));

test('F: posponi e ripeti tutte, piu volte, e con una conversazione', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180000);
  await testServer.openReady(openTab, pagina('Shell'));
  for (let i = 0; i < 4; i++) {
    await suonano(app, i, i === 3 ? 'chat-x' : '');
    await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10000 });
    await shell.locator('#ring-indicator').click({ button: 'right' });
    await aspettaGriglia(app, ['Posponi di 5 minuti']);
    console.log('VOCI', i, JSON.stringify((await vociDelMenu(app)).map((v) => v.testo)));
    await fotoDelMenu(app, join(SHOTS, `suoneria-tre-${i}.png`));
    await scegli(app, i === 1 ? 'Ripeti con la stessa durata' : 'Posponi di 5 minuti');
    await shell.waitForTimeout(1500);
    console.log('TIMERS', i, JSON.stringify(await timers(app)), await shell.locator('#ring-indicator').isVisible());
  }
});

test('G: la pagina non cambia misura', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, pagina('Vera', '#222'));
  await nel(app, 'tm.setContentFullscreen(true);');
  await page.waitForTimeout(2500);
  await page.evaluate(() => { window.__r = []; addEventListener('resize', () => { window.__r.push([innerWidth, innerHeight]); }); });
  const misura = () => page.evaluate(() => [innerWidth, innerHeight, JSON.stringify(window.__r)]);
  console.log('PRIMA', JSON.stringify(await misura()));
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(400, 300); await page.mouse.move(400, 0);
    await expect.poll(() => nel(app, 'return tm.filaSchermoIntero.mostrata();'), { intervals: [20], timeout: 5000 }).toBe(true);
    await page.waitForTimeout(600);
    console.log('GIU', JSON.stringify(await misura()));
    await page.mouse.move(400, 300);
    await expect.poll(() => nel(app, 'return tm.filaSchermoIntero.mostrata();'), { timeout: 5000 }).toBe(false);
  }
  await nel(app, 'tm.bloccaScheda(tm.activeId, true); tm.schedeInAlto.mostra();');
  const f = await vista(app);
  await f.waitForTimeout(500);
  await f.locator('.tab.active').click({ button: 'middle' });
  await f.waitForTimeout(1500);
  for (const w of app.windows()) { try { const t = await w.evaluate(() => document.body.innerText.slice(0, 200)); console.log('FIN', w.url().slice(0, 70), '|', t.replace(/\n/g, ' / ')); } catch { /* */ } }
  console.log('VISTE', JSON.stringify(await nel(app, 'return w.contentView.children.map((c) => [c.webContents && c.webContents.getURL().slice(-50), c.getVisible && c.getVisible(), c.getBounds()]);')));
});
