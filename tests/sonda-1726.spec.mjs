import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

for (const conPermessi of [false, true]) {
  test(`SONDA pip ${conPermessi}`, async ({ openTab }) => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html><body><button id="b">pip</button><script>document.getElementById("b").onclick = async () => { window.__pip = "clic"; try { const w = await documentPictureInPicture.requestWindow({ width: 200, height: 200 }); window.__pip = "ok " + w.location.href + " " + String(w.MediaDevices.prototype.getUserMedia === MediaDevices.prototype.getUserMedia) + ${conPermessi ? '" " + (await w.navigator.permissions.query({name:"camera"})).state' : '""'}; } catch (e) { window.__pip = "err " + e.name + " " + e.message; } };</script></body>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const page = await openTab(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('#b').click({ timeout: 8000 }).catch((e) => console.log('CLICK', String(e).slice(0, 200)));
    await page.waitForTimeout(1500);
    console.log('PIP', conPermessi, await page.evaluate(() => window.__pip).catch((e) => String(e).slice(0, 100)));
    server.closeAllConnections?.();
    server.close();
  });
}
