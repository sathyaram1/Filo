// Verifica #1265, giro 1, rilievo 1: il ↺ della riga che aspetta i tasti si sposta quando l'ascolto comincia e
// quando finisce, e il primo clic su di lui va perso.
import { test, expect } from '../../fixtures/electron.mjs';

const PREFERENZE = 'filo://preferences/preferences.html';
const chiedi = (app, valore) => app.evaluate((_e, v) => globalThis.SN_EXECUTE_FILO_ACTION(
  { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: v }, { sender: null }), valore);
const scelte = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).scorciatoie || {});
const riga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"]`);

test('r1 cliccati i tasti di Traduci, il primo clic sul suo ↺ la rimette di serie, e il ↺ non si sposta', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Traduci: Alt+Shift+T')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  const tasti = riga(page, 'translate-selection').locator('.sc-tasti');
  const rip = riga(page, 'translate-selection').locator('.sc-ripristina');
  await expect(tasti).toHaveText('Alt+Shift+T');
  await rip.scrollIntoViewIfNeeded();
  const xPrima = (await rip.boundingBox()).x;

  await tasti.click();
  await expect(riga(page, 'translate-selection')).toHaveClass(/sc-registra/);
  expect(Math.abs((await rip.boundingBox()).x - xPrima), 'il ↺ si è spostato quando la riga ha cominciato ad ascoltare').toBeLessThan(1);

  await rip.click();
  await expect(tasti).toHaveText('Alt+T');
  await expect.poll(async () => (await scelte(app))['translate-selection'] || '').toBe('');
});
