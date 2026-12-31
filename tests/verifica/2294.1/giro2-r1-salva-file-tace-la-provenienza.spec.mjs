// Verifica #2294.1, giro 2, rilievo 1: «Salva file» non dice al sito da dove si arriva quando la pagina, che ha chiesto di
// tacerlo, ha cambiato indirizzo da sola senza ricaricarsi.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

for (const cambia of [false, true]) {
  test(`r1 una pagina che tace la provenienza la tace anche con «Salva file»${cambia ? ', dopo aver cambiato indirizzo da sola' : ''}`, async ({ shell, openTab }) => {
    const visti = [];
    const srv = createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/app') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' });
        res.end(`<!doctype html><meta charset=utf-8><body style="padding:40px"><a id="l" download href="/f/fattura.pdf">fattura</a>${cambia ? '<script>addEventListener("load", () => history.pushState({}, "", "/app/doc?codice=SEGRETO"))</script>' : ''}`);
        return;
      }
      if (u.pathname !== '/f/fattura.pdf') { res.writeHead(404); res.end(); return; }
      visti.push(String(req.headers.referer || ''));
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('no');
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://127.0.0.1:${srv.address().port}/app`);
      await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
      if (cambia) await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/app/doc');
      await page.locator('#l').click({ button: 'right' });
      await menuDi(page).voce('Salva file').click();
      await expect.poll(async () => {
        const v = (await elenco(shell)).find((x) => x.url.includes('/f/fattura.pdf'));
        return !!v && v.state !== 'progressing';
      }, { timeout: 25000 }).toBe(true);
      expect(visti.length).toBeGreaterThan(0);
      expect(visti.filter(Boolean)).toEqual([]);
    } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
  });
}
