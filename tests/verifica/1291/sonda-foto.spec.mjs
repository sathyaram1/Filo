import { test } from '../../fixtures/electron.mjs';

test('foto delle preferenze', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#tabPreviewRitardo', { timeout: 8000 });
  await pref.locator('#sec-anteprima-attesa').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(500);
  await pref.screenshot({ path: 'tests/.shots/v1291-avanzate.png' });
  await pref.locator('#tabPreviewEnabled').scrollIntoViewIfNeeded();
  await pref.locator('#tabPreviewEnabled').uncheck();
  await pref.waitForTimeout(500);
  await pref.screenshot({ path: 'tests/.shots/v1291-generale-spenta.png' });
  await pref.emulateMedia({ colorScheme: 'dark' });
  await pref.locator('#sec-anteprima-attesa').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(500);
  await pref.screenshot({ path: 'tests/.shots/v1291-avanzate-scuro.png' });
});
