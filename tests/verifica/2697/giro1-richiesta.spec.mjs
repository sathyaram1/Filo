// Verifica #2697 giro 1: i passi di chi ha segnalato, a finestra piena e con una chat vera già lunga. Mouse e tastiera
// sono quelli del sistema (XTest): anche l'Invio, che arriva a chi ha davvero la tastiera.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');

const INVIO = `
import ctypes, time
X = ctypes.cdll.LoadLibrary('libX11.so.6'); T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(X.XOpenDisplay(None))
k = X.XKeysymToKeycode(d, 0xff0d)
T.XTestFakeKeyEvent(d, k, 1, 0); T.XTestFakeKeyEvent(d, k, 0, 0); X.XFlush(d); time.sleep(0.2)
X.XCloseDisplay(d)
`;
const invioVero = () => execFileSync('python3', ['-I', '-c', INVIO], { env: process.env });

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs);

async function finestraPiena(app) {
  await app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const a = screen.getPrimaryDisplay().workArea;
    w.setBounds(a);
  });
  await Gesti.finestraASchermo(app);
}

async function puntoLinguetta(app, shell, id) {
  const r = await shell.evaluate((i) => {
    const b = document.querySelector(`.tab[data-id="${i}"]`).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, id);
  const o = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const cb = w.getContentBounds();
    return { x: cb.x, y: cb.y, z: w.webContents.getZoomFactor() || 1 };
  });
  return { x: Math.round(o.x + r.x * o.z), y: Math.round(o.y + r.y * o.z) };
}

const carta = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const c = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.webContents.getURL().includes('anteprima.html') && x.isVisible());
  if (!c) return null;
  const cb = w.getContentBounds();
  const b = c.getBounds();
  return { su: b.y - cb.y, giu: cb.y + cb.height - (b.y + b.height), sin: b.x - cb.x, des: cb.x + cb.width - (b.x + b.width), h: b.height, w: b.width };
});

async function hoverEMisura(app, page, loc) {
  await page.mouse.move(5, 5);
  await expect.poll(() => carta(app), { timeout: 5000 }).toBe(null);
  const g = await loc.boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await expect.poll(() => carta(app), { timeout: 5000 }).not.toBe(null);
  await page.waitForTimeout(400);
  const m = await carta(app);
  const fondo = await page.evaluate(() => innerHeight);
  console.log('carta', JSON.stringify(m), 'gettone', JSON.stringify(g), 'pagina alta', fondo);
  for (const lato of ['su', 'giu', 'sin', 'des']) expect(m[lato], lato).toBeGreaterThanOrEqual(0);
  return m;
}

test('chat lunga a finestra piena: rilascio, Invio vero, carta intera nel campo, nel filo e a scheda chiusa', async ({ app, shell, openTab, testServer }) => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest');
  test.setTimeout(180_000);
  const url = testServer.html('<title>Articolo sulla Tesla</title><body style="background:#cde"><h1>Falcon Heavy</h1>');
  await openTab(url);
  await finestraPiena(app);
  const sorgente = (await schede(shell)).find((t) => t.url === url).id;
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casa.id);
  const page = await home(app);
  await modelloFinto(app, [{ text: Array.from({ length: 30 }, (_, i) => `Riga ${i} della risposta.`).join('\n\n') }]);
  try {
    await chiedi(page, 'raccontami del razzo');
    await expect(page.locator('body')).toContainText('Riga 29', { timeout: 15_000 });
    await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.anteprime.get(id), sorgente),
      { timeout: 15_000 }).toBe(true);

    await page.locator('#input').fill('come ha fatto a volare?');
    const trascina = async () => {
      const campo = await Gesti.sulloSchermo(app, page, page, '#input');
      Gesti.trascina(await puntoLinguetta(app, shell, sorgente), campo);
      await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
    };
    await trascina();
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, 'v2697-campo.png') });
    const m = await hoverEMisura(app, page, page.locator('.sn-gettoni-fondo .sn-gettone'));
    expect(m.h).toBeGreaterThan(150);
    await page.mouse.move(5, 5);

    // Nessun clic: l'Invio del sistema manda.
    const prima = await page.locator('.dash-bubble-user').count();
    invioVero();
    await expect(page.locator('.dash-bubble-user')).toHaveCount(prima + 1, { timeout: 15_000 });
    const bolla = page.locator('.dash-bubble-user').last();
    await expect(bolla).toContainText('come ha fatto a volare?');
    await expect(page.locator('#input')).toHaveValue('');

    const nelFilo = bolla.locator('.sn-bolla-gettone');
    for (const block of ['end', 'start', 'center']) {
      await nelFilo.evaluate((el, b) => el.scrollIntoView({ block: b }), block);
      await page.waitForTimeout(300);
      await hoverEMisura(app, page, nelFilo);
    }

    await trascina();
    await shell.evaluate((i) => window.filoShell.tabs.close(i), sorgente);
    await expect.poll(async () => (await schede(shell)).some((t) => t.id === sorgente), { timeout: 5000 }).toBe(false);
    await hoverEMisura(app, page, page.locator('.sn-gettoni-fondo .sn-gettone'));
  } finally { await ripristina(app); }
});

test('home nuova con la pagina ingrandita: la carta resta dentro, e un rilascio dove non c\'è un campo non scrive niente', async ({ app, shell, openTab, testServer }) => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest');
  test.setTimeout(120_000);
  const url = testServer.html('<title>Articolo sulla Tesla</title><p>Falcon Heavy</p>');
  await openTab(url);
  await finestraPiena(app);
  const sorgente = (await schede(shell)).find((t) => t.url === url).id;
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casa.id);
  const page = await home(app);
  await page.locator('#input').fill('bozza');
  const campo = await Gesti.sulloSchermo(app, page, page, '#input');
  Gesti.trascina(await puntoLinguetta(app, shell, sorgente), { x: 30, y: Math.round(campo.y / 2) });
  await expect(page.locator('#input')).toHaveValue('bozza');
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(0);

  Gesti.trascina(await puntoLinguetta(app, shell, sorgente), campo);
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1, { timeout: 5000 });
  Gesti.scrivi('dimmi');
  await expect(page.locator('#input')).toHaveValue(/^bozza.*dimmi$/, { timeout: 5000 });
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.tabs.find((t) => t.id === tm.activeId).view.webContents.setZoomFactor(1.5);
  });
  await page.waitForTimeout(500);
  await hoverEMisura(app, page, page.locator('.sn-gettoni-fondo .sn-gettone'));
});
