// Esperimento #3059: clic veri del sistema (xdotool) sulla fila delle schede subito dopo la riapertura della sessione.
import { test, expect } from './fixtures/electron.mjs';
import { spawnSync } from 'node:child_process';

const xdo = (...a) => spawnSync('xdotool', a.map(String), { encoding: 'utf8' });

for (const modo of ['davanti', 'nascosta', 'ridotta']) test(`clic nativo su una scheda dopo la riapertura della sessione (${modo})`, async ({ app, shell }) => {
  test.skip(process.platform !== 'linux' || spawnSync('sh', ['-c', 'command -v xdotool']).status !== 0, 'serve xdotool');
  await app.evaluate(async ({ BrowserWindow }, modo) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.setPosition(0, 0);
    w.show(); w.focus();
    await new Promise((r) => setTimeout(r, 500));
    if (modo === 'nascosta') w.hide();
    if (modo === 'ridotta') w.minimize();
    await new Promise((r) => setTimeout(r, 300));
    const tm = w._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), {
      tabs: ['filo://newtab/', 'filo://downloads/', 'filo://history/history.html', 'filo://novita/novita.html'], activeIndex: 3,
    });
    await tm.restoreSession();
    await new Promise((r) => setTimeout(r, 800));
    if (modo === 'nascosta') w.showInactive();
    if (modo === 'ridotta') w.restore();
  }, modo);
  await expect.poll(() => shell.evaluate(() => document.querySelectorAll('.tab').length)).toBeGreaterThan(4);
  await shell.waitForTimeout(1500);
  const info = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return { cb: w.getContentBounds(), active: w._filoTabs.activeId, ids: w._filoTabs.tabs.map((t) => t.id), focused: w.isFocused() };
  });
  const rects = await shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => {
    const r = t.getBoundingClientRect(); return { id: t.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }));
  console.log('info', JSON.stringify(info), JSON.stringify(rects));
  const esiti = [];
  for (let i = 0; i < 4; i++) {
    const r = (await shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => {
      const b = t.getBoundingClientRect(); return { id: t.dataset.id, x: b.left + b.width / 2, y: b.top + b.height / 2 };
    })))[i];
    xdo('mousemove', Math.round(info.cb.x + r.x), Math.round(info.cb.y + r.y));
    await shell.waitForTimeout(300);
    xdo('click', 1);
    await shell.waitForTimeout(800);
    const a = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
    esiti.push({ voluta: r.id, attiva: a });
  }
  console.log('esiti', JSON.stringify(esiti));
  for (const e of esiti) expect(e.attiva).toBe(e.voluta);
});
