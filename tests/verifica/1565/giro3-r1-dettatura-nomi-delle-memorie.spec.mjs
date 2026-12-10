// #1565 giro 3, rilievo 1: un nome che sta in una memoria per argomento, non nella sua prima frase, deve arrivare
// anche al modello che ripulisce la dettatura, come prima che le memorie passassero all'indice.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  return win;
}

test('r1 il nome del figlio, scritto in una memoria per argomento, arriva alla ripulitura della dettatura', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    // Come la lascia il riordino: chi è resta corto, i dettagli sulle persone vanno nella loro memoria per argomento.
    await globalThis.SN_FILO_MEMORY.setMemory({
      PROFILO: 'Fa l\'insegnante.',
      PREFERENZE: '',
      Famiglia: 'Ha due figli.\nIl figlio maggiore si chiama Sathyaram.',
    });
    globalThis.__trascritta = 'Ehm, ciao satya ram, ci vediamo alle quattro.';
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: globalThis.__trascritta, usage: { seconds: 1, costUsd: 0.00001 }, generationId: null });
    globalThis.__ripulite = [];
    const sistema = globalThis.SN_CONST.PROMPTS.dettaturaPulitaSistema();
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const nostra = messages[0] && messages[0].content === sistema;
      if (nostra) globalThis.__ripulite.push(JSON.parse(JSON.stringify(messages)));
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: nostra ? 'Ciao Sathyaram, ci vediamo alle quattro.' : '', finishReason: 'stop' };
    };
  });

  const page = await newtabPage(app);
  await page.waitForFunction(() => typeof window.SN_TTS?.startDictation === 'function', null, { timeout: 8_000 });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 220;
      const gain = ac.createGain();
      gain.gain.value = 0;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      window.__fakeMic = { ac, osc, gain };
      return dest.stream;
    };
    document.body.insertAdjacentHTML('beforeend',
      '<textarea id="campoTesto" aria-label="Messaggio" style="position:fixed;top:60px;left:20px;width:420px;height:60px;z-index:9"></textarea>');
  });

  await page.locator('#campoTesto').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.SN_TTS.startDictation());
  await page.evaluate(() => { if (window.__fakeMic) window.__fakeMic.gain.gain.value = 0.4; });
  await expect(page.locator('.sn-dictate-pill')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0; });
  await expect.poll(() => page.locator('#campoTesto').inputValue(), { timeout: 10_000 }).not.toBe('');
  await page.evaluate(() => window.SN_TTS.stopDictation());

  const [messaggi] = await app.evaluate(() => globalThis.__ripulite);
  expect(messaggi, 'la ripulitura è partita').toBeTruthy();
  expect(messaggi[1].content, 'il modello della dettatura conosce il nome dalla memoria').toContain('Sathyaram');
});
