// #3450, giro 2 — il campo dell'ora svuotato in Preferenze: ciò che si vede deve essere ciò che vale.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

test('r4 l’ora svuotata torna a schermo con l’ora che vale, come gli altri campi della riflessione', async ({ app, openTab }) => {
  await homeIntera(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  const ora = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione.ora);
  const campo = pref.locator('#riflessioneOra');
  await campo.fill('20:30');
  await campo.press('Tab');
  await expect.poll(ora).toBe('20:30');
  await campo.fill('');
  await campo.press('Tab');
  await expect(campo).not.toHaveValue('');
  await expect.poll(async () => (await campo.inputValue()) === (await ora())).toBe(true);
});
