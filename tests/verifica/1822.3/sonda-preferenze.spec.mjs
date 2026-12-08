import { test } from '../../fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<p>x</p>');
  const r = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    let p = null; let err = null;
    try { p = wc.getLastWebPreferences ? wc.getLastWebPreferences() : 'manca'; } catch (e) { err = String(e); }
    return { tipo: typeof wc.getLastWebPreferences, preload: p && p.preload, chiavi: p && typeof p === 'object' ? Object.keys(p).slice(0, 40) : p, err, segnato: wc._filoPreloadDellePagine };
  });
  console.log('SONDA', JSON.stringify(r));
});
