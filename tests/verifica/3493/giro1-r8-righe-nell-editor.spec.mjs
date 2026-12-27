// #3493 giro 1 — le righe scelte di una tabella arrivano nell'Editor come tabella.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

test('r8 le righe copiate dalla tabella e incollate nell\'Editor restano in colonne', async ({ app, openTab }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'misure.csv');
  writeFileSync(file, 'campione;peso;luogo\nA;12,5;Trento\nB;9,1;Pisa\nC;16,6;Bologna\n');
  const page = await apri(app, file);
  const righe = page.locator('.lf-t-riga');
  await righe.nth(0).locator(':scope > *').first().click();
  await righe.nth(2).locator(':scope > *').first().click({ modifiers: ['Shift'] });
  await page.keyboard.press('Control+c');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Pisa');
  const editor = await openTab('filo://editor/editor.html');
  await editor.locator('#doc').click();
  await editor.keyboard.press('Control+v');
  await expect(editor.locator('#doc')).toContainText('Pisa');
  await expect(editor.locator('#doc table tr, #doc [role=row]')).toHaveCount(4);
});
