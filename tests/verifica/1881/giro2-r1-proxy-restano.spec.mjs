// Verifica #1881 giro 2, rilievo 1: il riquadro del ripristino dice che «i proxy restano come sono»; se lo dice,
// del proxy non deve cambiare niente (siti esclusi e paese compresi). Verde anche se il riquadro smette di prometterlo.

import { test, expect } from '../../fixtures/electron.mjs';
import { confirmState, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const PROXY = { datacenter: 'http://mario:segreta123@proxy.example.com:8080', residential: '', bypass: '*.local', defaultCountry: 'de' };

test('r1 ripristino dalla pagina Preferenze: se il riquadro promette che i proxy restano, il proxy resta tutto com\'era', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async (_e, p) => globalThis.SN_STORAGE.updateSettings({ theme: 'dark', proxy: p }), PROXY);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#resetAllSettings').click();
  await expect.poll(async () => (await confirmState(prefs))?.text || '', { timeout: 5_000 }).toContain('Si rimette');
  const testo = (await confirmState(prefs)).text;
  await scrollConfirmToEnd(prefs);
  expect(await prefs.evaluate(() => window.SN_CONFIRM_UI._test.click('ok'))).toBe(true);
  await expect.poll(async () => (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).theme, { timeout: 5_000 }).toBe('system');
  const proxy = (await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).proxy;
  if (/\bi proxy\b[^.]*restano come sono/.test(testo)) {
    expect({ bypass: proxy.bypass, defaultCountry: proxy.defaultCountry }, `il riquadro diceva: ${testo}`)
      .toEqual({ bypass: PROXY.bypass, defaultCountry: PROXY.defaultCountry });
  }
  expect(proxy.datacenter).toBe(PROXY.datacenter);
});
