// #1265.1 giro 1 — mentre una riga aspetta i tasti, i modificatori tenuti premuti non spostano i ↺.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'tests', '.shots');
const PREFERENZE = 'filo://preferences/preferences.html';
const riga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"]`);
const chiedi = (app, valore) => app.evaluate((_e, v) => globalThis.SN_EXECUTE_FILO_ACTION(
  { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: v }, { sender: null }), valore);

test('r1 tenuti Ctrl, Alt e Shift mentre Traduci ascolta, il ↺ di Spiega resta dov\'era', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  const rip = riga(page, 'explain-selection').locator('.sc-ripristina');
  await expect(riga(page, 'explain-selection').locator('.sc-tasti')).toHaveText('Alt+Shift+E');
  await rip.scrollIntoViewIfNeeded();
  const xPrima = (await rip.boundingBox()).x;

  const tasti = riga(page, 'translate-selection').locator('.sc-tasti');
  await tasti.click();
  await expect(tasti).toHaveText('Premi i tasti…');
  await page.keyboard.down('Control');
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  try {
    await expect(tasti).toContainText('…');
    await expect(tasti).not.toHaveText('Premi i tasti…');
    mkdirSync(SHOTS, { recursive: true });
    await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'verifica-1265-1-modificatori.png') });
    expect(Math.abs((await rip.boundingBox()).x - xPrima), 'il ↺ di Spiega è scivolato coi modificatori tenuti').toBeLessThan(1);
  } finally {
    await page.keyboard.up('Shift');
    await page.keyboard.up('Alt');
    await page.keyboard.up('Control');
  }
});
