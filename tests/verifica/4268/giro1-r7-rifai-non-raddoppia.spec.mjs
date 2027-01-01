// #4268 giro 1, r7: «Rifai» non riscrive i numeri del primo resoconto e non ripete la domanda già fatta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r7 Annulla e poi Rifai: il primo resoconto tiene i suoi numeri, la domanda è una', async ({ app }) => {
  test.setTimeout(60_000);
  await computer(app);
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = messaggio(casa, 'resoconto').first();
  await expect(r).toContainText('Avevi 3 GB liberi', { timeout: 20_000 });
  await expect(messaggio(casa, 'dubbio')).toHaveCount(1);
  await r.getByRole('button', { name: 'Annulla' }).click();
  await r.getByRole('button', { name: 'Rifai' }).click();
  await expect.poll(() => casa.locator('.dash-salute').getByRole('button', { name: 'Annulla' }).count()).toBeGreaterThan(0);
  await casa.waitForTimeout(1500); // il messaggio in più, se c'è, arriva dopo
  await expect(r).toContainText('Avevi 3 GB liberi');
  await expect(messaggio(casa, 'dubbio')).toHaveCount(1);
});
