// #3152 — L'icona di Scacchissimi sulla scheda si vede in tutti e due i temi di Filo: inchiostro scuro sulla barra chiara,
// chiaro sulla barra scura, anche cambiando tema a scheda aperta. Si misura sui pixel della finestra vera.
// Le foto vanno in tests/.shots/scacchissimi-icona-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

const tema = (app, theme) => app.evaluate(async (_e, theme) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { theme } },
  { tab: { id: 5, url: 'filo://preferences/preferences.html' }, url: 'filo://preferences/preferences.html' }), theme);

// Luminanza più chiara e più scura dentro il posto dell'icona della scheda attiva, fotografato dalla finestra.
async function luciDellIcona(app, shell, nome) {
  const r = await shell.evaluate(() => {
    const b = document.querySelector('.tab.active .favicon').getBoundingClientRect();
    return { x: Math.floor(b.x), y: Math.floor(b.y), width: Math.ceil(b.width), height: Math.ceil(b.height) };
  });
  const { png, min, max } = await app.evaluate(async ({ BrowserWindow }, r) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const img = await win.webContents.capturePage(r);
    const bgra = img.toBitmap();
    let min = 1, max = 0;
    for (let i = 0; i + 3 < bgra.length; i += 4) {
      const l = (0.2126 * bgra[i + 2] + 0.7152 * bgra[i + 1] + 0.0722 * bgra[i]) / 255;
      if (l < min) min = l;
      if (l > max) max = l;
    }
    return { png: (await win.webContents.capturePage()).toPNG().toString('base64'), min, max };
  }, r);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, `scacchissimi-icona-${nome}.png`), Buffer.from(png, 'base64'));
  return { min, max };
}

test('l’icona di Scacchissimi sulla scheda si vede col tema chiaro e col tema scuro, anche cambiandolo a scheda aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await tema(app, 'light');
  await openTab(URL_GIOCO);
  await expect.poll(() => shell.evaluate(() => document.querySelector('.tab.active .favicon')?.style.backgroundImage || ''),
    { timeout: 15_000 }).toContain('data:image/svg+xml');

  // Sulla barra chiara il pedone è d'inchiostro: c'è un tratto scuro ben staccato dal fondo.
  await expect.poll(async () => {
    const { min, max } = await luciDellIcona(app, shell, 'chiaro');
    return min < 0.35 && max - min > 0.4;
  }, { timeout: 10_000, message: 'col tema chiaro l’icona non si stacca dalla barra' }).toBe(true);

  // Sulla barra scura il pedone diventa chiaro: prima era inchiostro scuro su fondo scuro, e spariva.
  await tema(app, 'dark');
  await expect.poll(async () => {
    const { min, max } = await luciDellIcona(app, shell, 'scuro');
    return max > 0.6 && max - min > 0.4;
  }, { timeout: 10_000, message: 'col tema scuro l’icona non si stacca dalla barra' }).toBe(true);
});
