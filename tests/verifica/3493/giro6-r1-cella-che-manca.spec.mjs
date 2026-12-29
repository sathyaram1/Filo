// In una riga più corta delle altre la cella vuota si può riempire: dal doppio clic e da «Modifica» il valore va nel file.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

for (const porta of ['doppio clic', '«Modifica»']) {
  test(`r1 — la cella vuota di una riga corta si riempie col ${porta}`, async ({ app }) => {
    const file = join(cartellaTemporanea('filo-g6-'), 'conti.csv');
    writeFileSync(file, 'voce;importo;nota\nA;12;x\nB;950\nC;3100;y\n');
    await app.evaluate(async (_e, p) => {
      const rq = process.mainModule.require;
      const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
    }, file);
    const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
    await davanti(app, page);
    const cella = page.locator('.lf-t-riga').nth(1).locator('.lf-t-cella').nth(2);
    if (porta === 'doppio clic') await cella.dblclick();
    else {
      await cella.click({ button: 'right' });
      await menuDi(page).locator('.sn-menu').getByText('Modifica', { exact: true }).first().click({ timeout: 5000 });
    }
    await expect(page.locator('.lf-t-riga input')).toBeVisible({ timeout: 4000 });
    await page.keyboard.type('nuova');
    await page.keyboard.press('Enter');
    await expect.poll(() => readFileSync(file, 'utf8')).toBe('voce;importo;nota\nA;12;x\nB;950;nuova\nC;3100;y\n');
  });
}
