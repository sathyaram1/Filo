// Verifica #778.3, giro 1: col sistema vero del contenitore (X senza gestore delle finestre), quanto aspetta il popup
// dello schermo secondo come il modello lo nomina, e se le tre strade chiedono schermi e finestre allo stesso modo.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

async function chatFinta(app, giri) {
  await app.evaluate(async (_e, { g }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      schermo: { guarda: true },
    });
    globalThis.__vs_quando = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onToolCall, onDelta }) => {
      globalThis.__vs_quando.push(Date.now());
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, { g: giri });
}

const vedi = (id, args = {}) => ({ toolCalls: [{ id, name: 'VEDI_SCHERMO', arguments: JSON.stringify(args) }] });

async function sistemaVero(app) {
  await app.evaluate(({ desktopCapturer }) => {
    globalThis.SN_SCHERMO._perProve.usaSistema(null);
    globalThis.__vs_richieste = [];
    if (!globalThis.__vs_vera) globalThis.__vs_vera = desktopCapturer.getSources.bind(desktopCapturer);
    const vera = globalThis.__vs_vera;
    desktopCapturer.getSources = (o) => { globalThis.__vs_richieste.push(o.types.join('+')); return vera(o); };
  });
}

for (const nome of ['Schermo intero', 'schermo intero', 'lo schermo', 'schermo', 'Schermo intero (schermo)']) {
  test(`esplora: il popup dello schermo chiesto come «${nome}»`, async ({ app }) => {
    test.setTimeout(90_000);
    await sistemaVero(app);
    await chatFinta(app, [vedi('x1', { finestra: nome }), { text: 'fatto' }]);
    const page = await home(app);
    await chiedi(page, 'guarda lo schermo');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    const ms = await app.evaluate(() => Date.now() - globalThis.__vs_quando[0]);
    const testo = (await confirmState(page)).text;
    const richieste = await app.evaluate(() => globalThis.__vs_richieste);
    console.log(`ESPLORA «${nome}»: ${ms} ms, richieste ${richieste.join(', ')}, popup: ${String(testo).slice(0, 120)}`);
  });
}

test('esplora: sessanta richieste dello schermo col suo nome, mediana del popup', async ({ app }) => {
  test.setTimeout(600_000);
  await sistemaVero(app);
  const giri = [];
  for (let i = 0; i < 20; i++) giri.push(vedi(`s${i}`, { finestra: 'Schermo intero' }), { text: 'ok' });
  await chatFinta(app, giri);
  const page = await home(app);
  const tempi = [];
  for (let i = 0; i < 20; i++) {
    const prima = await app.evaluate(() => globalThis.__vs_quando.length);
    await chiedi(page, `guarda lo schermo ${i}`);
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    tempi.push(await app.evaluate((k) => Date.now() - globalThis.__vs_quando[k], prima));
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'ok' })).toHaveCount(i + 1, { timeout: 30_000 });
  }
  const ord = [...tempi].sort((a, b) => a - b);
  console.log(`ESPLORA ripetute: mediana ${ord[Math.floor(ord.length / 2)]} ms, max ${ord[ord.length - 1]} ms, tutti ${tempi.join(',')}`);
});
