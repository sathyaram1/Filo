// #1801.3 giro 2 — un prezzo con tre decimali che l'utente scrive col punto (benzina «1.879 €», «$3.459 a gallon»)
// è un decimale per chi lo scrive e per il modello che lo copia nel conto: Filo non deve darlo mille volte più grande.
import { test, expect } from '../../fixtures/electron.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

async function homeFinta(app, text) {
  await app.evaluate(async (_e, text) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, text);
}

// La risposta che scrive «1,879» dice come l'ha letto il modello; quella che copia «$3.459» non lo dice, e lì il
// trattino di main resta accettabile: conta che non esca un numero mille volte più grande come sicuro.
const CASI = [
  ['40 litri di benzina a 1.879 € al litro quanto fanno?', '40 litri a 1,879 € al litro fanno [[calc: 40*1.879]] €. Fine.', /fanno 75,16 €/, '75.160'],
  ['gas is $3.459 a gallon, how much for 12 gallons?', '12 gallons at $3.459 cost [[calc: 12*3.459]] $. Fine.', /cost (41,51|—) \$/, '41.508'],
];

for (const [domanda, risposta, giusto, sbagliato] of CASI) {
  test(`r1 nella chat della home «${domanda}» dà ${giusto}, non ${sbagliato}`, async ({ app, shell }) => {
    test.setTimeout(60_000);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const page = await newtabPage(app);
    await expect(page.locator('#input')).toBeVisible();
    await homeFinta(app, risposta);
    await page.locator('#input').fill(domanda);
    await page.locator('#sendBtn').click();
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine.' });
    await expect(bolla).toBeVisible({ timeout: 10_000 });
    await expect(bolla).not.toContainText(sbagliato);
    await expect(bolla).toContainText(giusto);
  });
}
