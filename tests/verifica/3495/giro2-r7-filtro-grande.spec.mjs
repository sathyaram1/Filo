// #3495 giro 2, r7 — un filtro su migliaia di descrizioni diverse si ritrova riaprendo il file, come gli altri.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const lettore = (app) => aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');

test('r7 riaprendo un elenco lungo il filtro scritto a parole è ancora lì', async ({ app }) => {
  test.setTimeout(180000);
  const file = join(cartellaInCasa('filo-foglio-'), 'movimenti.csv');
  const righe = Array.from({ length: 90000 }, (_, i) => `${i % 2 ? 'Pagamento carta in negozio' : 'Bonifico in entrata cliente'} ${100000 + i};${i % 90},50`);
  writeFileSync(file, `Descrizione;Importo\n${righe.join('\n')}\n`);
  await home(app);
  await apriCon(app, file);
  let page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('50.000 righe', { timeout: 30000 });
  await page.locator('.fg-t', { hasText: 'Descrizione' }).click({ button: 'right' });
  await menuDi(page).scegli('Filtra');
  await expect(page.locator('.fg-valore').first()).toBeVisible({ timeout: 30000 });
  await page.keyboard.type('pagamento');
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  await expect(page.locator('#stato')).toContainText('45.000 di 90.000 righe', { timeout: 30000 });
  await page.waitForTimeout(3000); // il salvataggio della vista è ritardato

  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.closeTab(t.activeId);
  });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://foglio/'))).toBe(false);
  await apriCon(app, file);
  page = await lettore(app);
  await expect(page.locator('#stato')).toContainText('45.000 di 90.000 righe', { timeout: 30000 });
});
