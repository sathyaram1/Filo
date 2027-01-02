// Tirare il cartellino per tutta la larghezza della barra la apre e la lascia aperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { barraAperta, puntoLinguetta } from '../../helpers/linguetta.mjs';

test('r1 tirato oltre la larghezza della barra, il cartellino la lascia aperta', async ({ openTab }) => {
  const ed = await openTab('filo://editor/editor.html');
  await expect(ed.locator('.pd-cartellino')).toBeVisible({ timeout: 6000 });
  await ed.waitForTimeout(500);
  const { x, y } = await puntoLinguetta(ed);
  await ed.mouse.move(x - 300, y + 10);
  await ed.mouse.move(x - 45, y + 10);
  await ed.mouse.down();
  await ed.mouse.move(x - 330, y + 10, { steps: 20 });
  await expect.poll(() => barraAperta(ed)).toBe(true);
  await ed.waitForTimeout(900);
  expect(await barraAperta(ed), 'col tasto ancora premuto').toBe(true);
  await ed.mouse.up();
  await ed.waitForTimeout(900);
  expect(await barraAperta(ed), 'lasciato').toBe(true);
});
