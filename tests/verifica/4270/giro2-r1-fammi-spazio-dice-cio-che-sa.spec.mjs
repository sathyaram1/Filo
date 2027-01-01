import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer, MB } from './aiuto.mjs';

test('r1: «mi servono 40 GB» dopo la lettura del disco propone le copie già trovate', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Archivio', 'Downloads/Vecchie']) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  await pc.controlla();
  await pc.controlla();
  expect((await app.evaluate(() => globalThis.SN_SALUTE_MAIN.perPreferenze())).domande).toHaveLength(1);
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'guarda', gb: 40 }) }] }, { text: 'Ho guardato.' }]);
  await casa.locator('#input').fill('mi servono 40 GB');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ho guardato.' }).first()).toBeVisible();
  await expect(casa.locator('.dash-bubble', { hasText: 'copie identiche' }).first()).toBeVisible();
});
