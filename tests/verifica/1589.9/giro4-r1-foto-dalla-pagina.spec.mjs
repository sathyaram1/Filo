// #1589.9, giro 4, r1 — una foto presa da una pagina di sanità e aperta nella pagina delle foto di Filo: la sua scheda non
// porta il nome della foto al modello del messaggio che la home scrive da sola.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('r1: la scheda di una foto presa da una pagina di sanità va al modello della home senza il nome della foto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await app.evaluate(async ({ BrowserWindow, powerMonitor }) => {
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
      return { text: JSON.stringify({ message: 'Ciao.', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
  const page = await openTab(testServer.html(`<!doctype html><title>Radiografie</title><body style="margin:0;padding:40px">
    <img id="foto" alt="Radiografia torace Mario Rossi" src="${PNG}" style="width:160px;height:120px;display:block"></body>`).replace('127.0.0.1', SANITA));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  await page.locator('#foto').click({ button: 'right' });
  await menuDi(page).scegli('Modifica');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
    .flatMap((w) => w._filoTabs.tabs.map((t) => t.title))), { timeout: 15_000 }).toContain('Radiografia torace Mario Rossi');
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));
  await expect.poll(() => app.evaluate(() => globalThis.__home.length), { timeout: 15_000 }).toBeGreaterThan(0);
  const prompt = await app.evaluate(() => globalThis.__home.at(-1));
  expect(prompt).toContain('Aggiornamento pronto');
  expect(prompt).not.toContain('Mario Rossi');
});
