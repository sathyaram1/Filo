import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test('F link su una pagina no-referrer: Riprova non dice da dove', async ({ shell, openTab }) => {
  test.setTimeout(90_000);
  const visti = [];
  const srv = createServer((req, res) => {
    if (req.url.startsWith('/pagina')) {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Referrer-Policy': 'no-referrer' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/f/riservato.pdf">scarica</a></body></html>');
      return;
    }
    visti.push(`${req.url} da ${req.headers.referer || '-'}`);
    res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const elenco = async () => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
  try {
    const page = await openTab(`http://127.0.0.1:${srv.address().port}/pagina?token=segreto`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco())[0]; return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    const prima = visti.length;
    await shell.evaluate((i) => window.filoShell.downloads.riprova(i), r.id);
    await expect.poll(() => visti.length, { timeout: 20000 }).toBeGreaterThan(prima);
    await expect.poll(async () => (await elenco())[0].state, { timeout: 40000 }).toBe('interrupted');
    console.log('MISURA referer', prima, JSON.stringify(visti));
    expect(visti.filter((v) => !/ da -$/.test(v))).toEqual([]);
  } finally { srv.closeAllConnections?.(); srv.close(); }
});
