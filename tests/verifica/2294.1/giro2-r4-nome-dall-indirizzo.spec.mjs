// Verifica #2294.1, giro 2, rilievo 4: un file rifiutato, preso da un indirizzo che finisce con una barra, ha nella riga
// il nome che gli dà l'indirizzo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';

for (const via of ['clic', 'Salva file']) {
  test(`r4 ${via}: un file rifiutato da «…/report/» si chiama «report»`, async ({ shell, openTab }) => {
    const srv = createServer((req, res) => {
      if (req.url === '/p') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset=utf-8><body style="padding:40px"><a id="l" download href="/file/report/">rapporto</a>');
        return;
      }
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('no');
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://127.0.0.1:${srv.address().port}/p`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      if (via === 'clic') await page.locator('#l').click();
      else { await page.locator('#l').click({ button: 'right' }); await menuDi(page).voce('Salva file').click(); }
      let v = null;
      await expect.poll(async () => {
        v = (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((x) => x.url.endsWith('/file/report/'));
        return !!v && v.state !== 'progressing';
      }, { timeout: 25000 }).toBe(true);
      expect(v.filename).toMatch(/^report/);
    } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
  });
}
