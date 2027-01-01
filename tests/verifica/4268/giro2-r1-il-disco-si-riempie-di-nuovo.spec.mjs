// #4268 giro 2, r1: sistemato una volta, mesi dopo il disco torna quasi pieno e Filo lo deve dire di nuovo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r1 dopo il sì il disco va a posto, mesi dopo si riempie di nuovo: la proposta torna', async ({ app }) => {
  await computer(app);
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 20_000 });
  const fra = (mesi, gb) => app.evaluate((_e, [t, l]) => {
    globalThis.__salute.liberi = l;
    globalThis.SN_SALUTE_MAIN.imposta({ adesso: () => t });
  }, [Date.now() + mesi * 31 * 86400000, gb * 1024 ** 3]);
  await fra(2, 200);
  expect(await controlla(app)).toBe('niente');
  await fra(5, 4);
  expect(await controlla(app)).toBe('detto');
});
