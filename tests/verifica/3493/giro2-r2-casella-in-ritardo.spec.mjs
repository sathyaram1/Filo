// #3493 giro 2 — la casella ha sempre il suo posto sotto il file, anche se l'Aiuto arriva dopo il file (macchina carica) o
// se la chat è stata chiusa con ✕.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, casella } from './aiuti.mjs';

const coperto = (page) => page.evaluate(() => Math.round(document.querySelector('.cd-area').getBoundingClientRect().bottom - document.querySelector('.sn-sidebar-casella').getBoundingClientRect().top));

test('r2 l\'Aiuto che arriva dopo il file non copre le ultime righe né le proposte', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'dati.py');
  writeFileSync(file, Array.from({ length: 120 }, (_, i) => `x${i} = ${i}`).join('\n'));
  const page = await apri(app, file);
  await page.waitForTimeout(800);
  expect(await coperto(page), 'aperto di solito').toBeLessThanOrEqual(2);
  await page.addInitScript(() => {
    const da = Date.now();
    let vero;
    Object.defineProperty(window, 'SN_SIDEBAR', { configurable: true, get: () => (Date.now() - da < 2500 ? undefined : vero), set: (x) => { vero = x; } });
  });
  await page.reload();
  await casella(page).waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/giro2-r2.png' }).catch(() => {});
  expect(await coperto(page), 'con l\'Aiuto in ritardo').toBeLessThanOrEqual(2);
});
