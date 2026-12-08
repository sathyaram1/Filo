// Verifica #1871 giro 7: porte dei giri passati ri-provate e strade nuove.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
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

test('E clic dopo dodici secondi col puntatore fermo, collegamento nella stessa finestra: avviso', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a id="l" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
  await page.mouse.move(40, 20);
  await page.waitForTimeout(12_000);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('G porta senza percorso con un segno attaccato', async ({ app, shell, testServer }) => {
  const home = await homeDiFilo(app, shell);
  const porta = testServer.origin.split(':').pop();
  const fuori = {};
  for (const s of [`localhost:${porta})`, `http://localhost:${porta}.`, `localhost:${porta}.`, `(localhost:${porta})`, `localhost:${porta}/)`]) {
    const r = await naviga(home, s);
    fuori[s] = { executed: r && r.executed, output: r && r.output };
  }
  console.log(JSON.stringify(fuori, null, 1));
  console.log(JSON.stringify(await schede(app)));
  console.log('bloccat', await nelModello(shell, 'bloccat'));
});
