// Finché nessuna azione di Filo usa il componente delle altre applicazioni (#779, arriva con #781) l'interruttore non si
// offre: Preferenze non mostra la sezione e un'impostazione già accesa non scarica niente. Le altre prove lo offrono
// con un elenco di pacchetti di prova: qui manca apposta.
import { test, expect } from './fixtures/electron.mjs';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

delete process.env.FILO_ALTRE_APP_PACCHETTI;
const SHOTS = 'tests/.shots';

test('senza un\'azione che usa il componente, Preferenze non mostra la sezione e niente si scarica', async ({ app, shell, openTab }) => {
  test.setTimeout(45_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#sec-nomi-file')).toBeVisible({ timeout: 8_000 });
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true } } }));
  await pref.reload();
  await expect(pref.locator('#sec-nomi-file')).toBeVisible({ timeout: 8_000 });
  const stato = await pref.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }));
  expect(stato.stato.offerta).toBe(false);
  await expect(pref.locator('#sec-altre-app')).toBeHidden();
  await expect(pref.locator('#altreAppEnabled')).toBeHidden();
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  expect(existsSync(join(dati, 'componenti', 'cua-driver')), 'accesa da prima, ma non offerta: niente sul disco').toBe(false);
  mkdirSync(SHOTS, { recursive: true });
  // Dove starebbe la sezione: subito prima di «Nomi dei file scaricati».
  await pref.locator('#sec-nomi-file').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await pref.screenshot({ path: `${SHOTS}/altre-app-nascosta.png` });
});
