// #4268 giro 2, r8: passati i 30 giorni «Annulla» riaccende i programmi e dice il vero sui file, che non ci sono più.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r8 a custodia scaduta «Annulla» non manda a cercare i file in Preferenze', async ({ app }) => {
  await computer(app, { liberi: 300, cache: 0, avvii: ['Steam', 'Spotify', 'Teams'] });
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = messaggio(casa, 'resoconto');
  await expect(r.getByRole('button', { name: 'Annulla' })).toBeVisible({ timeout: 20_000 });
  await app.evaluate((_e, t) => globalThis.SN_SALUTE_MAIN.imposta({ adesso: () => t }), Date.now() + 32 * 86400000);
  await controlla(app);
  await r.getByRole('button', { name: 'Annulla' }).click();
  await expect(r).toContainText('Ho rimesso 3 programmi');
  await expect(r).not.toContainText('riprova da Preferenze');
});
