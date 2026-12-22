import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

test('r1 il segnale «non vendere i miei dati» del primo clic resta su «Riprova» e «Ri-scarica»', async ({ shell, openTab }) => {
  test.setTimeout(90000);
  let modo = 'occupato';
  const viste = [];
  const srv = createServer((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="padding:40px"><a id="l" download href="/x.pdf">x</a>'); return; }
    if (req.url !== '/x.pdf') { res.writeHead(404); res.end(); return; }
    viste.push(req.headers['sec-gpc'] || '');
    if (modo === 'occupato') { res.writeHead(503); res.end('x'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 5000 }); res.end(Buffer.alloc(5000, 1));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(`http://127.0.0.1:${srv.address().port}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
    modo = 'bene';
    const n = viste.length;
    await shell.evaluate((id) => window.filoShell.downloads.riprova(id), r.id);
    await expect.poll(async () => (await elenco(shell))[0].state, { timeout: 30000 }).toBe('completed');
    await shell.evaluate((id) => window.filoShell.downloads.riscarica(id), r.id);
    await expect.poll(async () => (await elenco(shell)).filter((x) => x.state === 'completed').length, { timeout: 30000 }).toBe(2);
    console.log('GPC', JSON.stringify(viste), n);
    expect(viste).toEqual(viste.map(() => '1'));
  } finally { srv.closeAllConnections(); srv.close(); }
});
