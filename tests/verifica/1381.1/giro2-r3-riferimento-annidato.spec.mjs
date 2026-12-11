// #1381.1 giro 2, rilievo 3: una conversazione che conteneva a sua volta una conversazione trascinata, trascinata in
// una terza, si vede nella domanda come due riferimenti invece di uno.

import { test, expect } from '../../fixtures/electron.mjs';
import { configura, conversazione, apriPronta, chiedi, chiamate } from './aiuto.mjs';

async function trascina(page, titolo) {
  const v = page.locator('.cp-voce[data-id]', { hasText: titolo });
  await v.hover();
  await page.waitForTimeout(600);
  await v.dragTo(page.locator('#domanda'));
}

test('r3 una conversazione trascinata resta un riferimento solo anche se ne conteneva un\'altra', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await conversazione(app, 'Prima', [['Domanda A', 'Risposta A']]);
  const page = await apriPronta(openTab, 'nuova');
  await trascina(page, 'Prima');
  await chiedi(page, 'Seconda conv');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  await expect(page.locator('.cp-risposta').first()).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });

  await page.locator('#nuova').click();
  await trascina(page, 'Seconda conv');
  await expect(page.locator('#riferimenti .cp-rif')).toHaveCount(1);
  await chiedi(page, 'Terza');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(page.locator('.cp-turno .cp-domanda .cp-rif b')).toHaveText(['Seconda conv']);
});
