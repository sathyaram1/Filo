import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

test('SONDA pip', async ({ openTab }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><body><button id="b">pip</button><script>document.getElementById("b").onclick = async () => { try { const w = await documentPictureInPicture.requestWindow({ width: 200, height: 200 }); window.__pip = "ok " + w.location.href + " " + (w.MediaDevices === window.MediaDevices); } catch (e) { window.__pip = "err " + e.name + " " + e.message; } };</script></body>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const page = await openTab(`http://127.0.0.1:${server.address().port}/`);
  console.log('API', await page.evaluate(() => typeof window.documentPictureInPicture + ' ' + typeof window.DocumentPictureInPicture));
  await page.locator('#b').click();
  await page.waitForTimeout(1500);
  console.log('PIP', await page.evaluate(() => window.__pip));
  server.closeAllConnections?.();
  server.close();
});
