// #3493 giro 1 — riaprendo una tabella si ritrova il punto dov'eri.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, chiudi } from './aiuti.mjs';

test('r9 una tabella riaperta torna alle righe che stavi guardando', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'misure.csv');
  writeFileSync(file, `campione;peso\n${Array.from({ length: 400 }, (_, i) => `C${i};${i}`).join('\n')}\n`);
  let page = await apri(app, file);
  const b = await page.locator('.lf-tabella').boundingBox();
  await page.mouse.move(b.x + 200, b.y + 200);
  await page.mouse.wheel(0, 3000);
  const dove = () => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.lf-tabella, .lf-tabella *')].map((x) => x.scrollTop)));
  await expect.poll(dove).toBeGreaterThan(1000);
  await page.waitForTimeout(3000); // la pagina ricorda il punto dopo una pausa
  const prima = await dove();
  await chiudi(app, page);
  page = await apri(app, file);
  await expect.poll(dove, { timeout: 6000 }).toBeGreaterThan(prima - 60);
});
