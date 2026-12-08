// Verifica #2999 giro 1: le altre strade che fanno dettare l'Aiuto su un sito, oltre alla seconda icona della barra.
import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, mettiNellaBarra } from '../../helpers/barra.mjs';
import { menuDi, menuDelloStratoAperto } from '../../helpers/menuContestuale.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const DETTO = 'dove si cambia la password';
const SITO = '<!doctype html><title>Sito</title><body style="margin:0;padding:40px;font:16px sans-serif"><h1>Un sito</h1><p>Testo.</p></body>';

async function prepara(app) {
  await app.evaluate(async (_e, { detto }) => {
    const C = globalThis.SN_CONST;
    const models = { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash' };
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models,
      modelRegistry: globalThis.SN_TEST_MODELS.registry, dictation: { autoSend: false },
    });
    globalThis.__trascrizioni = 0;
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      globalThis.__trascrizioni += 1;
      const bytes = Buffer.from(String(audioBase64 || ''), 'base64').length;
      return { text: ` ${detto} `, usage: { seconds: bytes / 32000, costUsd: 0.00001 }, generationId: null };
    };
    const risponde = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'ok' });
    globalThis.SN_PROVIDERS.completeWithFallback = risponde;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risponde;
  }, { detto: DETTO });
}

async function microfonoFinto(shell) {
  await shell.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 220;
      const gain = ac.createGain();
      gain.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      return dest.stream;
    };
  });
}

const pannelloDelMain = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  return t && t.aiuto ? t.aiuto.pannello : null;
});

async function sito(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, SITO);
  await expect.poll(() => pannelloDelMain(app), { timeout: 8_000 }).toBe('chiuso');
  return page;
}

// L'Aiuto aperto dalla barra, poi la barra chiusa: l'utente detta da un'altra strada.
async function aiutoDallaBarra(app, page) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#nav .ico[data-id="help"]').click();
  const strato = await paginaDellAiuto(app, page);
  await expect(strato.locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  await comandaBarra(app, 'chiudi');
  return strato;
}

test('in «Altro…» il secondo clic sull\'icona Aiuto detta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await microfonoFinto(shell);
  const page = await sito(app, openTab, testServer);
  const barra = await barraPage(app);
  await mettiNellaBarra(app, ['help'], 'secondary');
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#nav [data-altro]').click();
  const daParte = barra.locator('#nav .ico.riserva[data-id="help"]');
  await daParte.click();
  const strato = await paginaDellAiuto(app, page);
  await expect(strato.locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  await expect(daParte).toHaveAttribute('aria-label', 'Parla', { timeout: 8_000 });
  await daParte.click();
  await expect(strato.locator('.sn-sidebar .sn-voce-btn')).toHaveAttribute('data-stato', 'ascolta', { timeout: 8_000 });
});

test('nella casella dell\'Aiuto aperto dalla barra la scorciatoia della dettatura detta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await microfonoFinto(shell);
  const page = await sito(app, openTab, testServer);
  const strato = await aiutoDallaBarra(app, page);
  const ta = strato.locator('.sn-sidebar textarea');
  await ta.click();
  await strato.keyboard.press('Control+Shift+Space');
  await expect(strato.locator('.sn-sidebar .sn-voce-btn')).toHaveAttribute('data-stato', 'ascolta', { timeout: 8_000 });
});

test('nella casella dell\'Aiuto, tasto destro → «Detta» detta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await microfonoFinto(shell);
  const page = await sito(app, openTab, testServer);
  const strato = await aiutoDallaBarra(app, page);
  const ta = strato.locator('.sn-sidebar textarea');
  await ta.click({ button: 'right' });
  let menu = null;
  await expect.poll(async () => Boolean(menu = (await menuDelloStratoAperto(app)) || null), { timeout: 5_000 }).toBe(true)
    .catch(() => { menu = menuDi(strato); });
  await menu.voce('Detta').first().click();
  await expect(strato.locator('.sn-sidebar .sn-voce-btn')).toHaveAttribute('data-stato', 'ascolta', { timeout: 8_000 });
});

test('aperto con la barra, il microfono dentro l\'Aiuto detta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await microfonoFinto(shell);
  const page = await sito(app, openTab, testServer);
  const strato = await aiutoDallaBarra(app, page);
  await strato.locator('.sn-sidebar .sn-voce-btn').click();
  await expect(strato.locator('.sn-sidebar .sn-voce-btn')).toHaveAttribute('data-stato', 'ascolta', { timeout: 8_000 });
});
