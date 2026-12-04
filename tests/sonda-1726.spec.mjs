import { test } from './fixtures/electron.mjs';

test('SONDA srcdoc', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body><iframe srcdoc="<p>x</p>"></iframe><script>window.__x = 1;</script></body>');
  await page.waitForTimeout(1000);
  console.log('FRAMES', await app.evaluate(({ webContents }, u) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
    return JSON.stringify(wc.mainFrame.framesInSubtree.map((f) => [f.url, f.origin, !!f.parent]));
  }, page.url()));
  const f = page.frames()[1];
  console.log('Q', await f.evaluate(async () => (await navigator.permissions.query({ name: 'camera' })).state + ' ' + Notification.permission));
});
