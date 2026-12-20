// Esplorazione del verificatore (#2649), da cancellare.
import { join, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('foto: preferenze e home, chiaro e scuro, ritratto', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  const b64 = await prefs.evaluate(async () => {
    const w = 900, h = 1400;
    const cv = new OffscreenCanvas(w, h);
    const g = cv.getContext('2d');
    const cielo = g.createLinearGradient(0, 0, 0, h);
    cielo.addColorStop(0, '#1a202c'); cielo.addColorStop(0.5, '#e53e3e'); cielo.addColorStop(1, '#f6e05e');
    g.fillStyle = cielo; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.font = 'bold 120px sans-serif'; g.fillText('TESTO', 100, 700);
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  await prefs.locator('#sfondoHomeFile').setInputFiles({ name: 'ritratto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(prefs.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 10_000 });
  await prefs.locator('#sec-sfondo-home').scrollIntoViewIfNeeded();
  await prefs.screenshot({ path: join(SHOTS, 'v2649-prefs-chiaro.png') });
  const casa = await home(app);
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: join(SHOTS, 'v2649-home-chiaro.png') });
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await expect.poll(() => casa.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: join(SHOTS, 'v2649-home-scuro.png') });
  await prefs.bringToFront().catch(() => {});
  await prefs.screenshot({ path: join(SHOTS, 'v2649-prefs-scuro.png') });
});
