import { test, expect } from './fixtures/electron.mjs';

test('debug riordino', async ({ app, shell, openTab, testServer }) => {
  const url = testServer.html('<!doctype html><html><body><p>doppia</p></body></html>');
  await openTab(url);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    tm.openTab(u, { activate: false, allowDuplicate: true });
  }, url);
  await openTab('filo://history/history.html');
  const stato = (tag) => app.evaluate(({ BrowserWindow }, t) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    return `${t} riord=${tm._riordinatoAlle} spost=${tm._spostataAManoAlle} tabs=${tm.tabs.map((x) => `${x.url.slice(0, 30)}|${x.identityColor}|${x.bloccata ? 'B' : ''}`).join(' ; ')}`;
  }, tag);
  console.log('S', await stato('prima'));
  const t0 = Date.now();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    return tm.tabs.map((t) => !!t._identitaNota).join(',');
  }), { timeout: 10_000 }).toBe('true,true,true,true');
  console.log('NOTA dopo', Date.now() - t0);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    const colori = ['#2040ff', '#20c040', '#ff2020', '#ffd000'];
    tm.tabs.forEach((t, i) => tm.setTabIdentityColor(t.id, colori[i % colori.length]));
    const o = tm.reorderTabsByColor.bind(tm);
    globalThis.__ro = [];
    tm.reorderTabsByColor = (...a) => {
      const prima = tm.tabs.map((t) => `${t.url.slice(0, 22)}|${t.identityColor}|${t._identitaNota}|${t.bloccata}`).join(' ; ');
      const r = o(...a);
      globalThis.__ro.push(`reorder ${prima} → ${r} ${tm.tabs.map((t) => t.identityColor).join(',')}`);
      return r;
    };
  });
  console.log('S', await stato('colorate'));
  const home = app.windows().find((w) => { try { return w.url().startsWith('filo://history'); } catch (_) { return false; } });
  await home.waitForLoadState('domcontentloaded');
  await app.evaluate(() => { globalThis.SN_TAB_TRIAGE_DECIDE = async () => ({ decisions: [] }); });
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'run_tab_triage' }));
  console.log('R', JSON.stringify(r).slice(0, 400));
  await new Promise((ok) => setTimeout(ok, 1500));
  console.log('S', await stato('dopo'));
  console.log('RO', JSON.stringify(await app.evaluate(() => globalThis.__ro)));
});
