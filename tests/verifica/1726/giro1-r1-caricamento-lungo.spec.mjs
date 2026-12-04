// Verifica #1726 giro 1, rilievo 1: un riquadro toccato mentre carica, col testo già visibile ma un'immagine ancora in
// arrivo, ha Filo come uno non toccato (tasto destro), senza aspettare la fine di tutto il caricamento.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const riquadro = (ms) => `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="inner-text">Testo dentro il riquadro incorporato, già visibile mentre l'immagine arriva.</p>
  <img src="/immagine?d=${ms}" width="10" height="10"></body></html>`;

const cornice = `<!doctype html><html><body style="margin:0;padding:12px">
  <script>const f = document.createElement('iframe'); f.id = 'embed'; f.width = 600; f.height = 200;
  f.src = '/riquadro'; document.body.appendChild(f); void f.contentWindow.document;</script></body></html>`;

async function sito(ms) {
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const rispondi = (html) => { try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); } catch (_) {} };
    if (u.pathname === '/immagine') { setTimeout(() => rispondi(''), Number(u.searchParams.get('d'))).unref?.(); return; }
    if (u.pathname === '/riquadro') { setTimeout(() => rispondi(riquadro(ms)), 500).unref?.(); return; }
    rispondi(cornice);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

for (const [come, ms] of [['lenta (12 secondi)', 12_000], ['che non arriva mai', 600_000]]) {
  test(`r1 riquadro toccato mentre carica, immagine ${come}: il tasto destro sul testo già visibile apre il menu di Filo`, async ({ openTab }) => {
    test.setTimeout(60_000);
    const s = await sito(ms);
    try {
      const page = await openTab(s.url);
      await expect.poll(async () => {
        const f = page.frames().find((x) => x.url().includes('/riquadro'));
        return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
      }, { timeout: 15_000 }).toBe('interactive');
      await page.waitForTimeout(2500);
      const fl = page.frameLocator('#embed');
      await fl.locator('#inner-text').click({ button: 'right' });
      await expect(menuDi(fl).locator('.sn-menu').first()).toBeVisible({ timeout: 4000 });
    } finally { await s.chiudi(); }
  });
}
