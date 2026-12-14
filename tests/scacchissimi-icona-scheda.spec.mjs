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

async function tema(app, shell, theme) {
  const r = await app.evaluate(async (_e, theme) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { theme } },
    { tab: { id: 5, url: 'filo://preferences/preferences.html' }, url: 'filo://preferences/preferences.html' }), theme);
  await expect.poll(() => shell.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches),
    { timeout: 5_000, message: `la barra non è passata al tema ${theme}: ${JSON.stringify(r)}` }).toBe(theme === 'dark');
}

// Quanto il tratto dell'icona della scheda attiva è più chiaro (positivo) o più scuro (negativo) del fondo, fotografato
// dalla finestra: il fondo è l'angolo del posto dell'icona, dove il pedone non arriva.
async function staccoDellIcona(app, shell, nome) {
  const r = await shell.evaluate(() => {
    const b = document.querySelector('.tab.active .favicon').getBoundingClientRect();
    return { x: Math.floor(b.x), y: Math.floor(b.y), width: Math.ceil(b.width), height: Math.ceil(b.height) };
  });
  const { png, stacco } = await app.evaluate(async ({ BrowserWindow }, r) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const bgra = (await win.webContents.capturePage(r)).toBitmap();
    const luce = (i) => (0.2126 * bgra[i + 2] + 0.7152 * bgra[i + 1] + 0.0722 * bgra[i]) / 255;
    const fondo = luce(0);
    let stacco = 0;
    for (let i = 0; i + 3 < bgra.length; i += 4) if (Math.abs(luce(i) - fondo) > Math.abs(stacco)) stacco = luce(i) - fondo;
    return { png: (await win.webContents.capturePage()).toPNG().toString('base64'), stacco };
  }, r);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, `scacchissimi-icona-${nome}.png`), Buffer.from(png, 'base64'));
  return stacco;
}

test('l’icona di Scacchissimi sulla scheda si vede col tema chiaro e col tema scuro, anche cambiandolo a scheda aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  // Playwright fissa il tema chiaro sulle pagine che guida: tolto, la barra segue il tema di Filo come per l'utente.
  await shell.emulateMedia({ colorScheme: null });
  await tema(app, shell, 'light');
  await openTab(URL_GIOCO);
  await expect.poll(() => shell.evaluate(() => document.querySelector('.tab.active .favicon')?.style.backgroundImage || ''),
    { timeout: 15_000 }).toContain('data:image/svg+xml');

  // Sulla barra chiara il pedone è d'inchiostro, ben più scuro del fondo.
  await expect.poll(() => staccoDellIcona(app, shell, 'chiaro'),
    { timeout: 10_000, message: 'col tema chiaro l’icona non si stacca dalla barra' }).toBeLessThan(-0.4);

  // Sulla barra scura il pedone diventa chiaro: prima era inchiostro scuro su fondo scuro, e spariva.
  await tema(app, shell, 'dark');
  await expect.poll(() => staccoDellIcona(app, shell, 'scuro'),
    { timeout: 10_000, message: 'col tema scuro l’icona non si stacca dalla barra' }).toBeGreaterThan(0.4);
});
