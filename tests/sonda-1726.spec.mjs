import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

for (const conPermessi of [false, true]) {
  test(`SONDA pip ${conPermessi}`, async ({ app, openTab }) => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html><body><button id="b" style="position:fixed;left:20px;top:20px;width:100px;height:40px">pip</button><script>document.getElementById("b").onclick = async () => { window.__pip = "clic"; try { const w = await documentPictureInPicture.requestWindow({ width: 200, height: 200 }); window.__pip = "ok " + w.location.href + " " + String(w.MediaDevices.prototype.getUserMedia === MediaDevices.prototype.getUserMedia) + ${conPermessi ? '" " + (await w.navigator.permissions.query({name:"camera"})).state' : '""'}; } catch (e) { window.__pip = "err " + e.name + " " + e.message; } };</script></body>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${server.address().port}/`;
    const page = await openTab(u);
    await app.evaluate(({ webContents }, url) => {
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      wc.sendInputEvent({ type: 'mouseDown', x: 50, y: 40, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: 50, y: 40, button: 'left', clickCount: 1 });
    }, u);
    await new Promise((r) => setTimeout(r, 2000));
    console.log('PIP', conPermessi, await app.evaluate(({ webContents }, url) => webContents.getAllWebContents().find((w) => w.getURL() === url).executeJavaScript('window.__pip'), u));
    server.closeAllConnections?.();
    server.close();
  });
}
