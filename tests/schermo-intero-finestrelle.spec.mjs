import { test, expect } from './fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#cde;height:100vh">Riquadro</body></html>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:300px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:600px;height:250px;border:0;margin-left:100px"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.setContentFullscreen(true);
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    globalThis.__sonda = [];
    wc.on('input-event', (_e, i) => { if (i.type === 'mouseMove') globalThis.__sonda.push(['ie', i.x, i.y]); });
    wc.on('before-mouse-event', (_e, i) => { if (i.type === 'mouseMove') globalThis.__sonda.push(['bme', i.x, i.y, i.globalX, i.globalY]); });
  });
  await new Promise((r) => setTimeout(r, 1000));
  const meta = await page.locator('#meta').boundingBox();
  await page.mouse.move(400, meta.y + 100);
  await page.mouse.move(400, meta.y + 1, { steps: 3 });
  await new Promise((r) => setTimeout(r, 500));
  const s = await app.evaluate(() => globalThis.__sonda);
  console.log('META', JSON.stringify(meta), JSON.stringify(s));
});
