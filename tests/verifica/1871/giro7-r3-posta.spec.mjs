// Verifica #1871 giro 7, rilievo 3: un indirizzo di posta senza mailto chiesto all'assistente va al programma di posta
// come lo stesso indirizzo scritto nel campo del collegamento del tasto destro.
import { test, expect } from '../../fixtures/electron.mjs';

const homeDiFilo = async (app, shell) => {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(home); }).toBe(true);
  await home.waitForFunction(() => typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage);
  return home;
};

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

for (const indirizzo of ['info@caffè.it', "o'brien@esempio.it"]) {
  test(`r3 ${indirizzo} senza mailto chiesto all'assistente apre il programma di posta`, async ({ app, shell }) => {
    await app.evaluate(({ shell: s }) => { globalThis.__esterni = []; s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); }; });
    const home = await homeDiFilo(app, shell);
    const r = await home.evaluate((u) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: { type: 'NAVIGA', url: u } }), indirizzo);
    expect(r && r.executed, JSON.stringify(r)).toBe(true);
    await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 6000 }).toHaveLength(1);
  });
}
