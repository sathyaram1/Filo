// Verifica #2786 giro 1, rilievo 1: aperto il «+» su una finestra bassa, i tasti fuori vista devono vedersi, non finire
// sotto l'orologio in fondo alla colonna con la sola X in vista.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

test('r1 aperto il «+», il Profilo che ci sta dentro si vede e si clicca senza scorrere a mano', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  const alta = await page.evaluate(() => innerHeight);
  expect(alta, 'la prova vuole una finestra bassa come quella di un portatile').toBeLessThanOrEqual(820);

  await page.locator('#altroPiu').click();
  const profilo = page.locator('#altroFuori .dash-altro-app[data-id="profilo"]');
  await expect(profilo).toBeVisible();
  await page.waitForTimeout(500);
  // Il punto al centro del Profilo deve essere il Profilo, non l'orologio che gli sta sopra.
  const sotto = await profilo.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { suo: !!n && b.contains(n), cosa: n ? (n.id || n.className || n.tagName) : null };
  });
  expect(sotto.suo, `al centro del Profilo c'è «${sotto.cosa}»`).toBe(true);
});
