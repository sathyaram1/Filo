import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

test('la home di un profilo nuovo, piena e piccola', async ({ app, openTab }) => {
  mkdirSync('tests/.shots', { recursive: true });
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    const l = { batteria: { livello: 87, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false } };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l);
  });
  const page = await openTab('filo://newtab/');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  for (const [w, h] of [[1500, 980], [1000, 700]]) {
    await app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(...m), [w, h]);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `tests/.shots/confronto-home-${w}.png` });
  }
});
