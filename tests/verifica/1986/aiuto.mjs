// #1986 giro 2: il sito finto e il cammino comune delle prove (mouse fermo sul link, un'azione, dove si arriva).
import { expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(corpoInizio, lento) {
  const richieste = [];
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const scopo = req.headers['sec-purpose'] || '';
      richieste.push({ metodo: req.method, url: req.url, buio: /prerender/.test(scopo), davanti: !scopo });
      if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
      setTimeout(() => {
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        if (req.url === '/inizio') { res.end(`<!doctype html><title>inizio</title><body style="margin:0">${corpoInizio}</body>`); return; }
        res.end(`<!doctype html><title>${req.url}</title><h1 id="esito">${req.method} ${corpo}</h1>`);
      }, req.url === '/uno' && req.method === 'GET' ? lento : 0);
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`,
    conta: (f) => richieste.filter((r) => r.url === '/uno' && f(r)).length,
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents
    .executeJavaScript('location.pathname + " " + ((document.getElementById("esito") || {}).textContent || "")').catch(() => null);
});

export const LINK = '<a id="uno" style="display:block;height:30px" href="/uno">pagina uno</a>';
export const MODULO = '<form method="post" action="/uno" style="margin:0"><input type="hidden" name="p" value="mela"><button id="metti" style="display:block;height:30px">Metti</button></form>';
export const clic = async (page) => { await page.mouse.down(); await page.mouse.up(); };

export function caso({ inizio, azione, atteso, lento = 0, davantiGet = null }) {
  return async ({ app, openTab }) => {
    const s = await sito(inizio, lento);
    try {
      await app.evaluate(() => {
        globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
        globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
      });
      const page = await openTab(`${s.origin}/inizio`);
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
      await page.mouse.move(20, 10);
      await expect.poll(() => s.conta((r) => r.buio), { timeout: 15_000 }).toBe(1);
      if (!lento) await page.waitForTimeout(500);
      await azione(page);
      await expect.poll(() => davanti(app), { timeout: 15_000 }).toBe(atteso);
      if (davantiGet !== null) expect(s.conta((r) => r.davanti && r.metodo === 'GET')).toBe(davantiGet);
      if (/POST/.test(atteso)) expect(s.conta((r) => r.metodo === 'POST')).toBe(1);
    } finally { await s.chiudi(); }
  };
}
