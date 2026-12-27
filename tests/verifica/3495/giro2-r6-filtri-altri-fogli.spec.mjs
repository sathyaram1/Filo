// #3495 giro 2, r6 — i filtri del secondo foglio seguono il loro titolo quando il file ha preso una colonna nuova.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { xlsx } from '../../helpers/fogliFinti.mjs';

const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const lettore = (app) => aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');

const RIASSUNTO = { nome: 'Riassunto', righe: [['Voce', 'Euro'], ['Spesa', 100], ['Luce', 50]] };
const SPESE = [['Negozio', 'Euro'], ['CONAD', 10], ['Bar', 20], ['CONAD', 30], ['Edicola', 40]];

test('r6 il filtro su «Negozio» nel secondo foglio resta su «Negozio» dopo che Excel ha aggiunto una colonna', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'spese.xlsx');
  writeFileSync(file, xlsx([RIASSUNTO, { nome: 'Spese', righe: SPESE }]));
  await home(app);
  await apriCon(app, file);
  let page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('2 righe');
  await page.locator('.fg-linguetta', { hasText: 'Spese' }).click();
  await expect(page.locator('#stato')).toContainText('4 righe');
  await page.locator('.fg-corpo .fg-c', { hasText: 'CONAD' }).first().click({ button: 'right' });
  await menuDi(page).scegli('Mostra solo');
  await expect(page.locator('#stato')).toContainText('2 di 4 righe');
  await page.locator('.fg-linguetta', { hasText: 'Riassunto' }).click();
  await expect(page.locator('#stato')).toContainText('2 righe');
  await page.waitForTimeout(1500); // il salvataggio della vista è ritardato

  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.closeTab(t.activeId);
  });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://foglio/'))).toBe(false);
  writeFileSync(file, xlsx([RIASSUNTO, { nome: 'Spese', righe: SPESE.map((r, i) => [i ? `nota ${i}` : 'Nota', ...r]) }]));

  await apriCon(app, file);
  page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('2 righe');
  await page.locator('.fg-linguetta', { hasText: 'Spese' }).click();
  await expect(page.locator('#stato')).toContainText('2 di 4 righe');
  await expect(page.locator('.fg-corpo .fg-c', { hasText: 'CONAD' })).toHaveCount(2);
});
