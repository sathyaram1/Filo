import { test } from './fixtures/electron.mjs';
test('debug', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<body style="padding:40px"><p>ciao</p><iframe id="dentro" width="320" height="120" srcdoc="<body style='margin:20px'><a id='la' href='https://esempio.it/dentro'>nel riquadro</a></body>"></iframe>`);
  await app.evaluate(async () => {
    globalThis.__log = [];
    const { handlers } = globalThis.__filoHandlers;
    globalThis.__log.push(Object.keys(globalThis.__filoHandlers).join(','));
    void handlers;
    await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J' } }, { scelta: true });
  });
  await page.frameLocator('#dentro').locator('#la').hover();
  await page.waitForTimeout(500);
  await page.frameLocator('#dentro').locator('#la').hover({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(500);
  const r = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const c = Object.keys(process.mainModule.require('module')._cache).find((k) => k.endsWith('main/combinazioni.js'));
    const m = process.mainModule.require(c);
    const s = m._perProve.stato(wc);
    return { fuoco: [...s.fuoco], dentro: s.dentro, frame: s.frame && s.frame.url, frames: wc.mainFrame.framesInSubtree.map((f) => [f.frameTreeNodeId, f.url, f.origin]) };
  });
  console.log(JSON.stringify(r, null, 1));
});
