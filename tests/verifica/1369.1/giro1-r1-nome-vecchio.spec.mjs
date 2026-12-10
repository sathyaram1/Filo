// Verifica #1369.1 giro 1, rilievo 1: un nome vecchio del dizionario (oltre le mille parole recenti), detto con un
// altro suono, deve arrivare al modello ed entrare scritto giusto, come uno recente.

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

async function preparaFinti(app, dizionario, trascritta, risposta) {
  await app.evaluate(async (_e, [diz, t, r]) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    await globalThis.chrome.storage.local.set({ sn_personal_dict: diz });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: t, usage: { seconds: 1, costUsd: 0.00001 }, generationId: null });
    globalThis.__ripulite = [];
    const sistema = globalThis.SN_CONST.PROMPTS.dettaturaPulitaSistema();
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const nostra = messages[0] && messages[0].content === sistema;
      if (nostra) globalThis.__ripulite.push(JSON.parse(JSON.stringify(messages)));
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: nostra ? r : '', finishReason: 'stop' };
    };
  }, [dizionario, trascritta, risposta]);
}

test('r1 un nome vecchio del dizionario detto con un altro suono entra scritto giusto', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  // Siobhan aggiunta per prima, poi 1.100 parole del correttore.
  await preparaFinti(app, ['Siobhan', ...Array.from({ length: 1100 }, (_, i) => `voce${i}`)], 'domani chiamo shivon', 'Domani chiamo Siobhan.');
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
  const chiamate = await app.evaluate(() => globalThis.__ripulite);
  expect(chiamate[0][1].content, 'il nome arriva al modello').toContain('Siobhan');
  expect(await page.locator('#campoTesto').inputValue()).toBe('Domani chiamo Siobhan. ');
});
