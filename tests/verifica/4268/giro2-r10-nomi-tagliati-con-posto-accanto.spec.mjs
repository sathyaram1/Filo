// #4268 giro 2, r10: nel riquadro il nome di un file usa lo spazio vuoto accanto prima di accorciarsi.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r10 un nome di installatore normale si legge intero', async ({ app }) => {
  await computer(app, { avvii: [], installatori: [{ file: 'BlenderSetup-4.1.0-win64.exe', prodotto: 'Blender', versione: '4.1.0', peso: 6 }] });
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').locator('.filo-spiega').click();
  const nome = casa.locator('.filo-spiega-riquadro .dash-salute-riga', { hasText: 'BlenderSetup' }).locator('.dash-salute-nome');
  await expect(nome).toBeVisible();
  const [largo, vero] = await nome.evaluate((e) => [e.clientWidth, e.scrollWidth]);
  expect(vero).toBeLessThanOrEqual(largo);
});
