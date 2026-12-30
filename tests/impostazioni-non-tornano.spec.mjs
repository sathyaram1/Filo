// #1275 B — una pagina di impostazioni aperta segue i cambi fatti altrove (la chat passa da applySettingsUpdate) e
// spedisce solo quello che l'utente tocca: Sicurezza non riaccende i popup né rimette il modo dei cookie scrivendo un
// sito, e un campo rimasto col fuoco mentre l'utente era altrove mostra il valore nuovo e non lo rimanda indietro.

import { test, expect } from './fixtures/electron.mjs';

const impostazioni = async (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const daFuori = (app, parziale) => app.evaluate((_e, p) => globalThis.__filoHandlers.applySettingsUpdate(p), parziale);

async function sicurezza(openTab) {
  const sec = await openTab('filo://security/security.html');
  await expect(sec.locator('#sec-siteblock-blacklist')).toBeVisible({ timeout: 8_000 });
  await sec.waitForFunction(() => document.querySelector('input[name="cookie-mode"]:checked, #cookie-mode-privacy:checked, #cookie-mode-default:checked, #cookie-mode-manual:checked'), null, { timeout: 8_000 });
  return sec;
}

async function scriviSitoBloccato(app, sec, sito) {
  const casella = sec.locator('#sec-siteblock-blacklist');
  await casella.click();
  await sec.keyboard.press('Control+End');
  await sec.keyboard.type(sito);
  await expect.poll(async () => (await impostazioni(app)).security.siteBlock.blacklist, { timeout: 5_000 }).toContain(sito.trim());
}

test('Sicurezza aperta: popup spenti in chat, poi un sito scritto in lista: i popup restano spenti', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { blockPopups: true } }));
  const sec = await sicurezza(openTab);
  await expect(sec.locator('#sec-block-popups')).toBeChecked();
  await daFuori(app, { security: { blockPopups: false } });
  await expect(sec.locator('#sec-block-popups')).not.toBeChecked({ timeout: 3_000 });
  await scriviSitoBloccato(app, sec, 'esempio.it');
  await sec.waitForTimeout(800);
  expect((await impostazioni(app)).security.blockPopups).toBe(false);
});

test('Sicurezza aperta: le altre protezioni cambiate in chat, nei due versi, non tornano scrivendo un sito', async ({ app, openTab }) => {
  const voci = { protectIpLeak: true, safeBrowse: { enabled: true }, downloads: { confirmExecutables: true } };
  await app.evaluate(async (_e, v) => globalThis.SN_STORAGE.updateSettings({ security: v }), voci);
  const sec = await sicurezza(openTab);
  await daFuori(app, { security: { protectIpLeak: false, safeBrowse: { enabled: false }, downloads: { confirmExecutables: false } } });
  await expect(sec.locator('#sec-protect-ip')).not.toBeChecked({ timeout: 3_000 });
  await scriviSitoBloccato(app, sec, 'uno.it');
  await sec.waitForTimeout(800);
  let s = (await impostazioni(app)).security;
  expect([s.protectIpLeak, s.safeBrowse.enabled, s.downloads.confirmExecutables]).toEqual([false, false, false]);

  await daFuori(app, { security: { protectIpLeak: true, safeBrowse: { enabled: true }, downloads: { confirmExecutables: true } } });
  await expect(sec.locator('#sec-protect-ip')).toBeChecked({ timeout: 3_000 });
  await scriviSitoBloccato(app, sec, '\ndue.it');
  await sec.waitForTimeout(800);
  s = (await impostazioni(app)).security;
  expect([s.protectIpLeak, s.safeBrowse.enabled, s.downloads.confirmExecutables]).toEqual([true, true, true]);
});

test('Sicurezza aperta: il modo Automatico dei cookie scelto in chat resta dopo un sito fidato e un sito bloccato', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { cookies: { mode: 'privacy' } } }));
  const sec = await sicurezza(openTab);
  await daFuori(app, { security: { cookies: { mode: 'default' } } });
  await expect(sec.locator('#cookie-mode-default')).toBeChecked({ timeout: 3_000 });
  await scriviSitoBloccato(app, sec, 'tre.it');
  const fidato = sec.locator('#cookie-wl-input');
  await fidato.click();
  await sec.keyboard.type('fidato.it');
  await sec.keyboard.press('Enter');
  await expect.poll(async () => (await impostazioni(app)).security.cookies.trustedSites, { timeout: 5_000 }).toContain('fidato.it');
  expect((await impostazioni(app)).security.cookies.mode).toBe('default');
});

test('Preferenze: lo stile e la durata delle notifiche cambiati altrove col fuoco nel campo si vedono e non tornano', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ notifications: { durationSec: 30 }, agentStyle: 'Rispondi breve.' }));
  const pref = await openTab('filo://preferences/preferences.html');
  const durata = pref.locator('#notifDuration');
  await expect(durata).toHaveValue('30', { timeout: 8_000 });
  await durata.click();
  await daFuori(app, { notifications: { durationSec: 5 } });
  await expect(durata).toHaveValue('5', { timeout: 3_000 });
  await pref.locator('#agentStyleText').click();
  await pref.locator('#notifBreviSec').click();
  await pref.keyboard.type('1');
  await pref.waitForTimeout(1200);
  expect((await impostazioni(app)).notifications.durationSec).toBe(5);

  const stile = pref.locator('#agentStyleText');
  await stile.click();
  await daFuori(app, { agentStyle: 'Rispondi lungo.' });
  await expect(stile).toHaveValue('Rispondi lungo.', { timeout: 3_000 });
  await durata.click();
  await pref.keyboard.press('Control+A');
  await pref.keyboard.type('7');
  await expect.poll(async () => (await impostazioni(app)).notifications.durationSec, { timeout: 5_000 }).toBe(7);
  expect((await impostazioni(app)).agentStyle).toBe('Rispondi lungo.');
});

test('Modelli: il limite di spesa cambiato altrove col fuoco nel campo si vede e non torna al primo tocco', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ monthlyLimitEur: 20 }));
  const opt = await openTab('filo://options/options.html');
  const limite = opt.locator('#monthlyLimit');
  await expect(limite).toHaveValue('20', { timeout: 8_000 });
  await limite.click();
  await daFuori(app, { monthlyLimitEur: 5 });
  await expect(limite).toHaveValue('5', { timeout: 3_000 });
  await opt.locator('#openWeightsOnly').click();
  await opt.waitForTimeout(1200);
  expect((await impostazioni(app)).monthlyLimitEur).toBe(5);
});
