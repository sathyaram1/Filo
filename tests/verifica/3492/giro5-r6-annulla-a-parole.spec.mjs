// Verifica #3492 giro 5, rilievo 6: una correzione chiesta a parole si toglie con un solo Ctrl+Z.
import { test, expect } from '../../fixtures/electron.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';
import { apri, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r6 un Ctrl+Z riporta com\'erano tutte le frasi cambiate da una richiesta', async ({ app }) => {
  await trascrizioneFinta(app);
  const p = await apri(app, vocale(100));
  await trascrivi(p);
  const conta = async (nome) => (await p.locator('#scorre').innerText()).split(nome).length - 1;
  const prima = await conta('Ferrari');
  expect(prima).toBeGreaterThan(1);
  await modelloFinto(app, [{ text: '{"text":"Corretto.","formatta":[{"op":"correggi","cerca":"Ferrari","con":"Ferraro"}]}' }]);
  await p.locator('#chiedi').fill('è Ferraro, non Ferrari');
  await p.keyboard.press('Enter');
  await expect.poll(() => conta('Ferraro')).toBe(prima);
  await p.locator('#onda').click();
  await p.keyboard.press('Control+z');
  await expect.poll(() => conta('Ferrari')).toBe(prima);
});
