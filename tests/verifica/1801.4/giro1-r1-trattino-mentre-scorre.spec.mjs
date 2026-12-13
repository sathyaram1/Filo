// #1801.4 giro 1: il conto col punto dell'utente lo decide la virgola della risposta, che può arrivare dopo il conto.
// Mentre il testo scorre il conto che aspetta quella virgola non deve mostrarsi come un numero che non si conosce.

import { test, expect } from '../../fixtures/electron.mjs';

async function approfondisci(app, openTab, { pezzi, domanda }) {
  const page = await openTab('filo://newtab/');
  await app.evaluate(async (_e, pezzi) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    let giro = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const qui = giro++ === 0 ? ['Prima risposta. Fine.'] : pezzi;
      for (const [k, p] of qui.entries()) {
        if (k) await new Promise((r) => setTimeout(r, 700));
        try { onDelta && onDelta(p); } catch (_) {}
      }
      return { text: qui.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, pezzi);
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: 'benzina', sentence: 'Il prezzo della benzina è salito.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('Prima risposta. Fine.', { timeout: 15_000 });
  await page.fill('.sn-popup-input', domanda);
  await page.press('.sn-popup-input', 'Enter');
  return { page, corpo };
}

test('r1 «Approfondisci»: col punto dell\'utente il conto non passa dal trattino prima della virgola della risposta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { page, corpo } = await approfondisci(app, openTab, {
    domanda: 'e 40 litri a 1.879?',
    pezzi: ['Fanno [[calc: 40*1.879 | eur]] €', ', a 1', ',879 € al litro. Fine2.'],
  });
  const visti = [];
  const fine = Date.now() + 15_000;
  while (Date.now() < fine) {
    const t = await corpo.innerText().catch(() => '');
    visti.push(t);
    if (t.includes('Fine2.')) break;
    await page.waitForTimeout(40);
  }
  expect(visti.at(-1)).toContain('Fanno 75,16 €, a 1,879 € al litro. Fine2.');
  expect(visti.filter((t) => /Fanno — €/.test(t)), 'un trattino mostrato prima del numero').toEqual([]);
});
