// #1801.3 giro 1 — un numero con tre decimali letto da una pagina in inglese: le miglia dell'Aiuto e della chat
// dell'editor sono passate in tests/conti-nelle-chat.spec.mjs.
import { test, expect } from '../../fixtures/electron.mjs';

// Una pagina in inglese scrive il prezzo della benzina con tre decimali e il punto: è un decimale, non migliaia.
test('r1 «Approfondisci» su $3.459 al gallone di una pagina in inglese dà 3,20 €, non tremila euro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    // La forma che i modelli veri scrivono su questa frase: il prezzo copiato tale e quale.
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const pezzi = ['$3.459 al gallone sono circa ', '[[calc: 3.459/1.0815 | eur da USD]] €', ' e il resto della spiegazione.'];
      for (const p of pezzi) { try { onDelta && onDelta(p); } catch (_) {} await new Promise((r) => setTimeout(r, 200)); }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: '$3.459', sentence: 'Regular gas averages $3.459 per gallon this week.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('della spiegazione.', { timeout: 15_000 });
  await expect(corpo).toContainText('$3.459 al gallone sono circa 3,20 €');
});
