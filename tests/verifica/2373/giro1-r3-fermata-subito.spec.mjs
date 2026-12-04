// Verifica #2373 giro 1, rilievo 3: fermata entro il primo secondo, il riquadro offre schermo e telecamera ma «Salva»
// lascia solo l'audio, senza dirlo. Quello che il riquadro offre si salva, o il riquadro dice perché non c'è.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { premiNellaBarra } from '../../helpers/barra.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const cartellaDownload = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
function registrazioni(dir) {
  try { return readdirSync(dir).filter((n) => n.endsWith('.webm')).sort(); } catch (_) { return []; }
}

const decodifica = (app, file) => app.evaluate(async ({ BrowserWindow }, b64) => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, partition: 'prova-decodifica' } });
  try {
    await w.loadURL('about:blank');
    return await w.webContents.executeJavaScript(`new Promise((ok) => {
      const v = document.createElement('video');
      v.muted = true;
      v.src = 'data:video/webm;base64,${b64}';
      document.body.appendChild(v);
      v.onerror = () => ok({ errore: String(v.error && v.error.message) });
      v.play().catch(() => {});
      setTimeout(() => ok({ video: v.webkitVideoDecodedByteCount, audio: v.webkitAudioDecodedByteCount }), 2500);
    })`, true);
  } finally { w.destroy(); }
}, readFileSync(file).toString('base64'));

test('r3 fermata subito dopo l\'avvio: lo schermo e la telecamera offerti dal riquadro finiscono nei Download', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => !w.isClosed() && w.url().startsWith('filo://registra/')) || null; return !!p; },
    { timeout: 15_000 }).toBe(true);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await p.waitForTimeout(200);
  await p.locator('#ferma').click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  const offerte = await p.locator('#scelte .scelta[aria-pressed="true"]').evaluateAll((l) => l.map((b) => b.dataset.traccia));
  await p.locator('#salva').click();
  await expect(p.locator('#salvati')).toBeVisible({ timeout: 20_000 });
  const salvati = registrazioni(dir);
  for (const t of ['schermo', 'telecamera']) {
    if (!offerte.includes(t)) continue;
    const f = salvati.find((n) => n.startsWith(`Registrazione ${t} `));
    expect(f, `${t} offerto e tenuto, ma nei Download c'è solo: ${salvati.join(', ')}`).toBeTruthy();
    const d = await decodifica(app, join(dir, f));
    expect(d.video, f).toBeGreaterThan(0);
  }
});
