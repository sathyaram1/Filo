// Verifica #1871 giro 7, rilievo 2: un nome di file o un indirizzo con la porta, con qualcosa attaccato, chiesto
// all'assistente: nessuna scheda d'errore su un sito inventato, nessun falso «bloccato per sicurezza».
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

for (const [scritto, percorso] of [['index.html#contatti', 'index.html'], ['app.js:12', 'app.js'], ['.env', '.env'], ['conto.pdf)', 'conto.pdf']]) {
  test(`r2 «${scritto}» chiesto all'assistente è un file fermato, non un sito`, async ({ app, shell }) => {
    const home = await homeDiFilo(app, shell);
    const prima = await schede(app);
    const r = await naviga(home, scritto);
    expect(r && r.executed, 'non è una pagina aperta').toBeFalsy();
    expect(r.output).toMatchObject({ blocked: 'file' });
    expect(r.output.percorso).toContain(percorso);
    await shell.waitForTimeout(500);
    expect(await schede(app)).toEqual(prima);
  });
}

test('r2 «localhost:porta)» chiesto all\'assistente si apre, senza un falso «bloccato per sicurezza»', async ({ app, shell, testServer }) => {
  const home = await homeDiFilo(app, shell);
  const porta = testServer.origin.split(':').pop();
  const r = await naviga(home, `localhost:${porta})`);
  expect(r.output && r.output.avviso, 'nessun falso avviso di sicurezza').toBeFalsy();
  expect(r.executed).toBe(true);
  await expect.poll(async () => (await schede(app)).includes(`http://localhost:${porta}/`), { timeout: 10_000 }).toBe(true);
});

test('r2 «http://localhost:porta.» chiesto all\'assistente apre la pagina, non una scheda che non carica', async ({ app, shell, testServer }) => {
  const home = await homeDiFilo(app, shell);
  const porta = testServer.origin.split(':').pop();
  const r = await naviga(home, `http://localhost:${porta}.`);
  expect(r.executed).toBe(true);
  await expect.poll(async () => (await schede(app)).includes(`http://localhost:${porta}/`), { timeout: 10_000 }).toBe(true);
});
