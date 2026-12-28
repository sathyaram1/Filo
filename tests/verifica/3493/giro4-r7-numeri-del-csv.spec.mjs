// La media e l'ordine di una colonna di un CSV italiano leggono «1.234» come milleduecentotrentaquattro.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';

async function apri(app) {
  const f = join(cartellaInCasa('filo-3493-'), 'spese.csv');
  writeFileSync(f, 'voce;importo\naffitto;1.234\nluce;950\ntetto;2.500\nauto;3.100\n');
  await home(app);
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, f);
  const p = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
  await p.getByText('3.100', { exact: true }).waitFor();
  await davanti(app, p);
  return p;
}

test('r7 il tasto destro sulla colonna dà la media giusta degli importi col punto delle migliaia', async ({ app }) => {
  const p = await apri(app);
  await p.getByText('importo', { exact: true }).first().click({ button: 'right' });
  const m = menuDi(p);
  await m.locator('.sn-menu').first().waitFor();
  await expect.poll(() => m.valuta(() => document.querySelector('.sn-menu').innerText), { timeout: 5000 }).toMatch(/1\.?946/);
});

test('r7 il clic sull\'intestazione ordina 950 prima di 1.234', async ({ app }) => {
  const p = await apri(app);
  await p.getByText('importo', { exact: true }).first().click();
  await expect.poll(() => p.locator('.lf-t-riga').allInnerTexts().then((x) => x.map((r) => (/950|1\.234|2\.500|3\.100/.exec(r) || [''])[0]).filter(Boolean)), { timeout: 5000 }).toEqual(['950', '1.234', '2.500', '3.100']);
});
