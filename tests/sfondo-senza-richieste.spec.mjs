import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('esplora', async ({ openTab }) => {
  const richieste = [];
  let porta;
  const server = createServer((req, res) => {
    richieste.push(req.headers.host.split(':')[0] + req.url);
    if (req.url.startsWith('/no')) { res.writeHead(404); res.end(); return; }
    if (req.url.startsWith('/lento')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.write(PNG_1PX.subarray(0, 30)); return; }
    if (req.url.startsWith('/foto')) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': req.url.includes('tieni') ? 'max-age=999' : 'no-store' }); res.end(PNG_1PX); return; }
    const csp = req.url.startsWith('/csp') ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } : {};
    res.writeHead(200, { 'Content-Type': 'text/html', ...csp });
    const u = (p) => `<div style="width:50px;height:50px;background:url(${p})">a</div>`;
    const x = `http://127.0.0.1:${porta}`;
    if (req.url.startsWith('/csp2')) { res.end(`<body><p>ciao</p><div style="display:none;background:url(${x}/foto?nascosto)">a<div style="background:url(${x}/foto?figlio)">b</div></div><div hidden style="background:url(${x}/foto?hidden)"></div>`); return; }
    res.end(`<html><body>${u(`${x}/foto?x`)}${u('/foto?s')}${u('/no?s')}${u(`${x}/no?x`)}${u('http://127.0.0.1:9/foto')}${u('/lento?s')}${u(`${x}/foto?tieni`)}${u('/foto?fram#a')}<img src="/foto?img">${u('/foto?img')}`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  porta = server.address().port;
  for (const p of ['/libera', '/libera', '/csp', '/csp', '/csp2', '/csp2']) {
    richieste.length = 0;
    const page = await openTab(`http://sito-pubblico.test:${porta}${p}`);
    await page.waitForTimeout(2500);
    const v = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => [e.name, e.initiatorType, e.responseStatus, e.encodedBodySize, e.decodedBodySize, e.transferSize, e.contentType, Math.round(e.responseEnd)].join(' ')));
    console.log(p, JSON.stringify(v, null, 1), JSON.stringify(richieste, null, 1));
  }
  server.closeAllConnections();
  server.close();
});
