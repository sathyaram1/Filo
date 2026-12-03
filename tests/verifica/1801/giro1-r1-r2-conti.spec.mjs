// Verifica #1801 giro 1: con i cambi di riserva un conto in euro che non usa cambi non si dichiara «stima» (r1);
// un marker che il modello non chiude non si porta via il resto della risposta dell'Aiuto (r2). Modelli finti.

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('r1 con i cambi di riserva, tre biglietti da 12,50 € non diventano una stima di cambio', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-01-01', rates: { INR: 92 }, stale: true });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = 'Tre biglietti da 12,50 € fanno [[calc: 3*12.5 | eur]] € in tutto.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  await page.locator('#input').fill('quanto spendo per tre biglietti da 12,50 euro?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'in tutto' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('37,50 €');
  await expect(bolla).not.toContainText('cambio non aggiornato');
});

test('r2 un marker che il modello non chiude non cancella il resto della risposta dell\'Aiuto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-02', rates: { INR: 100 } });
    const risposta = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{}' };
      const text = JSON.stringify({
        text: 'Il tè costa [[calc: 3000/100 | eur €. Il pulsante per comprarlo è in alto a destra, si chiama Aggiungi.',
        status: 'done',
      });
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  });
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Negozio</title><h1>Tè, 3000 rupie</h1><button>Aggiungi</button>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'quanto costa il tè e come lo compro?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = aiuto.locator('.sn-sidebar-msg-assistant', { hasText: 'Il tè costa' });
  await expect(bolla).toBeVisible({ timeout: 20_000 });
  await expect(bolla).toContainText('si chiama Aggiungi', { timeout: 3_000 });
  await expect(aiuto.locator('.sn-sidebar')).not.toContainText('[[calc');
});
