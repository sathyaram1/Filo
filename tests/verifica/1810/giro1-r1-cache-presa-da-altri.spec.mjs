// Verifica #1810, giro 1, rilievo 1: cancellando le schede di un sito, le copie in cache di ciò che quel sito ha
// caricato da altri indirizzi (immagini di una CDN) restano sul disco.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { clickConfirm } from '../../helpers/confirm.mjs';

async function serverContato() {
  const conti = new Map();
  const server = createServer((req, res) => {
    const p = req.url.split('?')[0];
    conti.set(p, (conti.get(p) || 0) + 1);
    if (p.startsWith('/res')) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
      return;
    }
    if (p.startsWith('/terza')) {
      const porta = String(req.headers.host).split(':')[1];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Terza ${p}</title><img src="http://localhost:${porta}/res${p}-cdn.svg"><img src="/res${p}.svg">`);
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    origin: `http://127.0.0.1:${server.address().port}`, conti,
    chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);

for (const via of ['scheda', 'sicurezza-oggi']) {
  test(`r1 cancellando (${via}) va via anche la copia di ciò che il sito ha preso da un altro indirizzo`, async ({ app, shell }) => {
    test.setTimeout(90_000);
    const srv = await serverContato();
    try {
      const url = `${srv.origin}/terza-${via}`;
      const res = `/res/terza-${via}.svg`;
      const cdn = `/res/terza-${via}-cdn.svg`;
      const apri = async () => {
        const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
        await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
        await expect.poll(() => (srv.conti.get(res) || 0) > 0 && (srv.conti.get(cdn) || 0) > 0, { timeout: 10_000 }).toBe(true);
        await new Promise((r) => setTimeout(r, 800));
        await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
        await new Promise((r) => setTimeout(r, 500));
      };
      await apri();
      await apri();
      expect([srv.conti.get(res), srv.conti.get(cdn)], 'la seconda volta tutto arriva dalla cache').toEqual([1, 1]);
      await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
      await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://security')), { timeout: 15_000 }).toBe(true);
      const page = app.windows().find((w) => w.url().startsWith('filo://security'));
      await page.waitForFunction(() => !!(window.SN_MSG && window.chrome && chrome.runtime), null, { timeout: 15_000 });
      if (via === 'scheda') {
        const ids = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id), url);
        const r = await page.evaluate((ids) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids }), ids);
        expect(r.ok).toBe(true);
      } else {
        await page.locator('#sec-visite-oggi').click();
        await clickConfirm(page, 'ok');
        await expect(page.locator('#sec-visite-hint')).toHaveText(/Cancellat/, { timeout: 10_000 });
      }
      await new Promise((r) => setTimeout(r, 1500));
      await apri();
      expect(srv.conti.get(res), 'la copia del sito è andata').toBe(2);
      expect(srv.conti.get(cdn), 'la copia presa da un altro indirizzo è andata').toBe(2);
    } finally { await srv.chiudi(); }
  });
}
