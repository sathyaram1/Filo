// #3381, rilievo 3: un sito che a chi non arriva dalla sua pagina risponde con una pagina (non con un errore): «Riprova»
// deve portare il file, non salvare quella pagina e dirla «Scaricato».
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { PDF, ascolta, pagina, elenco, riga, riprova } from './aiuti.mjs';

for (const [come, rifiuta] of [
  ['una pagina', (res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<html><body>Scarica dalla nostra pagina</body></html>'); }],
  ['un rimando alla sua pagina', (res) => { res.writeHead(302, { Location: '/pagina' }); res.end(); }],
]) {
  test(`r3 sito che senza la provenienza risponde con ${come}: «Riprova» porta il file`, async ({ shell, openTab }) => {
    test.setTimeout(90_000);
    let base = '';
    let aperto = false;
    const srv = await ascolta((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('/protetto/manuale.pdf')); return; }
      if (!String(req.headers.referer || '').startsWith(base)) { rifiuta(res); return; }
      if (!aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="manuale.pdf"' });
      res.end(PDF);
    });
    base = srv.base;
    try {
      const page = await openTab(`${base}/pagina`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      await page.locator('#l').click();
      let r = null;
      await expect.poll(async () => { r = (await elenco(shell)).find((x) => /manuale/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
      aperto = true;
      expect(await riprova(shell, r.id)).toMatchObject({ ok: true });
      await expect.poll(async () => (await riga(shell, r.id))?.state, { timeout: 45000 }).toBe('completed');
      const dopo = await riga(shell, r.id);
      expect(readFileSync(dopo.savePath).subarray(0, 5).toString()).toBe('%PDF-');
      expect(dopo.filename).toBe('manuale.pdf');
    } finally { await srv.close(); }
  });
}
