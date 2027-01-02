// #1589.9, giro 4, r3 — un timer che suona fra due messaggi scritti da Filo: il secondo prende il posto del primo, e chi lo
// scrive deve sapere cosa diceva. Nessuno ha toccato la privacy. Con un secondo avviso al posto del timer oggi è verde.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const PRIMA = 'Ieri hai lasciato il preventivo a metà.';

test('r3: quando suona un timer, chi scrive il messaggio nuovo sa cosa diceva quello che sostituisce', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await app.evaluate(async ({ BrowserWindow, powerMonitor }, PRIMA) => {
    BrowserWindow.getFocusedWindow = () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null;
    powerMonitor.getSystemIdleTime = () => 0;
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__home = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      if (!tutto.includes('preparare la dashboard')) throw new Error('solo la home ha un modello finto');
      globalThis.__home.push(tutto);
      return { text: JSON.stringify({ message: PRIMA, suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, PRIMA);
  const giri = () => app.evaluate(() => globalThis.__home.length);

  await app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));
  await expect.poll(giri, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.getDashboardCache())?.message), { timeout: 10_000 }).toBe(PRIMA);

  await app.evaluate(() => globalThis.SN_FILO_MEMORY.addTimer({ label: 'pasta', seconds: 2 }));
  await expect.poll(giri, { timeout: 30_000 }).toBe(2);
  const prompt = await app.evaluate(() => globalThis.__home.at(-1));
  expect(prompt).toContain('pasta');
  expect(prompt.includes(PRIMA), 'il messaggio da sostituire non è arrivato a chi lo riscrive').toBe(true);
});
