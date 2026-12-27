// #3493 giro 2 — un file di testo semplice si riapre dov'eri, come fanno le altre forme.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, chiudi } from './aiuti.mjs';

test('r1 un .txt lungo si riapre alla riga dov\'era rimasto', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'lettera.txt');
  writeFileSync(file, Array.from({ length: 300 }, (_, i) => `frase numero ${i}`).join('\n'));
  const alto = (p) => p.evaluate(() => window.__filoCodice.vista().scorre.scrollTop);
  let page = await apri(app, file);
  await page.waitForTimeout(500);
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => alto(page)).toBeGreaterThan(1000);
  await page.waitForTimeout(1200);
  await chiudi(app, page);
  page = await apri(app, file);
  await expect.poll(() => alto(page), { timeout: 5000 }).toBeGreaterThan(1000);
});
