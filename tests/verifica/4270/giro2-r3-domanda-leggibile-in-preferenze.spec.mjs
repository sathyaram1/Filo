import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r3: con una cartella dal nome lungo la domanda in Preferenze si legge ancora', async ({ app, openTab }) => {
  const pc = await computer(app);
  const nome = 'Pratiche 2023 contabilità e dichiarazioni dei redditi dello studio, versione definitiva controllata e firmata da tutti';
  for (const d of [`Archivio/${nome}`, `Downloads/${nome} (1)`]) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  await pc.controlla();
  await pc.controlla();
  const pref = await openTab('filo://preferences/preferences.html#sec-salute');
  const testo = pref.locator('.salute-domanda .mem-testo');
  await expect(testo).toBeVisible();
  expect((await testo.boundingBox()).width).toBeGreaterThan(200);
});
