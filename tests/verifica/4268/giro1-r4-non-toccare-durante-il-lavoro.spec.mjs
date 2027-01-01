// #4268 giro 1, r4: «non toccare Java» scritto mentre Filo lavora vale anche per il lavoro in corso.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r4 «non toccare Java» a lavoro partito: Java resta dov\'è', async ({ app }) => {
  test.setTimeout(90_000);
  const pc = await computer(app, { lento: 4000 });
  const casa = await home(app);
  await controlla(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'lascia', nome: 'Java' }) }] }, { text: 'Java resta dov\'è.' }]);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await casa.locator('#input').fill('non toccare Java');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Java resta dov\'è.' }).first()).toBeVisible();
  expect(pc.c('jre-8u202.exe'), 'la risposta arriva prima che tocchi a Java').toBe(true);
  await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 40_000 });
  expect(pc.c('jre-8u202.exe')).toBe(true);
});
