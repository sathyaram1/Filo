// #4268 giro 1, r6: dopo «Ferma» ciò che è già stato tolto si rimette dal messaggio, col pulsante o col tasto destro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r6 fermato a metà: dal messaggio si rimette ciò che è già tolto', async ({ app }) => {
  // La cache basta allo spazio che manca: l'installatore, il più pesante e quindi il primo, va da parte e può tornare.
  const pc = await computer(app, { lento: 1200, avvii: [], installatori: [{ file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4.1.0', peso: 40 }] });
  const casa = await home(app);
  await controlla(app);
  const p = messaggio(casa, 'proposta');
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await p.getByRole('button', { name: 'Ferma' }).click();
  await expect(p.getByRole('button', { name: 'Continua' })).toBeVisible({ timeout: 15_000 });
  expect(pc.c('Blender-setup.exe')).toBe(false);
  await p.locator('.filo-spiega').click();
  await casa.locator('.filo-spiega-riquadro .dash-salute-riga', { hasText: 'Blender' }).click({ button: 'right' });
  await expect.poll(async () => (await menuDi(casa).scritte()).length).toBeGreaterThan(0);
  const voci = [...await menuDi(casa).scritte(), ...await p.getByRole('button').allInnerTexts()];
  expect(voci.some((v) => /rimetti|annulla/i.test(v))).toBe(true);
});
