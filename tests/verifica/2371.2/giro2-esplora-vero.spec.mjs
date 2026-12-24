// Esplorazione col modello vero: serve FILO_DEFAULT_OPENROUTER_KEY.
import { test } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const FRASI = (process.env.FRASI || '').split('|').filter(Boolean);

for (const frase of FRASI) {
  test(frase, async ({ app }) => {
    test.setTimeout(120_000);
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
          giro.azioni = (r.toolCalls || []).map((c) => `${c.name} ${String(c.arguments).slice(0, 90)}`);
          return r;
        } catch (e) { giro.errore = String(e && e.message).slice(0, 200); throw e; } finally { giro.fine = true; }
      };
    });
    const t0 = Date.now();
    await chiedi(chat, frase);
    let quieto = 0;
    let giri = [];
    while (Date.now() - t0 < 90_000 && quieto < 8) {
      await chat.waitForTimeout(500);
      giri = await app.evaluate(() => globalThis.__giri);
      quieto = giri.length && giri.every((g) => g.fine) ? quieto + 1 : 0;
    }
    const tema = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
    const bolle = await chat.locator('.dash-bubble-filo').allInnerTexts();
    console.log(`\n### ${frase}\n tema ${tema}, ${Date.now() - t0 - 4000} ms\n giri ${JSON.stringify(giri.map(({ fine, ...g }) => g))}\n bolla: ${bolle.join(' // ').replace(/\n+/g, ' / ').slice(0, 260)}`);
  });
}
