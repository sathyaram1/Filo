// #2914.4 — su una finestra bassa il tasto destro su un tasto della griglia apre il menu e la colonna resta ferma.
// Il clic si fa col mouse sul punto visibile, come l'utente: `locator.click` porta prima il tasto tutto in vista, e il
// «+» tagliato dal bordo fa scorrere la colonna di 13 pixel per conto di Playwright, non della home.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

async function casaBassa(app, alta) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, h), alta);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

const posa = (page) => page.locator('#right').evaluate((c) => c.scrollTop);

test('#2914.4 — su una finestra bassa il tasto destro sui tasti della griglia e sul «+» non fa scorrere la colonna', async ({ app }) => {
  const page = await casaBassa(app, 520);
  // La prova vale solo se la colonna scorre e il «+» è tagliato dal bordo, il caso della segnalazione.
  const tagliato = await page.evaluate(() => {
    const c = document.getElementById('right');
    return c.scrollHeight > c.clientHeight && document.getElementById('altroPiu').getBoundingClientRect().bottom > c.getBoundingClientRect().bottom;
  });
  expect(tagliato, 'il «+» non è tagliato dal bordo della colonna').toBe(true);
  const punti = await page.evaluate(() => {
    const fondo = document.getElementById('right').getBoundingClientRect().bottom;
    return [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-altro-app')].map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.dataset.id || b.id, x: r.left + r.width / 2, y: (r.top + Math.min(r.bottom, fondo)) / 2 };
    });
  });
  expect(punti.map((p) => p.id)).toContain('altroPiu');
  const menu = menuDi(page);
  for (const p of punti) {
    await page.keyboard.press('Escape');
    await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await expect(menu.locator('.sn-menu-item:visible, .sn-menu-row-btn:visible, [role="menuitem"]:visible').first(), `il menu di ${p.id} non si apre`).toBeVisible();
    // Il difetto si vedeva entro un terzo di secondo: si guarda per mezzo secondo intero.
    const serie = [];
    for (let i = 0; i < 10; i++) { serie.push(await posa(page)); await page.waitForTimeout(50); }
    expect(serie.every((v) => v === 0), `col tasto destro su ${p.id} la colonna scorre: ${serie.join(',')}`).toBe(true);
  }
});
