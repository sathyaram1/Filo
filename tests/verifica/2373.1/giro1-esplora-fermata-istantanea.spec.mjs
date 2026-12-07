// Verifica #2373.1 giro 1: fermata nello stesso istante in cui la registrazione parte (lo stesso comando ripetuto).
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { premiNellaBarra } from '../../helpers/barra.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

test('fermata a zero millisecondi: ciò che il riquadro offre si salva, ed è un video vero', async ({ app }) => {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    globalThis.__reg = rq(rq('node:path').join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
  });
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await premiNellaBarra(app, 'registra');
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!p; }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  // Il main ferma appena la pagina dice «partita»: prima che un solo pezzo sia arrivato.
  await app.evaluate(() => {
    const id = setInterval(() => {
      const s = globalThis.__reg._perProve.stato();
      if (s && s.fase === 'registra') { clearInterval(id); globalThis.__reg.ferma({ via: 'prova' }); }
    }, 1);
  });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  const offerte = await p.locator('#scelte .scelta').evaluateAll((l) => l.map((b) => b.dataset.traccia));
  console.log('[verifica] offerte', offerte, 'nota', await p.locator('#nota').textContent());
  expect(offerte.length).toBeGreaterThan(0);
  await p.locator('#salva').click();
  await expect(p.locator('#salvati')).toBeVisible({ timeout: 20_000 });
  const file = readdirSync(dir).filter((n) => n.endsWith('.webm')).sort();
  console.log('[verifica] salvati', file);
  for (const f of file) {
    const d = await app.evaluate(async ({ BrowserWindow }, b64) => {
      const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, partition: 'prova-decodifica' } });
      try {
        await w.loadURL('about:blank');
        return await w.webContents.executeJavaScript(`new Promise((ok) => {
          const v = document.createElement('video'); v.muted = true; v.src = 'data:video/webm;base64,${b64}';
          document.body.appendChild(v); v.onerror = () => ok({ errore: String(v.error && v.error.message) }); v.play().catch(() => {});
          setTimeout(() => ok({ video: v.webkitVideoDecodedByteCount, audio: v.webkitAudioDecodedByteCount }), 2500);
        })`, true);
      } finally { w.destroy(); }
    }, readFileSync(join(dir, f)).toString('base64'));
    console.log('[verifica]', f, JSON.stringify(d));
    if (!/audio/.test(f)) expect(d.video, f).toBeGreaterThan(0);
  }
});
