// #4268 giro 3, r4: il sì scritto in chat, con un lavoro breve: la risposta di Filo viene prima del resoconto, non dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r4 «Comincio.» sta sopra il resoconto', async ({ app }) => {
  await computer(app);
  const casa = await home(app);
  await controlla(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'sistema' }) }] }, { text: 'Comincio.' }]);
  await casa.locator('#input').fill('sì, fallo');
  await casa.locator('#input').press('Enter');
  await expect.poll(() => confirmText(casa)).toMatch(/quasi pieno/);
  await clickConfirm(casa, 'ok');
  await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 20_000 });
  const detto = casa.locator('.dash-bubble', { hasText: 'Comincio.' }).last();
  await expect(detto).toBeVisible();
  const [sopra, sotto] = [await detto.boundingBox(), await messaggio(casa, 'resoconto').boundingBox()];
  expect(sopra.y).toBeLessThan(sotto.y);
});
