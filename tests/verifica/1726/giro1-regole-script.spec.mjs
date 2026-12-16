// Verifica #1726 giro 1: il riquadro toccato mentre carica ha Filo anche quando porta regole strette sugli script
// (niente codice scritto come testo, tipi fidati), come i riquadri di posta ed editor.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const RIQUADRO = `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="inner-text">Testo dentro il riquadro con regole strette sugli script, lungo abbastanza.</p></body></html>`;

const REGOLE = {
  'senza codice scritto come testo': "script-src 'self'",
  'con i tipi fidati': "script-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'",
};

for (const [nome, csp] of Object.entries(REGOLE)) {
  test(`riquadro toccato mentre carica, ${nome}: il tasto destro apre il menu di Filo`, async ({ openTab }) => {
    test.setTimeout(60_000);
    const server = createServer((req, res) => {
      if (req.url.startsWith('/riquadro')) {
        setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp }); res.end(RIQUADRO); } catch (_) {} }, 800).unref?.();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><body><script>const f = document.createElement('iframe'); f.id = 'embed'; f.width = 600; f.height = 200;
        f.src = '/riquadro'; document.body.appendChild(f); void f.contentWindow.document;</script></body>`);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const page = await openTab(`http://127.0.0.1:${server.address().port}/`);
      await expect.poll(async () => {
        const f = page.frames().find((x) => x.url().includes('/riquadro'));
        return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
      }, { timeout: 15_000 }).toBe('complete');
      const fl = page.frameLocator('#embed');
      let visto = false;
      const fine = Date.now() + 10_000;
      while (!visto && Date.now() < fine) {
        await fl.locator('#inner-text').click({ button: 'right' });
        visto = await menuDi(fl).locator('.sn-menu').first().isVisible({ timeout: 2000 }).catch(() => false);
      }
      expect(visto).toBe(true);
    } finally {
      server.closeAllConnections?.();
      await new Promise((ok) => server.close(ok));
    }
  });
}
