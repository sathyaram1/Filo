// Verifica #1871 giro 1 — un nome di file con qualcosa intorno (una cartella davanti, un'ancora, il numero di riga, un
// file nascosto) chiesto all'assistente: niente sito inventato dato per aperto, e al modello torna che è un file fermato.

import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});
const homeDiFilo = async (app, shell) => {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(home); }).toBe(true);
  await home.waitForFunction(() => typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage);
  return home;
};
const naviga = (home, url) => home.evaluate((u) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: { type: 'NAVIGA', url: u } }), url);

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

for (const scritto of ['Documenti/conto.pdf', 'progetto/app.js', 'index.html#contatti', 'app.js:12', '.env']) {
  test(`r1 «${scritto}» chiesto all'assistente è un file fermato, non un sito né «non è un indirizzo»`, async ({ app, shell }) => {
    const home = await homeDiFilo(app, shell);
    const prima = await schede(app);
    const r = await naviga(home, scritto);
    await shell.waitForTimeout(800);
    expect((await schede(app)).filter((u) => !prima.includes(u)), 'nessuna scheda su un sito inventato').toEqual([]);
    expect(r && r.executed, 'non è una pagina aperta').toBeFalsy();
    expect(r && r.output, 'il modello sa che è un file di cui manca la cartella').toMatchObject({ blocked: 'file', motivo: 'incompleto' });
  });
}
