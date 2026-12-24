// Esplorazione col modello vero: serve FILO_DEFAULT_OPENROUTER_KEY.
import { test } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const FRASI = (process.env.FRASI || '').split('|').filter(Boolean);

FRASI.forEach((frase, i) => {
  test(`${i} ${frase}`, async ({ app }) => {
    test.setTimeout(200_000);
    const chat = await home(app);
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ theme: 'light' });
      const P = globalThis.SN_PROVIDERS;
      const orig = P.streamCompleteWithFallback;
      globalThis.__giri = [];
      P.streamCompleteWithFallback = async (o) => {
        const giro = { fine: false };
        globalThis.__giri.push(giro);
        try {
          const r = await orig.call(P, o);
          giro.testo = String(r.text || '').slice(0, 160);
          giro.azioni = (r.toolCalls || []).map((c) => `${c.name} ${String(c.arguments).replace(/"/g, '').slice(0, 160)}`);
          return r;
        } catch (e) { giro.errore = String(e && e.message).slice(0, 200); throw e; } finally { giro.fine = true; }
      };
    });
    for (const parte of frase.split('>>')) {
      const t0 = Date.now();
      await app.evaluate(() => { globalThis.__giri = []; });
      await chiedi(chat, parte);
      let quieto = 0;
      let giri = [];
      while (Date.now() - t0 < 90_000 && quieto < 8) {
        await chat.waitForTimeout(500);
        giri = await app.evaluate(() => globalThis.__giri);
        quieto = giri.length && giri.every((g) => g.fine) ? quieto + 1 : 0;
      }
      const timers = await app.evaluate(async () => {
        const K = globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS;
        const v = await globalThis.chrome.storage.local.get(K);
        return JSON.stringify(v[K] || null).slice(0, 600);
      });
      const bolle = await chat.locator('.dash-bubble-filo').allInnerTexts();
      console.log(`\n### ${parte}\n ${Date.now() - t0 - 4000} ms, timer ${timers}`);
      giri.forEach((g, n) => console.log(` giro ${n + 1}: «${(g.testo || '').replace(/\n+/g, ' / ')}» ${(g.azioni || []).join(' ;; ')} ${g.errore || ''}`));
      console.log(` ultima bolla: ${String(bolle.at(-1) || '').replace(/\n+/g, ' / ').slice(0, 260)}`);
    }
  });
});
