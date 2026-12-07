// #2949 giro 1: dopo l'avvio un cambio che non tocca la prontezza non la annuncia; uno che la tocca sì, una volta.
import { test, expect } from '../../fixtures/electron.mjs';

async function homeCheConta(openTab) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('body')).toHaveAttribute('data-state', /home|thread/, { timeout: 15_000 });
  await home.evaluate(() => {
    window.__pronti = [];
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.FILO_READY_CHANGED) window.__pronti.push(m.ready); });
  });
  return home;
}

const scrivi = (home, settings) => home.evaluate((s) => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: s }, ok)), settings);

test('tre cambi di tema di fila dopo l\'avvio: nessun annuncio; spenti i modelli: un annuncio, riaccesi: un altro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await homeCheConta(openTab);
  for (const theme of ['dark', 'light', 'system']) await scrivi(home, { theme });
  await expect(home.locator('html')).toHaveAttribute('data-sn-theme', /light|dark/);
  await home.waitForTimeout(1500);
  expect(await home.evaluate(() => window.__pronti), 'il tema non cambia la prontezza').toEqual([]);

  const prima = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const I = rq(rq('node:path').join(process.cwd(), 'src/main/services/impostazioniEffettive.js'));
    const s = await I.getEffectiveSettings();
    return globalThis.SN_CONST.canServeAction(s, globalThis.SN_CONST.ACTIONS.FILO_CHAT)
      || globalThis.SN_CONST.canServeAction(s, globalThis.SN_CONST.ACTIONS.FILO_DASHBOARD);
  });
  const vuoti = await home.evaluate(() => Object.fromEntries(Object.values(window.SN_CONST.ACTIONS).map((a) => [a, ''])));
  await scrivi(home, prima
    ? { useDefaultModels: false, models: vuoti }
    : { apiKeys: { openrouter: 'k-test' } });
  await expect.poll(() => home.evaluate(() => window.__pronti), { timeout: 10_000 }).toEqual([!prima]);
  await scrivi(home, prima ? { useDefaultModels: true } : { apiKeys: { openrouter: '' } });
  await expect.poll(() => home.evaluate(() => window.__pronti), { timeout: 10_000 }).toEqual([!prima, prima]);
});
