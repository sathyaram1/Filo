// #3450, giro 2 — chi usa i crediti di Filo legge il costo in crediti accanto a un tetto in dollari.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

test('r3 il tetto di spesa e la stima accanto parlano della stessa moneta', async ({ app, openTab }) => {
  await homeIntera(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  const stima = pref.locator('#riflessioneStima');
  await expect(stima).toContainText('al mese');
  const monete = (t) => [/crediti/.test(t) && 'crediti', /\$|dollari/.test(t) && 'dollari'].filter(Boolean);
  const campo = monete(await pref.locator('label[for="riflessioneSpesa"]').textContent());
  const accanto = monete(await stima.textContent());
  expect(accanto.filter((m) => campo.includes(m)), `il campo è in ${campo}, la stima in ${accanto}`).not.toEqual([]);
});
