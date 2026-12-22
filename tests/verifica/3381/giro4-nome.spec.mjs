import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

test('il nome che la pagina dà al file resta su «Riprova» e «Ri-scarica»', async ({ shell, openTab }) => {
  test.setTimeout(90000);
  let modo = 'occupato';
  const srv = createServer((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="padding:40px"><a id="l" download="fattura marzo.pdf" href="/get?id=5">x</a>'); return; }
    if (!req.url.startsWith('/get')) { res.writeHead(404); res.end(); return; }
    if (modo === 'occupato') { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 9000 }); res.write(Buffer.alloc(3000, 1)); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 5000 }); res.end(Buffer.alloc(5000, 1));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(`http://127.0.0.1:${srv.address().port}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.receivedBytes; }, { timeout: 40000 }).toBeGreaterThan(100);
    await shell.evaluate((id) => window.filoShell.downloads.cancel(id), r.id);
    await expect.poll(async () => (await elenco(shell))[0].state).toBe('cancelled');
    modo = 'bene';
    await shell.evaluate((id) => window.filoShell.downloads.riprova(id), r.id);
    await expect.poll(async () => (await elenco(shell))[0].state, { timeout: 30000 }).toBe('completed');
    await shell.evaluate((id) => window.filoShell.downloads.riscarica(id), r.id);
    await expect.poll(async () => (await elenco(shell)).filter((x) => x.state === 'completed').length, { timeout: 30000 }).toBe(2);
    const nomi = (await elenco(shell)).map((x) => x.filename);
    console.log('NOME', r.filename, JSON.stringify(nomi));
    expect(nomi.every((n) => /^fattura marzo/.test(n))).toBe(true);
  } finally { srv.closeAllConnections(); srv.close(); }
});
