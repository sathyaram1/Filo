// Il tasto destro su un PDF offre «Dimensione reale (ora 150%)»: sceglierla deve cambiare la misura del foglio.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { finestraASchermo } from '../../helpers/gestiVeri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

test('r2 «Dimensione reale» porta il foglio alla sua misura vera', async ({ app }) => {
  await home(app);
  await finestraASchermo(app);
  const file = join(cartellaTemporanea('misura-'), 'foglio.pdf');
  writeFileSync(file, pdf([['Una pagina qualunque']]));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  let p = null;
  await expect.poll(async () => {
    const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId);
    p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('filo://pdf/'));
    return Boolean(p);
  }, { timeout: 15_000 }).toBe(true);
  const foglio = p.locator('.page').first();
  await expect(foglio.locator('canvas')).toBeVisible({ timeout: 15_000 });
  const largo = () => foglio.evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await expect.poll(largo).toBeGreaterThan(900);
  await foglio.click({ button: 'right', position: { x: 10, y: 10 } });
  const m = menuDi(p);
  await m.scegli('Dimensione reale');
  await m.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Dimensione reale' }).first().click();
  // Il foglio è largo 595 o 612 punti tipografici: a misura vera fra 793 e 816 pixel.
  await expect.poll(largo, { timeout: 4000 }).toBeLessThan(830);
});
