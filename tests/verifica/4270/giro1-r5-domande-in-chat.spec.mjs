import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer, MB } from './aiuto.mjs';

const chiede = (gruppo) => ({ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'trovati', ...(gruppo ? { gruppo } : {}) }) }] });
const scrivi = async (casa, t) => { await casa.locator('#input').fill(t); await casa.locator('#input').press('Enter'); };

test('r5: «ho password in giro?» guarda adesso, e non risponde di no con la lettura di ieri', async ({ app }) => {
  const pc = await computer(app);
  await pc.notteEMattina();
  pc.scrivi('Desktop/password.txt', 'banca 1234');
  const casa = await home(app);
  await modelloFinto(app, [chiede('password'), { text: 'Ho guardato.' }]);
  await scrivi(casa, 'ho password in giro?');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ho guardato.' }).first()).toBeVisible();
  await expect(casa.locator('.dash-salute-trovato')).toContainText('dal nome contiene password');
});

test('r5: «ho file doppi?» risponde dei file doppi, non di altro', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Archivio', 'Documents/Vecchie']) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  pc.scrivi('Desktop/password.txt', 'banca 1234');
  await pc.controlla();
  await pc.controlla();
  const casa = await home(app);
  await modelloFinto(app, [chiede(''), { text: 'Ecco.' }]);
  await scrivi(casa, 'ho file doppi?');
  await expect(casa.locator('.dash-salute-trovato').first()).toBeVisible();
  await expect(casa.locator('.dash-salute-trovato').first()).toContainText('copie identiche');
});
