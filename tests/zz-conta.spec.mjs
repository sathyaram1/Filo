import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('conta', async ({ openTab }) => {
  test.setTimeout(600000);
  let chieste = 0;
  const altro = createServer((req, res) => { chieste++; res.writeHead(404); res.end(); });
  await new Promise((r) => altro.listen(0, '127.0.0.1', r));
  const sito = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-src http:; script-src 'unsafe-inline'" });
    if (req.url === '/z') { res.end('<!doctype html><style>html{display:none}</style><body><p>testo</p><script>let n=0;new ResizeObserver(()=>{n++;document.title="nascosto "+n}).observe(document.documentElement)</script>'); return; }
    if (req.url === '/r') { res.end('<!doctype html><body><iframe src="/i"></iframe>'); return; }
    res.end(`<!doctype html><meta charset="utf-8"><body style="background:url(http://127.0.0.1:${altro.address().port}/foto)"><p>testo</p>`);
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  {
    const page = await openTab(`http://sito-pubblico.test:${sito.address().port}/z`);
    await page.waitForTimeout(700);
    console.log('CONTA nascosto', await page.title());
  }
  for (const [p, quante] of [['/r', 60], ['/i', 15]]) {
    const esiti = [];
    for (let i = 0; i < quante; i++) {
      chieste = 0;
      const page = await openTab(`http://sito-pubblico.test:${sito.address().port}${p}${p === '/r' ? '#' : '?'}${i}`);
      await page.waitForTimeout(500);
      esiti.push(chieste);
      await page.close();
    }
    console.log('CONTA', p, esiti.join(''));
  }
  altro.closeAllConnections(); sito.closeAllConnections(); altro.close(); sito.close();
});
