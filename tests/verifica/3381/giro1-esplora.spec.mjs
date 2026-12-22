import { test, expect } from '../../fixtures/electron.mjs';
import { PDF, ascolta, pagina, elenco, riga, riprova } from './aiuti.mjs';

test('F link su una pagina che chiede di non dire da dove arrivi: Riprova non lo dice', async ({ shell, openTab }) => {
  test.setTimeout(90_000);
  const visti = [];
  let colpi = 0;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' }); res.end(pagina('/f/riservato.pdf')); return; }
    visti.push(String(req.headers.referer || ''));
    if (++colpi < 3) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="riservato.pdf"' });
    res.end(PDF);
  });
  try {
    const page = await openTab(`${srv.base}/pagina?token=segreto`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => /riservato/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    await riprova(shell, r.id);
    await expect.poll(async () => { const s = (await riga(shell, r.id))?.state; return s; }, { timeout: 45000 }).not.toBe('progressing');
    console.log('MISURA referer', JSON.stringify(visti));
    expect(visti).toEqual(visti.map(() => ''));
  } finally { await srv.close(); }
});
