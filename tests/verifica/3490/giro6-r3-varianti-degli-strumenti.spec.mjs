// Giro 6, rilievo 3: nel «+», dove stanno di serie, Stampa e Gira la vista non hanno le varianti nel tasto destro.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

test('r3 il tasto destro su Gira la vista e Stampa offre le varianti', async ({ app }) => {
  await home(app);
  const file = join(cartellaTemporanea('giro6-'), 'dispensa.pdf');
  writeFileSync(file, pdf([['Una'], ['Due']]));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  let p = null;
  await expect.poll(async () => {
    const t = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const x = tm.tabs.find((y) => y.id === tm.activeId);
      return { id: x.id, url: x.url };
    });
    if (!t.url.includes('dispensa.pdf')) return false;
    return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
  }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('.page canvas').first()).toBeVisible({ timeout: 15_000 });
  await p.evaluate(() => document.querySelector('.pd-striscia').click());
  for (const [id, atteso] of [['gira', 'Gira dall\'altra parte'], ['stampa', 'Stampa solo la pagina']]) {
    if (!(await p.locator('html.pd-aperto').count())) await p.evaluate(() => document.querySelector('.pd-striscia').click());
    if (!(await p.locator('.pd-voce[data-elemento=gira]').isVisible())) await p.locator('.pd-piu').click();
    await p.locator(`.pd-voce[data-elemento=${id}]`).click({ button: 'right' });
    const menu = menuDi(p);
    await expect(menu.voce('Aggiungi al pannello')).toHaveCount(1);
    expect.soft(await menu.haVoce(atteso), `il tasto destro su «${id}» nel «+» offre «${atteso}»`).toBe(true);
    await p.keyboard.press('Escape');
    await expect(menu.voci).toHaveCount(0);
  }
});
