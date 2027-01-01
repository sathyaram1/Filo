// #4268 giro 2, r7: se il riassunto è partito, il riquadro non dice che al modello non è andato niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r7 il modello ha letto il riassunto ma ha risposto male: il riquadro lo dice', async ({ app }) => {
  await computer(app);
  await app.evaluate(() => {
    const prima = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (a) => ({ ...(await prima(a)), text: 'Certo! Ecco cosa farei.' });
  });
  const casa = await home(app);
  expect(await controlla(app)).toBe('detto');
  expect(await app.evaluate(() => globalThis.__salute.chiamate.length)).toBeGreaterThan(0);
  await messaggio(casa, 'proposta').locator('.filo-spiega').click();
  const riquadro = casa.locator('.filo-spiega-riquadro').last();
  await expect(riquadro).toContainText('Chrome');
  await expect(riquadro).not.toContainText('Al modello non è andato niente');
});
