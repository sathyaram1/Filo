// Verifica #2821.1, giro 1, rilievo 1: dopo un clic su un risultato l'elenco aggiornato che compare sotto il puntatore
// fermo non sposta il centro su un altro risultato.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara } from './giro1-aiuto.mjs';

test('r1 scelto col clic, l\'elenco nuovo che compare sotto il puntatore fermo non sposta il centro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { page, campo } = await prepara(app, openTab);
  const sotto = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  const box = await sotto.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  await campo.press('e');
  await page.mouse.down();
  await page.mouse.up();
  await page.evaluate(() => { window.__sceltaVai = window.__vai.length; });
  await expect(sotto).toHaveCount(0, { timeout: 8_000 });
  await page.waitForTimeout(1500);
  const { vai, da } = await page.evaluate(() => ({ vai: window.__vai, da: window.__sceltaVai }));
  expect(vai.slice(da).filter((v) => v.chat !== 'c190'), 'il centro resta su quello cliccato').toEqual([]);
});
