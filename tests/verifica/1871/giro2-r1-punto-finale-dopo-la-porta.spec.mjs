// #1871 giro 2 — il punto finale con cui un modello chiude la frase si toglie prima di leggere quello che chiede
// (#1318.3): anche dopo «localhost:3000» e dopo un indirizzo di posta, non solo dopo un nome di file.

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

test('r1 «localhost:porta.» col punto della frase si apre come senza punto, senza «bloccato per sicurezza»', async ({ app, shell, testServer }) => {
  const scritto = testServer.html('<title>Server di sviluppo</title><p>pronto</p>').replace('http://127.0.0.1', 'localhost');
  const home = await homeDiFilo(app, shell);
  const r = await naviga(home, `${scritto}.`);
  expect(r && r.output && r.output.avviso, 'il modello non deve sentirsi dire che localhost è uno schema bloccato').toBeFalsy();
  expect(r && r.output && r.output.blocked, 'localhost con la porta non è un indirizzo da fermare').toBeFalsy();
  expect(r && r.executed).toBe(true);
  await expect.poll(async () => (await schede(app)).includes(`http://${scritto}`), { timeout: 10_000 }).toBe(true);
  expect(await nelModello(shell, 'bloccat')).toBe(0);
});

test('r1 «mailto:indirizzo.» col punto della frase apre la mail all\'indirizzo giusto', async ({ app, shell }) => {
  await app.evaluate(({ shell: s }) => { globalThis.__esterni = []; s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); }; });
  const home = await homeDiFilo(app, shell);
  const r = await naviga(home, 'mailto:mario.rossi@esempio.it.');
  expect(r && r.executed).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 6000 }).toEqual(['mailto:mario.rossi@esempio.it']);
});
