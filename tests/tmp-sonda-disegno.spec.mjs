import { test } from './fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<a id="l" href="#x" style="font-size:40px">vai</a><script>addEventListener("mousedown",()=>{window.__giu=performance.now()},true)</script>');
  const stato = () => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    return { dal: Date.now() - (wc._filoPaginaDal || 0), p: await wc.executeJavaScriptInIsolatedWorld(1234, [{ code: 'JSON.stringify([document.visibilityState, performance.getEntriesByType("paint").map(e=>e.name+":"+Math.round(e.startTime)), Math.round(performance.now())])' }]) };
  });
  console.log('SONDA subito', JSON.stringify(await stato()));
  await page.locator('#l').click();
  console.log('SONDA dopo clic', JSON.stringify(await stato()));
  await new Promise((r) => setTimeout(r, 3000));
  console.log('SONDA 3s', JSON.stringify(await stato()));
});
