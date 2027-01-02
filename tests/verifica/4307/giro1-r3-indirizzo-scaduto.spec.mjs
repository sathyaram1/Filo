// Il collegamento sulla pagina porta una firma che scade: la pagina ne ha uno nuovo, quello cliccato non vale più.
import { createServer } from 'node:http';
import { test, expect } from './filo.mjs';
import { corpoACaso, MB } from '../../helpers/serverCheCade.mjs';

test('r3 indirizzo scaduto con la pagina che ne ha uno nuovo: il file arriva, o la riga porta alla pagina', async ({ filo }) => {
  test.setTimeout(150_000);
  const corpo = corpoACaso(6);
  let firma = 'k1';
  let aperta = null;
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<!doctype html><body style="padding:40px"><a id="f" href="/film.bin?firma=${firma}">film</a>`); return; }
    if (u.pathname !== '/film.bin') { res.writeHead(404); res.end(); return; }
    if (u.searchParams.get('firma') !== firma) { res.writeHead(403); res.end('scaduto'); return; }
    const da = Number((/bytes=(\d+)-/.exec(req.headers.range || '') || [])[1] || 0);
    aperta = res;
    res.writeHead(da ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="film.bin"', ETag: '"f"', 'Accept-Ranges': 'bytes', 'Content-Length': corpo.length - da, ...(da ? { 'Content-Range': `bytes ${da}-${corpo.length - 1}/${corpo.length}` } : {}) });
    let i = da;
    const t = setInterval(() => { if (res.destroyed) { clearInterval(t); return; } if (i >= corpo.length) { clearInterval(t); res.end(); return; } res.write(corpo.subarray(i, i += 32768)); }, 20);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const page = await filo.scheda(`http://127.0.0.1:${srv.address().port}/`);
    await page.locator('#f').click();
    await expect.poll(async () => ((await filo.elenco())[0] || {}).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(MB);
    firma = 'k2';
    aperta.destroy();
    await expect.poll(async () => { const [r] = await filo.elenco(); return r.state === 'completed' || !!r.rimedio; }, { timeout: 90_000 }).toBe(true);
  } finally { srv.closeAllConnections(); srv.close(); }
});
