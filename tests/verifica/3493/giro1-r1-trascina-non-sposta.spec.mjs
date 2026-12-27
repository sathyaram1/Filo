// #3493 giro 1 — la selezione trascinata nella casella arriva a Filo e resta nel file.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, casella } from './aiuti.mjs';

const TESTO = 'Prima riga importante\nSeconda riga\n';

test('r1 trascinare una selezione nella casella non toglie quel testo dal file', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'nota.txt');
  writeFileSync(file, TESTO);
  const page = await apri(app, file);
  await page.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(0, 21); });
  const t = await page.evaluate(() => {
    const ta = window.__filoCodice.vista().textarea;
    const b = ta.getBoundingClientRect();
    const s = getComputedStyle(ta);
    return { x: b.x + parseFloat(s.paddingLeft) + 60, y: b.y + parseFloat(s.paddingTop) + 10 };
  });
  const c = await casella(page).boundingBox();
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x + 20, t.y + 40, { steps: 5 });
  await page.mouse.move(c.x + 60, c.y + 10, { steps: 12 });
  await page.mouse.up();
  await expect(casella(page)).toHaveValue(/Prima riga importante/);
  await page.waitForTimeout(1500); // il salvataggio da solo, se il testo se n'è andato
  expect(readFileSync(file, 'utf8')).toBe(TESTO);
});
