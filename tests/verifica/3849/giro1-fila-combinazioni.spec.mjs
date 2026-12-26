// Giro 1 di #3849: la richiesta rifatta nelle combinazioni (massimizzata + cornice, zoom, tante schede, incognito).
// Il messaggio di Windows è finto dal main: su un Windows vero non è provato.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { aspettaMenu } from '../../helpers/menuLinguetta.mjs';

const MSG = { sinistro: 0x00A1, doppio: 0x00A3, rotellina: 0x00A7 };
const aperte = (shell) => shell.evaluate(() => [...document.querySelectorAll('#tabs .tab')].map((el) => el.dataset.id));

async function apri(shell, testServer, n) {
  const prima = (await aperte(shell)).length;
  for (let i = 0; i < n; i++) await shell.evaluate((u) => window.filoShell.tabs.open(u), testServer.html(`<title>P${i}</title>${i}`));
  await expect.poll(async () => (await aperte(shell)).length, { timeout: 20_000 }).toBe(prima + n);
  return aperte(shell);
}

const massimizza = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  w.isMaximized = () => true;
  w.emit('maximize');
});

const centro = (shell, sel) => shell.evaluate((s) => {
  const q = document.querySelector(s).getBoundingClientRect();
  return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
}, sel);

const nota = (app, p, inc = false) => expect.poll(() => app.evaluate(({ BrowserWindow }, d) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === d.inc);
  return w._filoCornice.zone.some((r) => d.p.x >= r.x && d.p.x < r.x + r.w && d.p.y >= r.y && d.p.y < r.y + r.h);
}, { p, inc }), { timeout: 5_000 }).toBe(true);

const messaggio = (app, msg, p, inc = false) => app.evaluate(({ BrowserWindow, screen }, d) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === d.inc);
  const b = w.getContentBounds();
  const s = (screen.getDisplayMatching(w.getBounds()) || {}).scaleFactor || 1;
  const z = w.webContents.getZoomFactor() || 1;
  const wp = Buffer.alloc(8); wp.writeUInt32LE(2, 0);
  const lp = Buffer.alloc(8);
  lp.writeInt16LE(Math.round((b.x + d.p.x * z) * s), 0);
  lp.writeInt16LE(Math.round((b.y + d.p.y * z) * s), 2);
  return w._filoCornice.messaggio(d.msg, wp, lp);
}, { msg, p, inc });

test('massimizzata: il clic dato alla cornice sul primo pixel sopra il «+» apre una scheda, nello spazio libero no', async ({ app, shell, testServer }) => {
  const ids = await apri(shell, testServer, 2);
  await massimizza(app);
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  const { x } = await centro(shell, '#tab-new');
  await nota(app, { x, y: 0 });
  expect(await messaggio(app, MSG.sinistro, { x, y: 0 })).toBe(true);
  await expect.poll(async () => (await aperte(shell)).length, { timeout: 5_000 }).toBe(ids.length + 1);
  const libero = await centro(shell, '.tab-drag-spacer');
  expect(await messaggio(app, MSG.sinistro, { x: libero.x, y: 0 })).toBe(false);
  expect(await messaggio(app, MSG.doppio, { x: libero.x, y: 0 })).toBe(false);
});

test('con la barra ingrandita la X chiude la sua scheda e la rotellina la sua', async ({ app, shell, testServer }) => {
  const ids = await apri(shell, testServer, 3);
  const largo = await shell.evaluate(() => window.innerWidth);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.setZoomFactor(1.25));
  await expect.poll(() => shell.evaluate(() => window.innerWidth), { timeout: 5_000 }).toBeLessThan(largo * 0.9);
  // Si mira quando la fila è ferma, come fa una mano: la larghezza segue il titolo che arriva.
  const suaX = `#tabs .tab[data-id="${ids.at(-1)}"] .close`;
  let ultimo = '';
  await expect.poll(async () => {
    const ora = JSON.stringify(await centro(shell, suaX));
    const ferma = ora === ultimo;
    ultimo = ora;
    return ferma;
  }, { timeout: 10_000, intervals: [400] }).toBe(true);
  const x = await centro(shell, suaX);
  await nota(app, x);
  await messaggio(app, MSG.sinistro, x);
  await expect.poll(() => aperte(shell), { timeout: 5_000 }).toEqual(ids.slice(0, -1));
  await messaggio(app, MSG.rotellina, await centro(shell, `#tabs .tab[data-id="${ids[1]}"]`));
  await expect.poll(() => aperte(shell), { timeout: 5_000 }).toEqual(ids.filter((_, i) => i !== 1 && i !== ids.length - 1));
});

test('con tante schede il «+» spostato risponde nel posto nuovo, e il tasto destro apre il suo menu', async ({ app, shell, testServer }) => {
  await apri(shell, testServer, 2);
  const ids = await apri(shell, testServer, 14);
  const piu = await centro(shell, '#tab-new');
  await nota(app, piu);
  const fermato = await app.evaluate(({ BrowserWindow, screen }, q) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const b = w.getContentBounds();
    const vero = screen.getCursorScreenPoint;
    screen.getCursorScreenPoint = () => ({ x: Math.round(b.x + q.x), y: Math.round(b.y + q.y) });
    let si = false;
    w.emit('system-context-menu', { preventDefault() { si = true; } }, { x: 0, y: 0 });
    screen.getCursorScreenPoint = vero;
    return si;
  }, piu);
  expect(fermato).toBe(true);
  await aspettaMenu(app, (v) => v.length > 0);
  await shell.keyboard.press('Escape');
  await messaggio(app, MSG.sinistro, piu);
  await expect.poll(async () => (await aperte(shell)).length, { timeout: 5_000 }).toBe(ids.length + 1);
});

test('in incognito un conto già scritto non si aggiorna', async ({ app, shell }) => {
  const file = join(await app.evaluate(() => process.env.FILO_USER_DATA), 'diagnosi-cornice.json');
  const scritto = JSON.stringify({ clicSoccorsi: 5, ultimo: '2026-01-01T00:00:00.000Z' });
  writeFileSync(file, scritto);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let anonima = null;
  await expect.poll(() => { anonima = app.windows().find((p) => p.url().includes('incognito=1')) || null; return !!anonima; }, { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await aperte(anonima)).length, { timeout: 15_000 }).toBe(1);
  const id = (await aperte(anonima))[0];
  const piu = await centro(anonima, '#tab-new');
  await nota(app, piu, true);
  await messaggio(app, MSG.sinistro, piu, true);
  await expect.poll(async () => (await aperte(anonima)).length, { timeout: 5_000 }).toBe(2);
  await messaggio(app, MSG.sinistro, await centro(anonima, `#tabs .tab[data-id="${id}"]`), true);
  await expect.poll(() => anonima.evaluate(() => document.querySelector('#tabs .tab.active')?.dataset.id), { timeout: 5_000 }).toBe(id);
  expect(readFileSync(file, 'utf8')).toBe(scritto);
});
