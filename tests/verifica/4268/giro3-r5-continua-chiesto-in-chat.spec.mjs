// #4268 giro 3, r5: fermato a metà e ripreso scrivendolo, la conferma dice ciò che resta da fare, non il piano intero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r5 tolti già 28 GB, la conferma di «continua» non li promette di nuovo', async ({ app }) => {
  await computer(app, { lento: 700 });
  const casa = await home(app);
  await controlla(app);
  const p = messaggio(casa, 'proposta');
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await p.getByRole('button', { name: 'Ferma' }).click();
  await expect(p).toContainText('Mi sono fermato a 28 GB');
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'sistema' }) }] }, { text: 'Riprendo.' }]);
  await casa.locator('#input').fill('continua');
  await casa.locator('#input').press('Enter');
  await expect.poll(() => confirmText(casa)).toMatch(/Sistemare il computer/);
  expect(await confirmText(casa)).not.toMatch(/libero 28 GB/);
});
