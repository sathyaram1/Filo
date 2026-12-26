// Verifica #2091.1, giro 1 — la copia sta sotto il puntatore anche con la barra ingrandita, fuori dalla finestra e in
// anonima, e il gesto lascia tutto com'era.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');

// `anonima`: quale delle due finestre. Tutto in px dello schermo.
const vista = (app, anonima) => app.evaluate(async ({ BrowserWindow, screen }, a) => {
  const c = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('anteprima.html')
    && !!w.getParentWindow()?._filoIncognito === a);
  if (!c || !c.isVisible()) return null;
  const v = await c.webContents.executeJavaScript(`(() => {
    const l = document.getElementById('linguetta');
    const r = l.getBoundingClientRect();
    return l.hidden ? null : { nome: document.getElementById('nome').textContent, w: r.width, h: r.height, left: r.left, top: r.top, fondo: getComputedStyle(l).backgroundColor };
  })()`);
  if (!v) return null;
  const b = c.getBounds();
  const m = screen.getCursorScreenPoint();
  return { ...v, dx: b.x + v.left - m.x, dy: b.y + v.top - m.y, mx: m.x, my: m.y };
}, anonima);

async function porta(app, anonima, titolo, tappe, foto) {
  const da = await app.evaluate(async ({ BrowserWindow }, { a, t }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !!x._filoIncognito === a);
    const id = w._filoTabs.tabs.find((x) => x.title === t).id;
    const r = await w.webContents.executeJavaScript(`(() => { const r = document.querySelector('.tab[data-id="${id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const o = w.getContentBounds();
    const z = w.webContents.getZoomFactor() || 1;
    return { x: Math.round(o.x + r.x * z), y: Math.round(o.y + r.y * z) };
  }, { a: anonima, t: titolo });
  const gesto = Gesti.trascinaIntanto(da, ...tappe(da));
  let finito = false;
  gesto.then(() => { finito = true; }, () => { finito = true; });
  const visti = [];
  while (!finito) {
    const v = await vista(app, anonima);
    if (v) visti.push(v);
    // Nelle prove le finestre figlie sono trasparenti: per la fotografia la copia si rende visibile.
    if (visti.length === 5) await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes('anteprima.html')) w.setOpacity(1); });
    if (v && visti.length % 30 === 25) Gesti.fotografaSchermo(path.join(SHOTS, `verifica-2091-1-${foto}-${visti.length}.png`));
  }
  await gesto;
  await expect.poll(() => vista(app, anonima), { timeout: 3000 }).toBe(null);
  return visti;
}

function controlla(visti, titolo) {
  expect(visti.length).toBeGreaterThan(5);
  expect([...new Set(visti.map((v) => v.nome))]).toEqual([titolo]);
  expect(visti.filter((v) => v.dx > -40 && v.dx < 60 && v.dy > -40 && v.dy < 60).length / visti.length).toBeGreaterThan(0.9);
  expect(visti[0].fondo).not.toMatch(/transparent|, 0\)$/);
}

test.skip(!Gesti.disponibili(), 'servono un display X e XTest');

test('con la barra ingrandita e la finestra piccola la copia segue anche fuori dalla finestra', async ({ app, shell, openTab, testServer }) => {
  await openTab(testServer.html('<title>Orari dei treni</title><p>treni'));
  await openTab(testServer.html('<title>Pagina lunga</title><p style="margin:200px">niente'));
  await Gesti.finestraASchermo(app);
  const f = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.setSize(900, 500);
    w.webContents.setZoomFactor(1.25);
    return w.getBounds();
  });
  await shell.waitForTimeout(500);
  const prima = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.url));
  const visti = await porta(app, false, 'Orari dei treni', (da) => [{ x: da.x + 60, y: da.y + 200 }, { x: f.x + f.width + 80, y: f.y + 300 }], 'zoom-fuori');
  controlla(visti, 'Orari dei treni');
  expect(visti.some((v) => v.mx > f.x + f.width)).toBe(true);
  expect(await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.url))).toEqual(prima);
});

test('in anonima la copia sta nella sua finestra e non lascia tracce nell\'altra', async ({ app, shell, testServer }) => {
  await shell.evaluate(() => window.filoShell.openIncognito());
  const url = testServer.html('<title>Regalo segreto</title><p>uno');
  const davanti = testServer.html('<title>Davanti</title><p style="margin:200px">due');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((x) => x._filoTabs && x._filoIncognito && x.isVisible())), { timeout: 15000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, [a, b]) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoIncognito);
    w._filoTabs.openTab(a, { activate: true });
    w._filoTabs.openTab(b, { activate: true });
    w.setPosition(0, 0); w.setOpacity(1); w.show(); w.focus();
  }, [url, davanti]);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs)._filoTabs.tabs.map((t) => t.title).join('|')), { timeout: 10000 }).toMatch(/Regalo segreto.*Davanti/);
  await shell.waitForTimeout(800);
  let altra = false;
  const spia = setInterval(() => { vista(app, false).then((v) => { if (v) altra = true; }, () => {}); }, 200);
  const visti = await porta(app, true, 'Regalo segreto', (da) => [{ x: da.x + 60, y: da.y + 260 }, { x: da.x + 300, y: da.y + 320 }], 'anonima');
  clearInterval(spia);
  controlla(visti, 'Regalo segreto');
  expect(altra).toBe(false);
});
