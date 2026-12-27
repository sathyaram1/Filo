// #3493 giro 2 — un file aperto si toglie dall'elenco dei documenti dell'Editor, come prima del lettore.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

test('r6 un file nel menu dei documenti si toglie dall\'elenco, col tasto accanto o col tasto destro', async ({ app, openTab }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'riservato.txt');
  writeFileSync(file, 'uno\n');
  await apri(app, file);
  const ed = await openTab('filo://editor/editor.html');
  await davanti(app, ed);
  await ed.locator('#docSwitch').click();
  const voce = ed.locator('.ed-file-item', { hasText: 'riservato.txt' });
  await expect(voce).toBeVisible({ timeout: 8000 });
  await voce.hover();
  const accanto = voce.locator('button');
  if (await accanto.count()) await accanto.first().click();
  else {
    await voce.click({ button: 'right' });
    await menuDi(ed).locator('.sn-menu [aria-label*="ogli"], .sn-menu .sn-menu-item:has-text("ogli")').first().click({ timeout: 5000 });
  }
  await expect(voce).toHaveCount(0);
});
