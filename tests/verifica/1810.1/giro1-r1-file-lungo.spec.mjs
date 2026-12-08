// Verifica #1810.1 giro 1, rilievo 1: con il ricordo di un anno d'uso sul disco (5.000 siti, 30 indirizzi presi da
// altri ciascuno), un indirizzo nuovo non deve fermare il processo principale di Filo mentre il ricordo si riscrive.

import { expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron, test } from '@playwright/test';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, rmSync } from 'node:fs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { serverContato, visita } from '../../helpers/cacheContata.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function ricordoDiUnAnno() {
  const siti = {};
  for (let i = 0; i < 5000; i++) {
    const lista = [];
    for (let j = 0; j < 30; j++) lista.push(`https://cdn${j}-r${(i * 7 + j) % 900}.esempio-pubblicita.com`);
    siti[`https://sito${i}.esempio.it`] = lista;
  }
  return JSON.stringify({ siti });
}

// Il ritardo più lungo del processo principale in `ms` millisecondi: un timer ogni 10 ms che arriva tardi.
const ritardoMassimo = (app, ms, prima) => app.evaluate(async (_e, { ms: durata, prima: fai }) => {
  let max = 0;
  let ultimo = performance.now();
  const h = setInterval(() => { const n = performance.now(); max = Math.max(max, n - ultimo - 10); ultimo = n; }, 10);
  if (fai) (0, eval)(fai)();
  await new Promise((r) => setTimeout(r, durata));
  clearInterval(h);
  return Math.round(max);
}, { ms, prima });

test('r1 con il ricordo di un anno d\'uso, un indirizzo nuovo non ferma Filo mentre il ricordo si riscrive', async () => {
  test.setTimeout(120_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-verifica-1810-');
  writeFileSync(join(userData, 'cache-siti-terzi.json'), ricordoDiUnAnno());
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(() => !!globalThis.SN_CACHE_SITI), { timeout: 30_000 }).toBe(true);
    const url = `${srv.origin}/sito-lungo`;
    await visita(app, shell, srv, url, { chiudi: false });
    expect(await app.evaluate(() => globalThis.SN_CACHE_SITI.terziDi('https://sito42.esempio.it').length), 'il ricordo sul disco è stato letto').toBe(30);
    await new Promise((r) => setTimeout(r, 2500));
    const fermo = await ritardoMassimo(app, 3000, null);
    const wc = await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).id, url);
    const dopo = await ritardoMassimo(app, 3000,
      `() => globalThis.SN_CACHE_SITI.ricordaRichiesta({ webContentsId: ${wc}, url: 'https://nuovo-indirizzo.esempio-cdn.com/a.js', resourceType: 'script' })`);
    console.log('MISURA', { fermo, dopo, scritto: await app.evaluate((_e, f) => require('node:fs').statSync(f).mtimeMs > Date.now() - 4000, join(userData, 'cache-siti-terzi.json')) });
    expect(dopo, `ritardo più lungo del processo principale (a riposo: ${fermo} ms)`).toBeLessThan(50);
  } finally {
    await chiudiApp(app);
    await srv.chiudi();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
