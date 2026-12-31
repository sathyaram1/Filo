// Verifica #2294.1, giro 2, rilievo 2: un nome con una barra dato dalla pagina arriva intero anche con «Salva file».
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));
const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

for (const via of ['clic', 'Salva file']) {
  test(`r2 ${via}: «Fattura 12/2026.pdf» tiene il suo nome`, async ({ shell, openTab }) => {
    const srv = createServer((req, res) => {
      if (req.url === '/p') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset=utf-8><body style="padding:40px"><a id="l" download="Fattura 12/2026.pdf" href="/get?id=5">fattura</a>');
        return;
      }
      if (req.url !== '/get?id=5') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length });
      res.end(PDF);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://127.0.0.1:${srv.address().port}/p`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      if (via === 'clic') await page.locator('#l').click();
      else { await page.locator('#l').click({ button: 'right' }); await menuDi(page).voce('Salva file').click(); }
      let v = null;
      await expect.poll(async () => { v = (await elenco(shell)).find((x) => x.url.includes('/get?id=5')); return !!v && v.state !== 'progressing'; }, { timeout: 25000 }).toBe(true);
      expect([v.filename, v.state]).toEqual(['Fattura 12_2026.pdf', 'completed']);
    } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
  });
}
