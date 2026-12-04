// Aiuto delle prove del giro 1 di #1811: la rete finta che conta le richieste per pagina, le categorie e il modello finto.
import { createServer } from 'node:http';
import { test as base, expect } from '../../helpers/reteFinta.mjs';

export { expect };

export const test = base.extend({
  rete: async ({}, use) => {
    const pagine = new Map();
    const colpi = new Map();
    const server = createServer((req, res) => {
      const host = String(req.headers.host || '').split(':')[0];
      const path = req.url.split('?')[0];
      const k = `${host}${path}`;
      colpi.set(k, (colpi.get(k) || 0) + 1);
      const r = pagine.get(k);
      if (!r) { res.writeHead(404); res.end('no'); return; }
      if (r.to) { res.writeHead(302, { Location: r.to }); res.end(); return; }
      const html = typeof r.html === 'function' ? r.html(colpi.get(k)) : r.html;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8">${html}`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    await use({
      port,
      colpi: (host, path) => colpi.get(`${host}${path}`) || 0,
      pagina(host, path, html) { pagine.set(`${host}${path}`, { html }); return `http://${host}${path}`; },
      rimbalzo(host, path, to) { pagine.set(`${host}${path}`, { to }); return `http://${host}${path}`; },
    });
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => server.close(r));
  },
});

// Una categoria senza elenco accesa, col riconoscimento delle pagine, e un modello finto che non blocca niente dopo `ms`.
export async function categoriaEModello(app, shell, ms) {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true } } } }));
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate((_e, attesa) => {
    globalThis.SN_CATEGORIE_MAIN.perProve.liste({});
    globalThis.SN_CATEGORIE_MAIN.perProve.svuota();
    globalThis.SN_CATEGORIE_MAIN.usaModello(async () => {
      await new Promise((r) => setTimeout(r, attesa));
      return '{"categoria": null}';
    });
  }, ms);
}

// La finestra o scheda che mostra `testo`, letto nella pagina.
export const finestraCon = (app, testo) => Promise.all(app.windows().map(async (w) => {
  try { return (await w.evaluate((t) => !!document.body && document.body.innerText.includes(t), testo)) ? w : null; } catch (_) { return null; }
})).then((l) => l.find(Boolean) || null);

// Ogni copertura «Un attimo» comparsa da adesso in una scheda.
export async function seguiCopertura(app) {
  await app.evaluate(({ webContents }) => {
    globalThis.__coperte = [];
    clearInterval(globalThis.__copTimer);
    globalThis.__copTimer = setInterval(() => {
      for (const wc of webContents.getAllWebContents()) {
        try { const u = wc.getURL(); if (/code=controllo/.test(u) && !globalThis.__coperte.includes(u)) globalThis.__coperte.push(u); } catch (_) {}
      }
    }, 20);
  });
  return () => app.evaluate(() => globalThis.__coperte.slice());
}
