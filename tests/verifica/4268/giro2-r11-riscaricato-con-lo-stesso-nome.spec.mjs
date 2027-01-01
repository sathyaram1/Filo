// #4268 giro 2, r11: un installatore tolto e riscaricato con lo stesso nome non risulta tolto se è ancora dov'era.
import { test, expect } from '../../fixtures/electron.mjs';
import { utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r11 ciò che il resoconto dice tolto non è più in Download', async ({ app }) => {
  const pc = await computer(app, { avvii: [], installatori: [{ file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4.1.0', peso: 6 }] });
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toHaveCount(1, { timeout: 20_000 });
  expect(pc.c('Blender-setup.exe')).toBe(false);
  const f = join(pc.dir, 'Blender-setup.exe');
  writeFileSync(f, 'riscaricato');
  utimesSync(f, new Date(Date.now() - 2 * 86400000), new Date(Date.now() - 2 * 86400000));
  await app.evaluate(async () => { globalThis.__salute.liberi = 3 * 1024 ** 3; await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }); });
  await messaggio(casa, 'proposta').nth(1).getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toHaveCount(2, { timeout: 20_000 });
  const detto = await messaggio(casa, 'resoconto').nth(1).innerText();
  expect(pc.c('Blender-setup.exe') && /6 GB (sono|li ho messi) da parte/.test(detto), detto).toBe(false);
});
