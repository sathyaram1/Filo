import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

test('SONDA pip ipc', async ({ app, openTab }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><body><button id="b" style="position:fixed;left:20px;top:20px;width:100px;height:40px">pip</button><script>document.getElementById("b").onclick = async () => { window.__pip = "clic"; try { const w = await documentPictureInPicture.requestWindow({ width: 200, height: 200 }); window.__pip = "ok " + w.location.href; } catch (e) { window.__pip = "err " + e.name + " " + e.message; } };</script></body>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${server.address().port}/`;
  await openTab(u);
  await app.evaluate(({ app: a, webContents }) => {
    globalThis.__log = [];
    const segui = (wc) => {
      wc.on('ipc-message-sync', (_e, ch) => globalThis.__log.push(`${wc.id} sync ${ch} ${wc.getURL().slice(0, 30)}`));
      wc.on('ipc-message', (_e, ch) => globalThis.__log.push(`${wc.id} msg ${ch} ${wc.getURL().slice(0, 30)}`));
    };
    a.on('web-contents-created', (_e, wc) => { globalThis.__log.push('creato ' + wc.id + ' ' + wc.getType()); segui(wc); });
    for (const wc of webContents.getAllWebContents()) segui(wc);
  });
  await app.evaluate(({ webContents }, url) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
    globalThis.__log.push('CLIC');
    wc.sendInputEvent({ type: 'mouseDown', x: 50, y: 40, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: 50, y: 40, button: 'left', clickCount: 1 });
  }, u);
  await new Promise((r) => setTimeout(r, 3000));
  console.log('LOG\n' + (await app.evaluate(() => globalThis.__log.slice(globalThis.__log.indexOf('CLIC')).join('\n'))));
  console.log('LETTURA', await app.evaluate(({ webContents }, url) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
    return Promise.race([wc.executeJavaScript('window.__pip'), new Promise((r) => setTimeout(() => r('BLOCCATA'), 4000))]);
  }, u));
  console.log('PIPWC', await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => `${w.id}:${w.getType()}:${w.getURL().slice(0, 40)}:${w.isCrashed?.()}`).join(' | ')));
  server.closeAllConnections?.();
  server.close();
});
