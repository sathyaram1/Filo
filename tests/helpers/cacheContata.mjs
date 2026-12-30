// Un sito finto che conta le richieste, per le prove della cache dei siti (#825.1, #1810): la pagina prende una copia da
// sé e una da un altro indirizzo (localhost, la «CDN»). Una richiesta in più dopo una cancellazione dice che la copia è andata.

import { expect } from '@playwright/test';
import { createServer } from 'node:http';

export async function serverContato() {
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
    origin: `http://127.0.0.1:${porta}`, pubblico: `http://sito-pubblico.test:${porta}`, altrove: `http://localhost:${porta}`, conti,
    chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

export const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);

// [copie del sito, copie prese dall'altro indirizzo]: quante volte il server le ha date.
export const conti = (srv, url) => { const p = new URL(url).pathname; return [srv.conti.get(`/res${p}.svg`) || 0, srv.conti.get(`/res${p}-cdn.svg`) || 0]; };

// La sessione della scheda: senza il barattolo giusto la visita di controllo andrebbe in una sessione vuota, verde per sbaglio.
const sessioneDi = (app, url) => app.evaluate(({ webContents, session }, u) => {
  const s = webContents.getAllWebContents().find((w) => w.getURL() === u).session;
  if (s === session.defaultSession) return 'comune';
  return s.isPersistent() ? 'fidato' : 'effimero';
}, url);

// Apre il sito (e lo chiude, se `chiudi`), aspettando che le due copie siano arrivate. `sessione`: dove deve stare la scheda.
export async function visita(app, shell, srv, url, { chiudi = true, sessione = null } = {}) {
  const p = new URL(url).pathname;
  const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => (srv.conti.get(`/res${p}.svg`) || 0) > 0 && (srv.conti.get(`/res${p}-cdn.svg`) || 0) > 0, { timeout: 10_000 }).toBe(true);
  if (sessione) expect(await sessioneDi(app, url), 'la sessione della scheda').toBe(sessione);
  await new Promise((r) => setTimeout(r, 800));
  if (chiudi) {
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
    await new Promise((r) => setTimeout(r, 500));
  }
  return t;
}

export async function naviga(app, shell, id, url) {
  await shell.evaluate(({ i, u }) => window.filoShell.tabs.navigate(i, u), { i: id, u: url });
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
}

// La modalità Privacy dei cookie, coi siti fidati dati (nomi registrabili, come li scrive l'utente).
export async function privacy(app, shell, fidati = []) {
  await shell.evaluate((t) => window.filoShell.message({
    type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: t } } },
  }), fidati);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 10_000 }).toBe(true);
}

export const registrabile = (app, url) => app.evaluate((_e, u) => globalThis.__filoCookies.registrableOf(u), url);

// Le pagine visitate di un indirizzo, tolte come dalla cronologia (con le loro schede chiuse, se non si dice altro).
export const cancellaPagine = (app, url, opzioni) => app.evaluate(async (_e, { u, o }) => {
  const visite = (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).filter((p) => p.url === u);
  if (!visite.length) throw new Error(`nessuna visita di ${u}`);
  await globalThis.SN_IL_FILO.cancellaVisite(visite.map((p) => ({ ts: p.ts, sito: new URL(p.url).hostname, url: p.url })), undefined, o);
}, { u: url, o: opzioni });

export const togliSchedeChiuse = (app, url) => app.evaluate(async (_e, u) => {
  const ids = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id);
  if (!ids.length) throw new Error(`nessuna scheda chiusa di ${u}`);
  await globalThis.SN_ARCHIVED_TABS.removeMany(ids);
}, url);
