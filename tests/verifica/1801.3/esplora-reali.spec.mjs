// Esplorazione del giro 5 con modelli veri (OpenRouter): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const CONVERSAZIONI = [
  ['Quanti km sono 12 miglia nautiche? spiegami anche quanto è lungo un miglio nautico', 'e 30 miglia nautiche?'],
  ['40 litri di benzina a 1,879 € al litro quanto fanno?', 'e 55 litri?'],
];
const MODELLI = ['deepseek-flash', 'deepseek', 'gemma'];

async function prepara(app, azione, modello) {
  await app.evaluate(async (_e, { chiave, modello, azione }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: chiave },
      models: { [C.ACTIONS[azione]]: modello },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { INR: 100, USD: 1.1 } });
    globalThis.__grezzi = [];
    globalThis.__inCorso = 0;
    for (const k of ['streamCompleteWithFallback', 'completeWithFallback']) {
      const vera = globalThis.SN_PROVIDERS[k];
      globalThis.SN_PROVIDERS[k] = async (o) => {
        globalThis.__inCorso += 1;
        try {
          const r = await vera(o);
          globalThis.__grezzi.push(r && r.text);
          return r;
        } finally { globalThis.__inCorso -= 1; }
      };
    }
  }, { chiave: process.env.OPENROUTER_API_KEY, modello, azione });
}

async function fineRisposta(app, prima, pagina) {
  await expect.poll(() => app.evaluate(() => globalThis.__grezzi.length), { timeout: 120_000 }).toBeGreaterThan(prima);
  await expect.poll(() => app.evaluate(() => globalThis.__inCorso), { timeout: 120_000 }).toBe(0);
  await pagina.waitForTimeout(2500);
}

for (const modello of MODELLI) {
  for (const [a, b] of CONVERSAZIONI) {
    test(`home ${modello}: ${a} / ${b}`, async ({ app }) => {
      test.setTimeout(240_000);
      await prepara(app, 'FILO_CHAT', modello);
      const pagina = await home(app);
      await chiedi(pagina, a);
      await fineRisposta(app, 0, pagina);
      const n = await app.evaluate(() => globalThis.__grezzi.length);
      const bolla1 = await pagina.locator('.dash-bubble-filo').last().innerText();
      await chiedi(pagina, b);
      await fineRisposta(app, n, pagina);
      const grezzi = await app.evaluate(() => globalThis.__grezzi);
      const bolla2 = await pagina.locator('.dash-bubble-filo').last().innerText();
      console.log(`\n=== home ${modello} | ${a} / ${b}\nGREZZO: ${JSON.stringify(grezzi)}\nBOLLA1: ${bolla1}\nBOLLA2: ${bolla2}\n`);
    });
  }
  test(`aiuto ${modello}: benzina`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(240_000);
    await prepara(app, 'HELP', modello);
    const sito = await testServer.openReady(openTab, '<!doctype html><title>Distributore</title><h1>Distributore</h1><p>Benvenuto</p>');
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
    const aiuto = await paginaDellAiuto(app, sito);
    await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
    await aiuto.fill('.sn-sidebar-input textarea', '40 litri di benzina a 1,879 € al litro quanto fanno?');
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
    await fineRisposta(app, 0, aiuto);
    const grezzi = await app.evaluate(() => globalThis.__grezzi);
    const bolla = await aiuto.locator('.sn-sidebar-msg-assistant').last().innerText();
    console.log(`\n=== aiuto ${modello}\nGREZZO: ${JSON.stringify(grezzi).slice(-600)}\nBOLLA: ${bolla}\n`);
  });
}
