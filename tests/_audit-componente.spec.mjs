// Usa e getta: un link dentro un componente si prepara al passaggio del mouse come gli altri?
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('il mouse fermo su un link di un componente lo prepara', async ({ app, openTab }) => {
  const visti = [];
  const server = createServer((req, res) => {
    if (req.headers['sec-purpose']) visti.push(req.url);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.url === '/inizio' ? `<!doctype html><title>i</title><body style="margin:0"><div style="height:3000px"><a style="display:block;height:30px" href="/chiaro">chiaro</a><div id="o"></div></div>
      <script>document.getElementById('o').attachShadow({ mode: 'open' }).innerHTML = '<a style="display:block;height:30px" href="/ombra">ombra</a>'</script>` : '<h1>x</h1>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await app.evaluate(() => { globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] })); });
    const page = await openTab(`http://127.0.0.1:${server.address().port}/inizio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.mouse.move(20, 10);
    await expect.poll(() => visti.includes('/chiaro'), { timeout: 15_000 }).toBe(true);
    await page.mouse.move(20, 40);
    await expect.poll(() => visti.includes('/ombra'), { timeout: 8_000 }).toBe(true);
  } finally { server.closeAllConnections?.(); server.close(); }
});
