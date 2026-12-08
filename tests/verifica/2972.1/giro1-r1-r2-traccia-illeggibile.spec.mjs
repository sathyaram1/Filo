// Verifica #2972.1 giro 1 — una traccia che non si legge: dopo un salvataggio a metà, riprovare non deve dare due copie
// delle tracce già salvate (r1), e la pagina che muore deve dire cosa è successo (r2).

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync } from 'node:fs';
import { premiNellaBarra } from '../../helpers/barra.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

test.beforeEach(async ({ app }) => {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    globalThis.__reg = rq(p.join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
    globalThis.__avvisi = [];
    for (const w of rq('electron').BrowserWindow.getAllWindows().filter((x) => x._filoTabs)) {
      const send = w.webContents.send.bind(w.webContents);
      w.webContents.send = (canale, dato) => { if (canale === 'shell:toast') globalThis.__avvisi.push(dato && dato.text); return send(canale, dato); };
    }
  });
});

const stato = (app) => app.evaluate(() => globalThis.__reg._perProve.stato());
const cartellaDownload = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
const tipi = (dir) => { try { return readdirSync(dir).filter((n) => n.endsWith('.webm')).map((n) => n.split(' ')[1]).sort(); } catch (_) { return []; } };
const blocca = (app, si) => app.evaluate((_e, s) => globalThis.__reg._perProve.sistema(s ? { illeggibili: ['telecamera'] } : null), si);
const avvisi = (app) => app.evaluate(() => globalThis.__avvisi);

async function registra(app) {
  await premiNellaBarra(app, 'registra');
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!p; }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => { const b = await app.evaluate(() => globalThis.__reg._perProve.byteUtili()); return b.schermo > 0 && b.telecamera > 0; },
    { timeout: 30_000 }).toBe(true);
  return p;
}

async function uccidi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('filo://registra/')).webContents;
    process.kill(wc.getOSProcessId(), 'SIGKILL');
  });
  await expect.poll(() => stato(app), { timeout: 20_000 }).toBeNull();
}

test('r1 riprovando dal riquadro dopo il salvataggio non riuscito, lo schermo già salvato non si salva una seconda volta', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const p = await registra(app);
  await blocca(app, true);
  try {
    await p.locator('#ferma').click();
    await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
    await p.locator('#salva').click();
    await expect(p.locator('#nota')).toHaveText('Non sono riuscito a salvare: riprova.', { timeout: 20_000 });
  } finally {
    await blocca(app, false);
  }
  await p.locator('#salva').click();
  await expect(p.locator('#salvati')).toBeVisible({ timeout: 20_000 });
  // Una registrazione, una copia per traccia.
  expect(tipi(dir)).toEqual(['schermo', 'telecamera']);
});

test('r1 una telecamera che non si legge mai più non fa salvare lo schermo di nuovo a ogni riapertura', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await registra(app);
  await blocca(app, true);
  try {
    await uccidi(app);
    await expect.poll(() => tipi(dir), { timeout: 10_000 }).toEqual(['schermo']);
    // Due riaperture di Filo con la telecamera ancora illeggibile.
    await app.evaluate(() => globalThis.__reg.recupera());
    await app.evaluate(() => globalThis.__reg.recupera());
    expect(tipi(dir)).toEqual(['schermo']);
  } finally {
    await blocca(app, false);
  }
});

test('r2 la pagina che muore con una traccia che non si legge: Filo dice che lo schermo è nei Download e la telecamera no', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await registra(app);
  await blocca(app, true);
  try {
    await uccidi(app);
    await expect.poll(() => tipi(dir), { timeout: 10_000 }).toEqual(['schermo']);
    await expect.poll(() => avvisi(app), { timeout: 10_000, message: 'nessun avviso dopo la pagina morta' }).toHaveLength(1);
  } finally {
    await blocca(app, false);
  }
});
