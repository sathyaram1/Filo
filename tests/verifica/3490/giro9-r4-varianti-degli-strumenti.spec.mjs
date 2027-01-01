import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri } from './aiuti.mjs';

test('r4 — nel «+» il tasto destro su Gira la vista e su Stampa offre le varianti', async ({ app }) => {
  await home(app);
  const p = await apri(app, [{ testi: [[72, 700, 14, 'Una']] }, { testi: [[72, 700, 14, 'Due']] }]);
  for (const [id, atteso] of [['gira', 'Gira dall\'altra parte'], ['stampa', 'Stampa solo la pagina']]) {
    if (!(await p.locator('html.pd-aperto').count())) await p.evaluate(() => document.querySelector('.pd-striscia').click());
    if (!(await p.locator('.pd-voce[data-elemento=gira]').isVisible())) await p.locator('.pd-piu').click();
    await p.locator(`.pd-voce[data-elemento=${id}]`).click({ button: 'right' });
    const menu = menuDi(p);
    await expect(menu.voce('Aggiungi al pannello')).toHaveCount(1);
    expect.soft(await menu.haVoce(atteso), `«${id}» nel «+» offre «${atteso}»`).toBe(true);
    await p.keyboard.press('Escape');
    await expect(menu.voci).toHaveCount(0);
  }
});
