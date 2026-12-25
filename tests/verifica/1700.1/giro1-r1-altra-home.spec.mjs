// #1700.1 — la risposta in arrivo vista da un'altra home (aperta a metà, o riaperta dopo aver chiuso la scheda).

import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione, lascia, ripristina } from '../../helpers/copione.mjs';

async function chiedi(app, page) {
  await configureModel(app);
  await copione(app, [{ pensa: ['Ci penso. '], ogni: 6_000, testo: 'Prima risposta.' }, { testo: 'Seconda.' }]);
  await page.locator('#input').fill('prima domanda');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
}
const arrivata = async (app) => {
  await expect.poll(() => app.evaluate(async () => {
    const [c] = await globalThis.SN_FILO_CHATS.list();
    const chat = c && await globalThis.SN_FILO_CHATS.get(c.id);
    return (chat ? chat.messages : []).map((m) => m.text);
  }), { timeout: 15_000 }).toContain('Prima risposta.');
};

test('r1 una seconda home aperta mentre Filo lavora mostra la risposta', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await chiedi(app, await newtabPage(app));
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
  await arrivata(app);
  await altra.waitForTimeout(3_000);
  await altra.screenshot({ path: 'tests/.shots/r1-altra.png' });
  await expect(altra.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 5_000 });
  await ripristina(app);
});

test('r1 chiusa la scheda a metà e aperta una home nuova, la risposta compare', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await chiedi(app, await openTab('filo://newtab/'));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.closeTab(tm.activeId);
  });
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
  await arrivata(app);
  await altra.waitForTimeout(3_000);
  await expect(altra.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 5_000 });
  await ripristina(app);
});
