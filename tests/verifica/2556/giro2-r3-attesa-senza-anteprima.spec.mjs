// #2556 punto 7: spenta l'anteprima, la sua attesa non può fare niente. Come le altre coppie della stessa pagina
// (la misura dell'anteprima delle schede), il campo si spegne con lei.
import { test, expect } from '../../fixtures/electron.mjs';

test('r3 con l\'anteprima spenta il campo dell\'attesa non resta modificabile', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html#sec-tasto-destro');
  const acceso = pref.locator('#menuIconeAnteprimaAccesa');
  const attesa = pref.locator('#menuIconeAnteprima');
  await expect(acceso).toBeAttached();
  await expect(attesa).toBeEnabled();
  await acceso.evaluate((e) => { if (e.checked) e.click(); });
  await expect(acceso).not.toBeChecked();
  await expect.poll(async () => (await attesa.isVisible()) && (await attesa.isEnabled())).toBe(false);
});
