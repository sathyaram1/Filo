import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--autoplay-policy=no-user-gesture-required'] });
const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }); } catch (e) { return `ERR ${e.message}`; } };
const mic = () => sh('XDG_RUNTIME_DIR=/tmp/pulse-prova PULSE_SERVER=unix:/tmp/pulse-prova/s pactl list short source-outputs | grep native || true').trim();
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="volume"]');

test('microfono', async ({ app, openTab, testServer }) => {
  test.setTimeout(150000);
  await app.evaluate(() => { process.env.NODE_ENV = 'prova-vera'; });
  const page = await home(app);
  await page.waitForTimeout(2500);
  console.log('prima:', mic());
  await voce(page).click();
  await page.waitForTimeout(2500);
  console.log('aperta:', mic(), await page.evaluate(() => document.visibilityState));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  console.log('chiusa:', mic(), await page.locator('#volumeApp').isVisible());
  await voce(page).click();
  await page.waitForTimeout(2000);
  console.log('riaperta:', mic());
  await testServer.openReady(openTab, '<!doctype html><title>Altra</title>ciao');
  await page.waitForTimeout(2000);
  console.log('altra scheda davanti:', mic(), await page.evaluate(() => document.visibilityState));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => x.url.startsWith('filo://newtab')); w._filoTabs.activate(t.id); });
  await page.waitForTimeout(2500);
  console.log('tornata:', mic(), await page.evaluate(() => document.visibilityState));
  for (let i = 0; i < 5; i += 1) { await page.evaluate(() => { SN_DASH_VOLUME.chiudi(); SN_DASH_VOLUME.apri(); }); }
  await page.waitForTimeout(1500);
  console.log('apri e chiudi:', mic());
  await page.evaluate(() => { SN_DASH_VOLUME.chiudi(); });
  await page.waitForTimeout(1500);
  console.log('chiusa:', mic());
});
