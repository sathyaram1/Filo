// #4268 giro 3, r3: «fammi spazio» scritto mentre Filo sta già sistemando non apre un secondo piano con le stesse cose.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r3 chiesto a lavoro in corso: una proposta sola e un resoconto solo', async ({ app }) => {
  await computer(app, { lento: 900, cache: 0 });
  const casa = await home(app);
  await controlla(app);
  const p = messaggio(casa, 'proposta').first();
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(p.getByRole('button', { name: 'Ferma' })).toBeVisible();
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }));
  await expect(messaggio(casa, 'resoconto').first()).toBeVisible({ timeout: 20_000 });
  await expect(casa.getByRole('button', { name: 'Sistema tutto' })).toHaveCount(0);
});
