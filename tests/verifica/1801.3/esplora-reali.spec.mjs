// Esplorazione del giro 5 con modelli veri (OpenRouter): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const DOMANDE = [
  '40 litri di benzina a 1,879 € al litro quanto fanno?',
  'Quanti km sono 12 miglia nautiche?',
  'quanti kJ sono 250 kcal?',
];
const MODELLI = ['deepseek-flash', 'deepseek', 'gemma'];

for (const modello of MODELLI) {
  for (const domanda of DOMANDE) {
    test(`${modello}: ${domanda}`, async ({ app }) => {
      test.setTimeout(150_000);
      await app.evaluate(async (_e, { chiave, modello }) => {
        const C = globalThis.SN_CONST;
        await globalThis.SN_STORAGE.updateSettings({
          useDefaultModels: false,
          apiKeys: { openrouter: chiave },
          models: { [C.ACTIONS.FILO_CHAT]: modello },
          modelRegistry: globalThis.SN_TEST_MODELS.registry,
        });
        globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { INR: 100, USD: 1.1 } });
        const vera = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
        globalThis.__grezzi = [];
        globalThis.__inCorso = 0;
        globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => {
          globalThis.__inCorso += 1;
          try {
            const r = await vera(o);
            globalThis.__grezzi.push(r && r.text);
            return r;
          } finally { globalThis.__inCorso -= 1; }
        };
      }, { chiave: process.env.OPENROUTER_API_KEY, modello });
      const pagina = await home(app);
      await chiedi(pagina, domanda);
      await expect.poll(() => app.evaluate(() => globalThis.__grezzi.length), { timeout: 120_000 }).toBeGreaterThan(0);
      await expect.poll(() => app.evaluate(() => globalThis.__inCorso), { timeout: 120_000 }).toBe(0);
      await pagina.waitForTimeout(2500);
      const grezzi = await app.evaluate(() => globalThis.__grezzi);
      const bolla = await pagina.locator('.dash-bubble-filo').last().innerText();
      console.log(`\n=== ${modello} | ${domanda}\nGREZZO: ${JSON.stringify(grezzi)}\nBOLLA: ${bolla}\n`);
    });
  }
}
