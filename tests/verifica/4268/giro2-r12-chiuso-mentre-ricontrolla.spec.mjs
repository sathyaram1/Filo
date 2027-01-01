// #4268 giro 2, r12: Filo chiuso mentre ricontrolla il computer: alla riapertura la proposta ha ancora il suo pulsante.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r12 dopo la riapertura «Sistema tutto» c\'è ancora', async ({ app }) => {
  await computer(app);
  const casa = await home(app);
  await controlla(app);
  const p = messaggio(casa, 'proposta');
  await app.evaluate((_e, t) => globalThis.SN_SALUTE_MAIN.imposta({ adesso: () => t, leggi: () => new Promise(() => {}) }), Date.now() + 86400000);
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(p).toContainText('Ricontrollo il computer');
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN._azzera()); // Filo chiuso e riaperto
  await casa.reload();
  await expect(p.getByRole('button', { name: 'Sistema tutto' })).toBeVisible({ timeout: 8000 });
});
