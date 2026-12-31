// Verifica #2294.1, giro 1, rilievo 2 (esterno): il server chiude la connessione, la riga lo dice subito e col motivo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test('r3 il server chiude la connessione: la riga dice non riuscito entro pochi secondi, col perché', async ({ shell, openTab }) => {
  const srv = createServer((req, res) => {
    if (req.url === '/p') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<body style="padding:40px"><a id="l" download="doc.pdf" href="/f">doc</a>'); return; }
    if (req.url === '/f') { req.socket.destroy(); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(`http://127.0.0.1:${srv.address().port}/p`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    const t0 = Date.now();
    await page.locator('#l').click();
    let v = null;
    await expect.poll(async () => {
      v = (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((x) => x.url.endsWith('/f'));
      return v && v.state;
    }, { timeout: 25000 }).toBe('interrupted');
    expect(Date.now() - t0).toBeLessThan(6000);
    expect(v.nota || '').not.toBe('');
  } finally { srv.closeAllConnections?.(); srv.close(); }
});
