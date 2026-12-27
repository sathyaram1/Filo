// Prima e dopo: la home con una foto e le Preferenze, chiaro e scuro (solo esplorazione).
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('home con una foto, prima e dopo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await modelloFinto(app, [{ text: 'Ciao.' }]);
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Ciao.' })).toBeVisible({ timeout: 20_000 });
  const p = await openTab('filo://preferences/preferences.html');
  const b64 = await app.evaluate(({ nativeImage }) => { const w = 1600; const he = 1000; const b = Buffer.alloc(w * he * 4); for (let y = 0; y < he; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; const t = y > 600; b[i] = t ? 80 : 220 - y / 6; b[i + 1] = t ? 125 : 170; b[i + 2] = t ? 60 : 120; b[i + 3] = 255; } return nativeImage.createFromBitmap(b, { width: w, height: he }).toJPEG(85).toString('base64'); });
  await p.locator('#sfondoHomeFile').setInputFiles({ name: 'prato.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(p.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 10_000 });
  await p.screenshot({ path: join(SHOTS, 'v3498-confronto-prefs.png') });
  for (const tema of ['light', 'dark']) {
    await shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { theme: t } }), tema);
    await h.waitForTimeout(700);
    await h.bringToFront();
    await h.screenshot({ path: join(SHOTS, `v3498-confronto-home-${tema}.png`) });
  }
});
