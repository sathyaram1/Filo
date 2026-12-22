// Verifica #782 giro 2: un clic confermato, poi un secondo rifiutato col «No»: «Cosa ho fatto» a compito finito elenca il
// solo clic fatto, detto come fatto. Il cammino della correzione con una porta in più (il rifiuto).

import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const D = driverFinto(test, 'filo-verifica782g2-');
const TITOLO = 'Appunti - Blocco note';
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

test.beforeEach(() => {
  D.scena([{ id: 4242, app: 'Blocco note', titolo: TITOLO }], [el(0, 'Window', TITOLO), el(1, 'Button', 'Grassetto'), el(2, 'Edit', 'Testo', { value: '' })]);
  D.azzera();
});

async function modello(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, { titolo }) => {
    globalThis.__g2 = { proposti: 0, chiusi: 0 };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const st = globalThis.__g2;
      const ultimo = messages[messages.length - 1] || {};
      let calls = [];
      let text = '';
      if (ultimo.role === 'user' && st.proposti < 2) {
        st.proposti += 1;
        calls = [{ id: `c${st.proposti}`, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: titolo, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }) }];
      } else if (ultimo.role === 'user') { text = 'Va bene, mi fermo.'; st.chiusi += 1; } else text = 'Ti chiedo l\'OK.';
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, { titolo: TITOLO });
}

test('un clic confermato e uno rifiutato: «Cosa ho fatto» elenca il clic fatto, come fatto', async ({ app }) => {
  test.setTimeout(150_000);
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { 'Blocco note': 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase, { timeout: 20_000 }).toBe('pronto');
  await modello(app);
  await chiedi(page, 'metti in grassetto nel blocco note');
  const clic = () => D.atti().filter((a) => a.chiamata === 'click').length;

  await expect.poll(() => app.evaluate(() => globalThis.__g2.proposti), { timeout: 30_000 }).toBe(1);
  await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 20_000 }).toBe(true);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(clic, { timeout: 15_000 }).toBe(1);

  await expect.poll(() => app.evaluate(() => globalThis.__g2.proposti), { timeout: 30_000 }).toBe(2);
  await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 20_000 }).toBe(true);
  await clickConfirm(page, 'cancel');
  await page.waitForTimeout(3_000);
  expect(clic(), 'il rifiutato non parte').toBe(1);

  const riga = page.locator('.dash-fuori');
  await expect(riga, 'una riga sola per il compito').toHaveCount(1, { timeout: 10_000 });
  await riga.locator('.dash-fuori-tasto').click();
  const voci = riga.locator('.dash-fuori-elenco li');
  await expect(voci).toHaveCount(1, { timeout: 10_000 });
  const t = await voci.first().textContent();
  expect(t).toContain('Grassetto');
  expect(t).not.toContain('Conferma chiesta');
  await page.screenshot({ path: 'tests/.shots/verifica782-giro2-misto.png' });
});
