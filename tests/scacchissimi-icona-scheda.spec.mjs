// #3152 — L'icona di Scacchissimi sulla scheda si vede sempre: sulla barra chiara e su quella scura, e sulla scheda
// attiva, che prende il colore chiaro del foglio del gioco anche col tema scuro. Si misura sui pixel della finestra vera.
// Le foto vanno in tests/.shots/scacchissimi-icona-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

async function tema(app, shell, theme) {
  await app.evaluate(async (_e, theme) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { theme } },
    { tab: { id: 5, url: 'filo://preferences/preferences.html' }, url: 'filo://preferences/preferences.html' }), theme);
  await expect.poll(() => shell.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches),
    { timeout: 5_000, message: `la barra non è passata al tema ${theme}` }).toBe(theme === 'dark');
}

// Quanto il pedone si stacca da quello che gli sta intorno: la differenza di luce fra il punto più chiaro e il più scuro
// nel mezzo del posto dell'icona, dove stanno solo il pedone e il suo fondo. Fotografato dalla finestra.
async function staccoDelPedone(app, shell, nome) {
  const r = await shell.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Scacchissimi'));
    const b = tab.querySelector('.favicon').getBoundingClientRect();
    const m = 0.2;
    return { x: Math.round(b.x + b.width * m), y: Math.round(b.y + b.height * m),
      width: Math.round(b.width * (1 - 2 * m)), height: Math.round(b.height * (1 - 2 * m)) };
  });
  const { png, stacco } = await app.evaluate(async ({ BrowserWindow }, r) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const bgra = (await win.webContents.capturePage(r)).toBitmap();
    let min = 1, max = 0;
    for (let i = 0; i + 3 < bgra.length; i += 4) {
      const l = (0.2126 * bgra[i + 2] + 0.7152 * bgra[i + 1] + 0.0722 * bgra[i]) / 255;
      min = Math.min(min, l);
      max = Math.max(max, l);
    }
    return { png: (await win.webContents.capturePage()).toPNG().toString('base64'), stacco: max - min };
  }, r);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, `scacchissimi-icona-${nome}.png`), Buffer.from(png, 'base64'));
  return stacco;
}

const tabAttiva = (shell) => shell.evaluate(() => document.querySelector('.tab.active')?.textContent || '');

test('l’icona di Scacchissimi si vede sulla scheda attiva e su quella dietro, col tema chiaro e col tema scuro', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  // Playwright fissa il tema chiaro sulle pagine che guida: tolto, la barra segue il tema di Filo come per l'utente.
  await shell.emulateMedia({ colorScheme: null });
  await tema(app, shell, 'light');
  await openTab(URL_GIOCO);
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.tab .favicon')]
    .some((f) => f.style.backgroundImage.includes('data:image/svg+xml'))), { timeout: 15_000 }).toBe(true);

  for (const t of ['light', 'dark']) {
    await tema(app, shell, t);
    await expect.poll(() => tabAttiva(shell)).toContain('Scacchissimi');
    await expect.poll(() => staccoDelPedone(app, shell, `${t}-attiva`),
      { timeout: 10_000, message: `tema ${t}: sulla scheda attiva il pedone non si vede` }).toBeGreaterThan(0.4);

    // Un'altra scheda davanti: Scacchissimi resta sulla barra, col fondo del tema (scuro, col tema scuro).
    await openTab('filo://options/options.html');
    await expect.poll(() => tabAttiva(shell)).not.toContain('Scacchissimi');
    await expect.poll(() => staccoDelPedone(app, shell, `${t}-dietro`),
      { timeout: 10_000, message: `tema ${t}: sulla scheda dietro il pedone non si vede` }).toBeGreaterThan(0.4);
    // Il foglio sotto il pedone non tinge la scheda: dietro resta del colore della barra, come la Home.
    const fondi = await shell.evaluate(() => {
      const luce = (el) => {
        const [r, g, b] = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      };
      const tab = (nome) => [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes(nome));
      return { gioco: luce(tab('Scacchissimi')), home: luce(tab('Home')) };
    });
    expect(Math.abs(fondi.gioco - fondi.home), `tema ${t}: la scheda dietro ha preso una tinta`).toBeLessThan(0.08);
    await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Scacchissimi'))?.click());
  }
});
