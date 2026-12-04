// Cancellare schede chiuse o pagine visitate toglie dalla cache le copie dei loro siti e di ciò che quei siti hanno preso
// da altri indirizzi (#825.1, #1810 r1 e r5). Ogni strada da sola: le schede chiuse, le pagine del filo, l'archivio svuotato.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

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
    if (p.startsWith('/sito')) {
      const porta = String(req.headers.host).split(':')[1];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Sito ${p}</title><img src="http://localhost:${porta}/res${p}-cdn.svg"><img src="/res${p}.svg">`);
      return;
    }
    if (p.startsWith('/altro')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Altro</title>');
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  return {
    origin: `http://127.0.0.1:${porta}`, altrove: `http://localhost:${porta}`, conti,
    chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);

// Apre il sito (e lo chiude, se `chiudi`), aspettando che le due risorse siano arrivate.
async function visita(app, shell, srv, url, { chiudi = true } = {}) {
  const p = new URL(url).pathname;
  const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => (srv.conti.get(`/res${p}.svg`) || 0) > 0 && (srv.conti.get(`/res${p}-cdn.svg`) || 0) > 0, { timeout: 10_000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 800));
  if (chiudi) {
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
    await new Promise((r) => setTimeout(r, 500));
  }
  return t;
}
const conti = (srv, url) => { const p = new URL(url).pathname; return [srv.conti.get(`/res${p}.svg`) || 0, srv.conti.get(`/res${p}-cdn.svg`) || 0]; };

test('togliendo le sole schede chiuse va via la cache del sito e di ciò che ha preso altrove', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-schede`;
    await visita(app, shell, srv, url);
    await visita(app, shell, srv, url);
    expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
    await app.evaluate(async (_e, u) => {
      const ids = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id);
      await globalThis.SN_ARCHIVED_TABS.removeMany(ids);
    }, url);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});

test('togliendo le sole pagine del filo va via la cache anche di un sito lasciato per un altro, con la scheda ancora aperta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-filo`;
    await visita(app, shell, srv, url);
    const t = await visita(app, shell, srv, url, { chiudi: false });
    expect(conti(srv, url)).toEqual([1, 1]);
    await shell.evaluate(({ id, u }) => window.filoShell.tabs.navigate?.(id, u) ?? window.filoShell.tabs.open(u), { id: t.id, u: `${srv.altrove}/altro` });
    await expect.poll(() => commessa(app, `${srv.altrove}/altro`), { timeout: 20_000 }).toBe(true);
    // Solo il filo: le schede chiuse restano dove sono.
    const schedePrima = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length);
    await app.evaluate(async (_e, u) => {
      const visite = (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).filter((p) => p.url === u);
      await globalThis.SN_IL_FILO.cancellaVisite(visite.map((p) => ({ ts: p.ts, sito: new URL(p.url).hostname, url: p.url })), undefined, { schedeChiuse: false });
    }, url);
    expect(await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length)).toBe(schedePrima);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});

test('svuotando tutte le schede chiuse va via la loro cache', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-svuota`;
    await visita(app, shell, srv, url);
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([1, 1]);
    await app.evaluate(() => globalThis.SN_ARCHIVED_TABS.clear());
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});
