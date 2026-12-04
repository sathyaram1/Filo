import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

test('SONDA eventi', async ({ app, openTab }) => {
  const server = createServer((req, res) => {
    if (req.url === '/vuota') { res.writeHead(204); res.end(); return; }
    if (req.url === '/scarica') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="x.bin"' }); res.end('abc'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><body><script>
      window.__ev = [];
      for (const u of ['/vuota', '/scarica']) { const f = document.createElement('iframe'); f.src = u; f.onload = () => __ev.push('load ' + u); document.body.append(f); }
    </script></body>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${server.address().port}/`;
  await app.evaluate(({ app: a }, url) => {
    globalThis.__sonda = [];
    a.on('web-contents-created', (_e, wc) => {
      for (const ev of ['did-fail-load', 'did-fail-provisional-load', 'did-frame-finish-load', 'did-frame-navigate', 'did-start-navigation', 'did-finish-load']) {
        wc.on(ev, (...a2) => globalThis.__sonda.push(ev + ' ' + JSON.stringify(a2.slice(1).map((x) => (x && typeof x === 'object' ? (x.url || x.constructor?.name) : x)))));
      }
    });
  }, u);
  const page = await openTab(u);
  await page.waitForTimeout(2500);
  console.log('PAGINA', JSON.stringify(await page.evaluate(() => [window.__ev, performance.getEntries().map((e) => e.entryType + ' ' + e.name + ' ' + e.initiatorType + ' ' + e.responseStatus)])));
  console.log('MAIN\n' + (await app.evaluate(() => globalThis.__sonda.filter((s) => !s.includes('data:')).join('\n'))));
  server.closeAllConnections?.();
  server.close();
});
