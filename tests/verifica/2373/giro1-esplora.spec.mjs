// Verifica #2373 giro 1: le strade del riquadro finale che la prova del lavoro non percorre.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { premiNellaBarra } from '../../helpers/barra.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

test.beforeEach(async ({ app }) => {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    globalThis.__reg = rq(p.join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
  });
});

async function finestra(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => !w.isClosed() && w.url().startsWith('filo://registra/')) || null; return !!p; },
    { timeout: 15_000 }).toBe(true);
  return p;
}
const stato = (app) => app.evaluate(() => globalThis.__reg._perProve.stato());
const cartellaDownload = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
function registrazioni(dir) {
  try { return readdirSync(dir).filter((n) => n.endsWith('.webm')).sort(); } catch (_) { return []; }
}
const lavoro = (app) => app.evaluate(({ app: a }) => {
  const fs = process.mainModule.require('node:fs');
  try { return fs.readdirSync(process.mainModule.require('node:path').join(a.getPath('userData'), 'registrazioni')); } catch (_) { return []; }
});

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
      setTimeout(() => ok({ video: v.webkitVideoDecodedByteCount, audio: v.webkitAudioDecodedByteCount, larga: v.videoWidth }), 2500);
    })`, true);
  } finally { w.destroy(); }
}, readFileSync(file).toString('base64'));

async function registra(app, ms) {
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await p.waitForTimeout(ms);
  await p.locator('#ferma').click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  return p;
}

test('solo il microfono: un file solo, con l\'audio e senza video', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const p = await registra(app, 2500);
  await p.locator('#scelte .scelta[data-traccia="schermo"]').click();
  await p.locator('#scelte .scelta[data-traccia="telecamera"]').click();
  await p.screenshot({ path: join(SHOTS, 'v2373-solo-microfono.png') });
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(1, { timeout: 20_000 });
  const f = registrazioni(dir);
  expect(f).toHaveLength(1);
  expect(f[0]).toMatch(/^Registrazione audio /);
  const d = await decodifica(app, join(dir, f[0]));
  expect(d.audio).toBeGreaterThan(0);
  expect(d.video || 0).toBe(0);
});

test('schermo e telecamera senza microfono: due file muti', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const p = await registra(app, 2500);
  await p.locator('#scelte .scelta[data-traccia="microfono"]').click();
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  for (const f of registrazioni(dir)) {
    const d = await decodifica(app, join(dir, f));
    expect(d.video, f).toBeGreaterThan(0);
    expect(d.audio, f).toBe(0);
  }
});

test('fermata subito dopo l\'avvio: il file c\'è e si legge', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const p = await registra(app, 200);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: join(SHOTS, 'v2373-subito-riquadro.png') });
  console.log('[v2373] offerte', await p.locator('#scelte .scelta[aria-pressed="true"]').evaluateAll((l) => l.map((b) => b.dataset.traccia)));
  await p.locator('#salva').click();
  await p.waitForTimeout(4000);
  await p.screenshot({ path: join(SHOTS, 'v2373-subito-salvati.png') });
  console.log('[v2373] salvati', registrazioni(dir), await p.locator('#nota').textContent());
  await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  for (const f of registrazioni(dir)) {
    const d = await decodifica(app, join(dir, f));
    expect(d.errore, f).toBeUndefined();
    expect(d.video, f).toBeGreaterThan(0);
  }
});

test('scarta, annulla, scarta di nuovo: nessun file, nessun avanzo, e si riparte', async ({ app }) => {
  const dir = await cartellaDownload(app);
  let p = await registra(app, 1500);
  await p.locator('#scarta').click();
  await expect(p.locator('#scarta')).toHaveText('Annulla');
  await expect(p.locator('#salva')).toBeDisabled();
  await p.locator('#scarta').click();
  await expect(p.locator('#salva')).toBeEnabled();
  await p.locator('#scarta').click();
  await expect.poll(() => stato(app), { timeout: 15_000 }).toBeNull();
  expect(registrazioni(dir)).toEqual([]);
  expect(await lavoro(app)).toEqual([]);
  // Esc sulla scelta annulla, e un'altra registrazione parte.
  await premiNellaBarra(app, 'registra');
  p = await finestra(app);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  // La finestra si chiude sul keydown: il keyup non trova più la pagina.
  await p.keyboard.press('Escape').catch(() => {});
  await expect.poll(() => stato(app), { timeout: 15_000 }).toBeNull();
  p = await registra(app, 1000);
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
});

test('la barra premuta col riquadro finale aperto non apre una seconda registrazione', async ({ app }) => {
  const p = await registra(app, 1000);
  await premiNellaBarra(app, 'registra');
  await p.waitForTimeout(800);
  expect((await stato(app)).fase).toBe('fine');
  expect(app.windows().filter((w) => w.url().startsWith('filo://registra/'))).toHaveLength(1);
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
});
