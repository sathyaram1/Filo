// #4268 giro 1, r3: col disco pieno e niente da togliere, a chi chiede non si dice che il computer è in ordine.
import { test, expect } from '../../fixtures/electron.mjs';
import { computer } from './computer.mjs';

test('r3 disco pieno e niente da togliere: «Guarda adesso» lo dice', async ({ app, openTab }) => {
  await computer(app, { liberi: 1, installatori: [], cache: 0, avvii: [] });
  const pref = await openTab('filo://preferences/preferences.html#sec-salute');
  await pref.locator('#saluteGuarda').click();
  await expect(pref.locator('#saluteEsito')).toContainText('1 GB');
  await expect(pref.locator('#saluteEsito')).not.toContainText('in ordine');
});
