// #3493 giro 1 — il tasto destro su un link a un file vicino parla di quel file, non di un indirizzo interno.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri, vociDelDestro } from './aiuti.mjs';

test('r7 «Apri in nuova tab» su un link del Markdown apre il file vicino', async ({ app }) => {
  const dir = cartellaTemporanea('filo-3493-');
  writeFileSync(join(dir, 'LEGGIMI.md'), '# Le misure\n\nLeggi [lo script](analisi.py).\n');
  writeFileSync(join(dir, 'analisi.py'), 'print(1)\n');
  const page = await apri(app, join(dir, 'LEGGIMI.md'));
  const voci = await vociDelDestro(page, page.locator('.lf-md a', { hasText: 'lo script' }));
  const menu = menuDi(page);
  expect(await menu.valuta(() => document.querySelector('.sn-menu').innerText)).not.toContain('codice.html');
  const apre = voci.findIndex((v) => /^Apri/.test(v));
  expect(apre).toBeGreaterThanOrEqual(0);
  await menu.locator(`[aria-label="${voci[apre]}"]`).first().click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getTitle()).join())).toContain('analisi.py');
});
