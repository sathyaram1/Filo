// #3152 giro 1: col tema scuro già scelto prima di aprire il gioco, il pedone di Scacchissimi si vede sulla scheda
// dietro (il caso della segnalazione: un'altra scheda davanti) e su quella attiva. Foto in tests/.shots/verifica-3152-*.png.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');

async function stacco(app, shell, nome) {
  const r = await shell.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Scacchissimi'));
    const b = tab.querySelector('.favicon').getBoundingClientRect();
    return { x: Math.round(b.x + b.width * 0.2), y: Math.round(b.y + b.height * 0.2),
      width: Math.round(b.width * 0.6), height: Math.round(b.height * 0.6) };
  });
  const { png, s } = await app.evaluate(async ({ BrowserWindow }, r) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const bgra = (await win.webContents.capturePage(r)).toBitmap();
    let min = 1, max = 0;
    for (let i = 0; i + 3 < bgra.length; i += 4) {
      const l = (0.2126 * bgra[i + 2] + 0.7152 * bgra[i + 1] + 0.0722 * bgra[i]) / 255;
      min = Math.min(min, l); max = Math.max(max, l);
    }
    const [w] = BrowserWindow.getAllWindows().filter((x) => x._filoTabs);
    return { png: (await w.webContents.capturePage({ x: 0, y: 0, width: 700, height: 60 })).toPNG().toString('base64'), s: max - min };
  }, r);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, `verifica-3152-${nome}.png`), Buffer.from(png, 'base64'));
  return s;
}

test('col tema scuro scelto prima, il pedone di Scacchissimi si stacca dalla barra, dietro e davanti', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await shell.emulateMedia({ colorScheme: null });
  await app.evaluate(async () => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { theme: 'dark' } },
    { tab: { id: 5, url: 'filo://preferences/preferences.html' }, url: 'filo://preferences/preferences.html' }));
  await expect.poll(() => shell.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);

  await openTab('filo://scacchissimi/scacchissimi.html');
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.tab .favicon')]
    .some((f) => f.style.backgroundImage.includes('data:image/svg+xml'))), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => stacco(app, shell, 'attiva'), { timeout: 10_000 }).toBeGreaterThan(0.4);

  await openTab('filo://history/history.html');
  await expect.poll(() => shell.evaluate(() => document.querySelector('.tab.active')?.textContent || '')).not.toContain('Scacchissimi');
  await expect.poll(() => stacco(app, shell, 'dietro'), { timeout: 10_000 }).toBeGreaterThan(0.4);
});
