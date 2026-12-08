// #1801.3 giro 1 — un fattore che l'utente non ha scritto si legge come decimale anche nell'Aiuto e nella chat
// dell'editor: le istruzioni di Filo scrivono «non 1.609», e quel controesempio non decide come leggere il conto.
import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { apriAiuto, chiediAllAiuto } from '../../helpers/strumentiEditor.mjs';

const RISPOSTA = JSON.stringify({ text: '5 miglia sono [[calc: 5*1.609]] km.', status: 'done' });

async function aiutoFinto(app) {
  await app.evaluate(async (_e, testo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-02', rates: { INR: 100, USD: 1.1 } });
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const text = sistema.includes('# Protocollo di risposta') ? testo : '{}';
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  }, RISPOSTA);
}

test('r1 nell\'Aiuto della pagina 5 miglia col fattore 1.609 danno 8,045 km', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Corsa</title><h1>Percorso di 5 miglia</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanti km sono 5 miglia?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: '5 miglia sono' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('5 miglia sono 8,045 km.');
});

// prova riparata: chiedeva 3,20 €, ma il rilievo vuole il trattino di prima («$1.199» di un sito italiano vale
// milleconcentonovantanove, e dalla pagina sola non si distingue): conta che non esca tremila euro come sicuro.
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

test('r1 nella chat dell\'editor 5 miglia col fattore 1.609 danno 8,045 km', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoFinto(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'quanti km sono 5 miglia?');
  const bolla = editor.locator('.sn-sidebar-msg-assistant', { hasText: '5 miglia sono' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('5 miglia sono 8,045 km.');
});
