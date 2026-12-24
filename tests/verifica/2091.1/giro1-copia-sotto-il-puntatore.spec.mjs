// Verifica #2091.1, giro 1 — portata sopra la pagina, lontano dai campi, sotto il puntatore si vede sempre cosa si porta.

import path from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs);
const idPerUrl = async (shell, url) => (await schede(shell)).find((t) => t.url === url)?.id;

const centro = (shell, id) => shell.evaluate((i) => {
  const r = document.querySelector(`.tab[data-id="${i}"]`).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, id);

// Quello che la finestra della copia mostra davvero, coi px dello schermo.
const vista = (app) => app.evaluate(async ({ BrowserWindow, screen }) => {
  const c = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('anteprima.html'));
  if (!c || !c.isVisible()) return null;
  const v = await c.webContents.executeJavaScript(`(() => {
    const l = document.getElementById('linguetta').getBoundingClientRect();
    const k = document.getElementById('carta').getBoundingClientRect();
    return { nome: document.getElementById('nome').textContent, w: l.width, h: l.height, left: l.left, top: l.top, carta: k.width > 0 };
  })()`);
  const b = c.getBounds();
  const m = screen.getCursorScreenPoint();
  return { ...v, x: b.x + v.left, y: b.y + v.top, mx: m.x, my: m.y, fuoco: c.isFocused(), padre: c.getParentWindow().isFocused() };
});

async function scena({ app, shell, openTab, testServer }) {
  const a = testServer.html('<title>Orari dei treni</title><p>treni');
  const b = testServer.html('<title>Ricette di mare</title><p>pesce');
  await openTab(a);
  await openTab(b);
  const davanti = await openTab(testServer.html('<title>Pagina lunga</title><p style="margin:300px">niente qui</p><p style="height:3000px">'));
  await Gesti.finestraASchermo(app);
  return { a: await idPerUrl(shell, a), b: await idPerUrl(shell, b), davanti };
}

test.describe('col mouse vero', () => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest');

  test('i passi della segnalazione: giù sulla pagina, lontano dai campi, la copia sta sotto il puntatore fino al rilascio', async ({ app, shell, openTab, testServer }) => {
    const s = await scena({ app, shell, openTab, testServer });
    const prima = (await schede(shell)).map((t) => t.id);
    const cartella = cartellaTemporanea('verifica-2091-1-');
    const o = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      return { ...w.getContentBounds(), z: w.webContents.getZoomFactor() || 1 };
    });
    for (const [id, nome] of [[s.a, 'Orari dei treni'], [s.b, 'Ricette di mare'], [s.a, 'Orari dei treni']]) {
      const p = await centro(shell, id);
      const da = { x: Math.round(o.x + p.x * o.z), y: Math.round(o.y + p.y * o.z) };
      const gesto = Gesti.trascinaIntanto(da, { x: da.x + 40, y: da.y + 250 }, { x: da.x + 300, y: da.y + 380 });
      let finito = false;
      gesto.then(() => { finito = true; }, () => { finito = true; });
      const visti = [];
      while (!finito) {
        const v = await vista(app);
        if (v) visti.push(v);
        if (visti.length === 12) {
          await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('anteprima.html')).setOpacity(1));
          Gesti.fotografaSchermo(path.join(cartella, `${nome}.png`));
        }
      }
      await gesto;
      console.log('FOTO', cartella, nome, visti.length, JSON.stringify(visti.at(-1)));
      const copie = visti.filter((v) => v.w > 0);
      expect(copie.length).toBeGreaterThan(5);
      expect([...new Set(copie.map((v) => v.nome))]).toEqual([nome]);
      expect(copie.some((v) => v.carta)).toBe(false);
      expect(copie.some((v) => v.fuoco)).toBe(false);
      const vicine = copie.filter((v) => Math.abs(v.x - v.mx) < 60 && Math.abs(v.y - v.my) < 60).length;
      expect(vicine / copie.length).toBeGreaterThan(0.9);
      await expect.poll(async () => (await vista(app))?.w || 0, { timeout: 3000 }).toBe(0);
    }
    expect((await schede(shell)).map((t) => t.id)).toEqual(prima);
    expect(await s.davanti.evaluate(() => document.body.innerText.trim())).toBe('niente qui');
  });
});

test('dopo un trascinamento la carta d\'anteprima torna quella di sempre, e presa da lì la copia la sostituisce', async ({ app, shell, openTab, testServer }) => {
  const s = await scena({ app, shell, openTab, testServer });
  const p = await centro(shell, s.a);
  for (let i = 0; i < 2; i++) {
    await shell.mouse.move(p.x - 3, p.y);
    await shell.mouse.move(p.x, p.y);
    await expect.poll(async () => { const v = await vista(app); return !!v && v.carta && v.w === 0; }, { timeout: 5000 }).toBe(true);
    await shell.mouse.down();
    await shell.mouse.move(p.x + 60, p.y + 260, { steps: 6 });
    await expect.poll(async () => { const v = await vista(app); return v && !v.carta && v.w > 0 && v.nome; }, { timeout: 5000 }).toBe('Orari dei treni');
    // Il puntatore fermo: la copia non se ne va da sé.
    await shell.waitForTimeout(1500);
    expect((await vista(app))?.w || 0).toBeGreaterThan(0);
    await shell.mouse.up();
    await expect.poll(async () => await vista(app), { timeout: 3000 }).toBe(null);
  }
});

test('la scheda portata che cambia pagina o titolo a metà non rompe il gesto', async ({ app, shell, openTab, testServer }) => {
  const s = await scena({ app, shell, openTab, testServer });
  const p = await centro(shell, s.b);
  await shell.mouse.move(p.x, p.y);
  await shell.mouse.down();
  await shell.mouse.move(p.x + 60, p.y + 260, { steps: 6 });
  await expect.poll(async () => (await vista(app))?.w || 0, { timeout: 5000 }).toBeGreaterThan(0);
  await app.evaluate(({ BrowserWindow }, id) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.find((x) => x.id === id);
    return t.view.webContents.executeJavaScript("document.title = 'Titolo nuovo'");
  }, s.b);
  await shell.waitForTimeout(600);
  await shell.mouse.move(p.x + 120, p.y + 300, { steps: 6 });
  await expect.poll(async () => (await vista(app))?.w || 0, { timeout: 3000 }).toBeGreaterThan(0);
  // Una scheda diversa si chiude: la copia di questa resta.
  await shell.evaluate((i) => window.filoShell.tabs.close(i), s.a);
  await shell.waitForTimeout(500);
  await shell.mouse.move(p.x + 140, p.y + 320, { steps: 4 });
  await expect.poll(async () => (await vista(app))?.w || 0, { timeout: 3000 }).toBeGreaterThan(0);
  await shell.mouse.up();
  await expect.poll(async () => await vista(app), { timeout: 3000 }).toBe(null);
  expect((await schede(shell)).some((t) => t.id === s.b)).toBe(true);
});
