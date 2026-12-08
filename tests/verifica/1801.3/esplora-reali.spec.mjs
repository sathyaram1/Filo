// Esplorazione del giro 6 con modelli veri (OpenRouter): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';

const DOMANDE = [
  '40 litri di benzina a 1,879 € al litro quanto fanno?',
  'Quanti km sono 12 miglia nautiche?',
  'quanti kJ sono 250 kcal?',
];
const MODELLI = ['deepseek-flash', 'gemma'];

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

const marker = (g) => JSON.stringify((JSON.stringify(g).match(/\[\[calc[^\]]*\]\][^"\\]{0,12}/g) || []));

for (const modello of MODELLI) {
  for (const d of DOMANDE) {
    test(`home ${modello}: ${d}`, async ({ app }) => {
      test.setTimeout(200_000);
      await prepara(app, 'FILO_CHAT', modello);
      const pagina = await home(app);
      await chiedi(pagina, d);
      await fineRisposta(app, 0, pagina);
      const grezzi = await app.evaluate(() => globalThis.__grezzi);
      const bolla = await pagina.locator('.dash-bubble-filo').last().innerText();
      console.log(`\n=== home ${modello} | ${d}\nMARKER: ${marker(grezzi)}\nBOLLA: ${bolla.slice(0, 500)}\n`);
    });
  }
}

for (const d of [DOMANDE[0], DOMANDE[2]]) {
  test(`aiuto deepseek-flash: ${d}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(200_000);
    await prepara(app, 'HELP', 'deepseek-flash');
    const sito = await testServer.openReady(openTab, '<!doctype html><title>Distributore</title><h1>Distributore</h1><p>Benvenuto</p>');
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
    const aiuto = await paginaDellAiuto(app, sito);
    await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
    await aiuto.fill('.sn-sidebar-input textarea', d);
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
    await fineRisposta(app, 0, aiuto);
    const grezzi = await app.evaluate(() => globalThis.__grezzi);
    const bolla = await aiuto.locator('.sn-sidebar-msg-assistant').last().innerText();
    console.log(`\n=== aiuto | ${d}\nMARKER: ${marker(grezzi)}\nBOLLA: ${bolla.slice(0, 500)}\n`);
  });
}

test('editor deepseek-flash: benzina', async ({ app, openTab }) => {
  test.setTimeout(200_000);
  await prepara(app, 'HELP', 'deepseek-flash');
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, DOMANDE[0]);
  await fineRisposta(app, 0, editor);
  const grezzi = await app.evaluate(() => globalThis.__grezzi);
  const bolla = await editor.locator('.sn-sidebar-msg-assistant').last().innerText();
  console.log(`\n=== editor | ${DOMANDE[0]}\nMARKER: ${marker(grezzi)}\nBOLLA: ${bolla.slice(0, 500)}\n`);
});
