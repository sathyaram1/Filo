// Pezzi comuni alle prove di #3381: un proxy che pretende la password (come i fornitori veri), un sito col file, la
// scheda aperta dalla Francia.
import { expect } from '../../fixtures/electron.mjs';
import { createServer, request as httpRequest } from 'node:http';

export const PDF = Buffer.from('%PDF-1.4\n% fattura di prova\n' + 'f'.repeat(4096));

export async function ascolta(fn) {
  const srv = createServer(fn);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    port: srv.address().port,
    base: `http://127.0.0.1:${srv.address().port}`,
    close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }),
  };
}

// `viste`: le richieste inoltrate, con l'utente presentato; senza password risponde 407 e non inoltra.
export const proxyConPassword = () => proxy(true);
export const proxySenzaPassword = () => proxy(false);
async function proxy(password) {
  const viste = [];
  const rifiutate = [];
  const srv = await ascolta((req, res) => {
    const m = /^Basic (.+)$/.exec(String(req.headers['proxy-authorization'] || ''));
    const chi = m ? Buffer.from(m[1], 'base64').toString() : '';
    if (password && !/^utente-[a-z]{2}:segreto$/.test(chi)) {
      rifiutate.push(req.url);
      res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="fornitore"' }); res.end(); return;
    }
    viste.push({ url: req.url, chi });
    const u = new URL(req.url);
    const h = { ...req.headers };
    delete h['proxy-authorization'];
    const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers: h }, (r) => {
      res.writeHead(r.statusCode, r.headers); r.pipe(res);
    });
    fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
    req.pipe(fuori);
  });
  return { ...srv, viste, rifiutate };
}

export const pagina = (href) => `<!doctype html><html><body style="padding:40px"><a id="l" download href="${href}">scarica</a></body></html>`;

// Un sito con /pagina e un file che risponde «occupato» finché `stato.aperto`. `biscotto`: il file vuole l'accesso preso
// aprendo la pagina. `lento`: il file scende a pezzi, senza finire.
export async function sitoOccupato(nome, { biscotto = false, lento = false, aperto = false } = {}) {
  const stato = { aperto, viste: [] };
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(biscotto ? { 'Set-Cookie': 'entrato=si; Path=/' } : {}) });
      res.end(pagina(`/${nome}`)); return;
    }
    if (u.pathname !== `/${nome}`) { res.writeHead(404); res.end(); return; }
    const cookie = String(req.headers.cookie || '');
    stato.viste.push({ cookie, referer: String(req.headers.referer || '') });
    if (!stato.aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    if (biscotto && !/entrato=si/.test(cookie)) { res.writeHead(401, { 'Content-Type': 'text/plain' }); res.end('entra prima'); return; }
    const pezzo = Buffer.alloc(64 * 1024, 7);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': lento ? pezzo.length * 800 : PDF.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    if (!lento) { res.end(PDF); return; }
    const t = setInterval(() => { if (!res.destroyed) res.write(pezzo); }, 200);
    res.on('close', () => clearInterval(t));
  });
  return { ...srv, stato };
}

export const riprova = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riprova(i), id);
export const riscarica = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riscarica(i), id);
export const elenco =async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
export const riga = async (shell, id) => (await elenco(shell)).find((x) => x.id === id) || null;

export const impostaFornitore = (app, porta) => app.evaluate(async (_e, endpoint) => {
  await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: endpoint, bypass: '<-loopback>' } });
}, `http://utente-{country}:segreto@127.0.0.1:${porta}`);

export const idScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((x) => x.url === u); if (t) return t.id; }
  return null;
}, url);
export const conLaScheda = (app, id, metodo, ...arg) => app.evaluate(({ BrowserWindow }, [i, m, a]) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs.some((t) => t.id === i))._filoTabs[m](i, ...a), [id, metodo, arg]);

export async function paginaViva(app, url) {
  for (let i = 0; i < 150; i++) {
    for (const p of app.windows().filter((w) => !w.isClosed() && w.url() === url).reverse()) {
      try { if (await p.evaluate(() => document.documentElement.dataset.filoReady === '1' && !!document.getElementById('l'))) return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`nessuna scheda viva su ${url}`);
}

// Apre `url` dalla Francia, clicca il link e aspetta che la riga di `nome` arrivi a `stato`.
export async function dallaFrancia(app, shell, apri, url, nome, stato = 'interrupted') {
  await apri(url);
  await expect.poll(() => idScheda(app, url), { timeout: 15000 }).not.toBeNull();
  const tabId = await idScheda(app, url);
  expect(await conLaScheda(app, tabId, 'setTabProxy', 'FR')).toMatchObject({ ok: true, country: 'fr' });
  const page = await paginaViva(app, url);
  await page.locator('#l').click();
  let r = null;
  await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.filename === nome); return r && r.state; }, { timeout: 30000 }).toBe(stato);
  return { tabId, id: r.id };
}
