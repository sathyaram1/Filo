// Verifica #1265.1 giro 2: la sezione delle scorciatoie a riposo, per il confronto con main.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'tests', '.shots');

test('a riposo, con Spiega cambiata', async ({ app, openTab }) => {
  expect((await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: 'Spiega: Alt+Shift+E' }, { sender: null }))).executed).toBe(true);
  const page = await openTab('filo://preferences/preferences.html');
  const r = page.locator('#scorciatoieFilo .sc-riga[data-azione="explain-selection"] .sc-ripristina');
  await expect(r).toBeVisible();
  await r.scrollIntoViewIfNeeded();
  const t = page.locator('#scorciatoieFilo .sc-riga[data-azione="explain-selection"] .sc-tasti');
  const distanza = (await r.boundingBox()).x - ((await t.boundingBox()).x + (await t.boundingBox()).width);
  console.log('distanza tasti-↺', distanza);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'v1265-1-riposo.png') });
});
