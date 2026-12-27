// Una pagina di Filo aperta davanti nasce in un processo già avviato (src/main/tabs/processoPronto.js).
import { test, expect } from './fixtures/electron.mjs';

test.use({ envInPiu: { FILO_PROCESSO_PRONTO: '1' } });

const pronto = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = tm.processoPronto.vista?.webContents;
  return wc && !wc.isLoading() ? { pid: wc.getOSProcessId(), url: wc.getURL(), schede: tm.tabs.length } : null;
});
const aspetta = async (app) => { let p; await expect.poll(async () => { p = await pronto(app); return !!p; }, { timeout: 20_000 }).toBe(true); return p; };
const apri = (app, url) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.openTab(url);
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return new Promise((r) => { t.view.webContents.once('did-stop-loading', () => r({ pid: t.view.webContents.getOSProcessId(), indietro: t.view.webContents.navigationHistory.canGoBack(), voci: t.view.webContents.navigationHistory.length(), url: t.view.webContents.getURL(), schede: tm.tabs.length })); });
}, url);

test('Download e Cronologia nascono nel processo pronto, senza un «Indietro» sul vuoto, e se ne prepara un altro', async ({ app }) => {
  const primo = await aspetta(app);
  expect(primo.url).toBe('about:blank');
  const d = await apri(app, 'filo://downloads/downloads.html');
  expect(d).toMatchObject({ pid: primo.pid, indietro: false, voci: 1, url: 'filo://downloads/downloads.html', schede: primo.schede + 1 });
  const secondo = await aspetta(app);
  expect(secondo.pid).not.toBe(primo.pid);
  expect(secondo.schede).toBe(d.schede);
  expect(await apri(app, 'filo://history/history.html')).toMatchObject({ pid: secondo.pid, indietro: false });
});

test('spento nelle Preferenze la pagina vuota se ne va subito, e riacceso torna', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await aspetta(app);
  const scelta = pref.locator('#processoProntoAttivo');
  await expect(scelta).toBeChecked();
  for (const s of ['sec-processo-pronto', 'sec-schede-ferme']) await pref.locator(`#${s}`).screenshot({ path: `tests/.shots/${s}.png` });
  await scelta.uncheck();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.processoPronto.vista)).toBe(true);
  expect(await apri(app, 'filo://downloads/downloads.html')).toMatchObject({ url: 'filo://downloads/downloads.html' });
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.closeTab?.(tm.activeId); });
  await scelta.check();
  await aspetta(app);
});

test('se il processo pronto muore, la pagina si apre lo stesso', async ({ app }) => {
  await aspetta(app);
  await app.evaluate(({ BrowserWindow }) => { const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.processoPronto.vista.webContents; process.kill(wc.getOSProcessId(), 'SIGKILL'); });
  await expect.poll(() => pronto(app)).toBe(null);
  expect(await apri(app, 'filo://downloads/downloads.html')).toMatchObject({ url: 'filo://downloads/downloads.html', indietro: false });
});
