// #3242 — il tetto della dettatura ripulita visto da chi detta, senza toccare i passi dell'app: un modello lento che
// risponde poco prima degli otto secondi fa ancora entrare la frase ripulita; uno muto lascia entrare quella trascritta.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function preparaFinti(app, rispondeDopo) {
  await app.evaluate(async (_e, dopo) => {
    const g = globalThis;
    await g.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...g.SN_TEST_MODELS.registry },
      models: { ...g.SN_TEST_MODELS.models },
    });
    g.SN_PROVIDER_OPENROUTER.transcribe = async () => {
      g.__trascrittaAlle = performance.now();
      return { text: 'Ehm, ci vediamo domani.', usage: { seconds: 1, costUsd: 0.00001 }, generationId: null };
    };
    const sistema = g.SN_CONST.PROMPTS.dettaturaPulitaSistema();
    g.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const nostra = messages[0] && messages[0].content === sistema;
      const esito = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: nostra ? 'Ci vediamo domani!' : '', finishReason: 'stop' };
      if (!nostra) return esito;
      if (!dopo) return new Promise(() => {});
      const resta = dopo - (performance.now() - g.__trascrittaAlle);
      await new Promise((r) => setTimeout(r, Math.max(0, resta)));
      return esito;
    };
  }, rispondeDopo);
}

async function dettaEMisura(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    return Boolean(page);
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => typeof window.SN_TTS?.startDictation === 'function', null, { timeout: 8_000 });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      gain.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      window.__gain = gain;
      return dest.stream;
    };
    document.body.insertAdjacentHTML('beforeend',
      '<textarea id="campo" aria-label="Messaggio" style="position:fixed;top:60px;left:20px;width:420px;height:60px;z-index:9"></textarea>');
  });
  const campo = page.locator('#campo');
  await campo.click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.SN_TTS.startDictation());
  await expect(page.locator('.sn-dictate-pill')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { window.__gain.gain.value = 0; });
  await expect.poll(() => campo.inputValue(), { timeout: 25_000, intervals: [50] }).not.toBe('');
  const ms = await app.evaluate(() => performance.now() - globalThis.__trascrittaAlle);
  await page.evaluate(() => window.SN_TTS.stopDictation());
  console.log(`[misura] frase nel campo ${Math.round(ms)} ms dopo la trascrizione`);
  return { testo: await campo.inputValue(), ms };
}

test('un modello che risponde a sette secondi e mezzo fa ancora entrare la frase ripulita', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app, 7_500);
  expect((await dettaEMisura(app)).testo).toBe('Ci vediamo domani! ');
});

test('un modello muto lascia entrare la frase trascritta, non prima di otto secondi', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app, 0);
  const { testo, ms } = await dettaEMisura(app);
  expect(testo).toBe('Ci vediamo domani. ');
  expect(ms).toBeGreaterThanOrEqual(7_900);
  expect(ms).toBeLessThan(14_000);
});
