// Esplorazione col modello vero: cosa risponde la chat a un comando più un'altra richiesta. Serve OPENROUTER_API_KEY.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const FRASI = (process.env.FILO_FRASI || '').split('|').filter(Boolean);

test('modello vero', async ({ app }) => {
  test.skip(!FRASI.length, 'solo a mano');
  test.setTimeout(900_000);
  await app.evaluate(async (_e, key) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: key },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__giri = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (a) => {
      const g = { fine: false }; globalThis.__giri.push(g);
      try {
        const r = await orig(a);
        g.testo = r.text; g.azioni = (r.toolCalls || []).map((c) => `${c.name} ${c.arguments}`.slice(0, 160));
        return r;
      } catch (e) { g.errore = String(e).slice(0, 200); throw e; } finally { g.fine = true; }
    };
  }, process.env.OPENROUTER_API_KEY);
  for (const frase of FRASI) {
    const chat = await home(app);
    await chat.reload();
    await expect(chat.locator('#input')).toBeVisible();
    await app.evaluate(() => { globalThis.__giri = []; return globalThis.SN_STORAGE.updateSettings({ theme: 'light' }); });
    await chiedi(chat, frase);
    let quieto = 0;
    for (let i = 0; i < 90 && quieto < 4; i++) {
      await chat.waitForTimeout(1000);
      const g = await app.evaluate(() => globalThis.__giri);
      quieto = g.length && g.every((x) => x.fine) ? quieto + 1 : 0;
    }
    const giri = await app.evaluate(() => globalThis.__giri);
    const bolle = await chat.locator('.dash-bubble-filo').allInnerTexts();
    const tema = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
    console.log(`\n### ${frase}\n  tema=${tema} giri=${giri.length}`);
    for (const g of giri) console.log(`  giro: azioni=${JSON.stringify(g.azioni)} testo=${JSON.stringify(String(g.testo || '').slice(0, 160))} ${g.errore || ''}`);
    console.log(`  a schermo: ${JSON.stringify(bolle.slice(-2).map((b) => b.slice(0, 200)))}`);
  }
});
