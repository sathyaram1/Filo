// Prova di indagine temporanea per #2930: si cancella prima di consegnare.
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, scrollConfirmToEnd } from './helpers/confirm.mjs';

const ESTERNA = 'Errore - Programma di prova';

test('debug 2930', async ({ app }) => {
  test.setTimeout(120_000);
  await app.evaluate(({ nativeImage }, { esterna }) => {
    const tinta = (w = 640, h = 360) => {
      const buf = Buffer.alloc(w * h * 4, 200);
      return nativeImage.createFromBitmap(buf, { width: w, height: h });
    };
    globalThis.SN_SCHERMO._perProve.usaSistema({
      piattaforma: () => 'win32', wayland: () => false, permessoMac: () => 'granted',
      fonti: async ({ lato = 0 } = {}) => [
        { id: 'window:4242:0', nome: esterna, tipo: 'finestra', displayId: '', immagine: lato > 0 ? tinta() : null },
      ],
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: 'Dice ciao.' });
  }, { esterna: ESTERNA });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry, schermo: { guarda: true },
    });
    globalThis.__dbg = [];
    let n = 0;
    const g = [{ toolCalls: [{ id: 'v1', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'Errore - Programma di prova', domanda: 'cosa chiede' }) }] }, { text: 'Aspetto il tuo OK per guardarla.' }];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall, messages }) => {
      globalThis.__dbg.push({ n, ultimo: JSON.stringify(messages.slice(-1)).slice(0, 300), stack: new Error().stack.split('\n').slice(2, 6).join(' | ') });
      const giro = g[Math.min(n, g.length - 1)]; n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  });
  const page = await home(app);
  await page.evaluate(() => {
    window.__aperti = [];
    const U = window.SN_CONFIRM_UI;
    for (const k of ['confirm', 'confirmTyped', 'notify']) {
      const o = U[k];
      U[k] = function (...a) { window.__aperti.push({ k, a: JSON.stringify(a).slice(0, 600), stack: new Error().stack.split('\n').slice(2, 7).join(' | ') }); return o.apply(this, a); };
    }
  });
  await chiedi(page, 'cosa mi sta chiedendo la finestra del programma di prova?');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-action-btn', { hasText: 'Ho guardato la finestra' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 30_000 });
  console.log('HOSTS0', await page.locator(CONFIRM_HOST).count());
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry, schermo: { guarda: true },
    });
  });
  console.log('HOSTS1', await page.locator(CONFIRM_HOST).count());
  await page.locator('#input').fill('manda questa schermata come feedback');
  console.log('HOSTS2', await page.locator(CONFIRM_HOST).count());
  await page.waitForTimeout(1500);
  console.log('HOSTS', await page.locator(CONFIRM_HOST).count());
  console.log('STATE', JSON.stringify(await confirmState(page)));
  console.log('APERTI', JSON.stringify(await page.evaluate(() => window.__aperti), null, 1));
  console.log('CHAT', JSON.stringify(await app.evaluate(() => globalThis.__dbg), null, 1));
  console.log('BOLLE', JSON.stringify(await page.locator('.dash-bubble-filo').allInnerTexts()));
});
