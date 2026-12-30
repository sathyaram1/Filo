// Per le prove dei file rifatti da un altro paese: un fornitore finto che pretende la password come quelli veri, un sito
// col file, e la scheda aperta dalla Francia. Tutto sul loopback, che nelle impostazioni passa dal proxy.
import { expect } from '../fixtures/electron.mjs';
import { createServer, request as httpRequest } from 'node:http';

export const PDF = Buffer.from('%PDF-1.4\n% fattura di prova\n' + 'f'.repeat(4096));
export const FRANCIA = { country: 'fr', tier: 'datacenter' };

export async function ascolta(fn) {
  const srv = createServer(fn);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    port: srv.address().port,
    base: `http://127.0.0.1:${srv.address().port}`,
    close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }),
  };
}

// `viste`: le richieste inoltrate, con l'utente presentato («utente-fr:segreto»). Senza password risponde 407 e basta.
export async function fornitoreConPassword() {
  const viste = [];
  const srv = await ascolta((req, res) => {
    const m = /^Basic (.+)$/.exec(String(req.headers['proxy-authorization'] || ''));
    const chi = m ? Buffer.from(m[1], 'base64').toString() : '';
    if (!/^utente-[a-z]{2}:segreto$/.test(chi)) {
      res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="fornitore"' });
      res.end();
      return;
    }
    viste.push({ url: req.url, chi });
    const u = new URL(req.url);
    const headers = { ...req.headers };
    delete headers['proxy-authorization'];
    const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.on('error', () => res.destroy());
      r.pipe(res);
    });
    fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
    req.pipe(fuori);
  });
  return { ...srv, viste, dalPaese: (nome) => viste.filter((v) => v.url.includes(nome)).map((v) => v.chi) };
}

// /pagina fa entrare (un cookie) e porta il link; il file vuole l'accesso. `stato.modo`: 'subito', 'lento' (scende a
// pezzi senza finire) o 'occupato'; `senzaAccesso`: il file si dà a tutti. `viste`: i cookie di ogni richiesta del file.
export async function sitoDelFile(nome, modo = 'subito') {
  const stato = { modo, senzaAccesso: false, viste: [] };
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'entrato=si; Path=/' });
      res.end(`<!doctype html><html><body style="padding:40px"><a id="l" download href="/${nome}">fattura</a></body></html>`);
      return;
    }
    if (u.pathname !== `/${nome}`) { res.writeHead(404); res.end(); return; }
    const cookie = String(req.headers.cookie || '');
    stato.viste.push(cookie);
    const testo = (codice, frase) => { res.writeHead(codice, { 'Content-Type': 'text/plain' }); res.end(frase); };
    if (stato.modo === 'occupato') { testo(503, 'occupato'); return; }
    if (!/entrato=si/.test(cookie) && !stato.senzaAccesso) { testo(401, 'entra prima'); return; }
    const pezzo = Buffer.alloc(64 * 1024, 7);
    const lento = stato.modo === 'lento';
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': lento ? pezzo.length * 800 : PDF.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    if (!lento) { res.end(PDF); return; }
    const t = setInterval(() => { if (!res.destroyed) res.write(pezzo); }, 200);
    res.on('close', () => clearInterval(t));
  });
  return { ...srv, stato, pagina: `${srv.base}/pagina`, file: `${srv.base}/${nome}` };
}

export const impostaFornitore = (app, porta) => app.evaluate(async (_e, endpoint) => {
  await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: endpoint, bypass: '<-loopback>' } });
}, porta ? `http://utente-{country}:segreto@127.0.0.1:${porta}` : '');

const idScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((x) => x.url === u); if (t) return t.id; }
  return null;
}, url);
export const conLaScheda = (app, id, metodo, ...arg) => app.evaluate(({ BrowserWindow }, [i, m, a]) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs.some((t) => t.id === i))._filoTabs[m](i, ...a), [id, metodo, arg]);

// La scheda passata dal proxy ha una vista nuova: la pagina viva è quella con l'elemento pronto.
async function paginaViva(app, url, elemento) {
  for (let i = 0; i < 150; i++) {
    for (const p of app.windows().filter((w) => !w.isClosed() && w.url() === url).reverse()) {
      try { if (await p.evaluate((s) => document.documentElement.dataset.filoReady === '1' && !!document.querySelector(s), elemento)) return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`nessuna scheda viva su ${url}`);
}

export async function apriDallaFrancia(app, apri, url, elemento = '#l') {
  await apri(url);
  await expect.poll(() => idScheda(app, url), { timeout: 15000 }).not.toBeNull();
  const tabId = await idScheda(app, url);
  expect(await conLaScheda(app, tabId, 'setTabProxy', 'FR')).toMatchObject({ ok: true, country: 'fr' });
  return { tabId, page: await paginaViva(app, url, elemento) };
}

export const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
export const riga = async (shell, id) => (await elenco(shell)).find((x) => x.id === id) || null;
export const chiedi = (shell, azione, id) => shell.evaluate(([a, i]) => window.filoShell.downloads[a](i), [azione, id]);

// Clicca il link e aspetta che la riga arrivi a `stato`; 'cancelled': il file scende piano e lo si annulla.
export async function scarica(shell, page, nome, stato = 'completed') {
  await page.locator('#l').click();
  let r = null;
  const arriva = (s) => expect.poll(async () => { r = (await elenco(shell)).find((x) => x.filename === nome); return r && r.state; }, { timeout: 30000 }).toBe(s);
  await arriva(stato === 'cancelled' ? 'progressing' : stato);
  if (stato === 'cancelled') { await chiedi(shell, 'cancel', r.id); await arriva('cancelled'); }
  expect(r.paese).toEqual(FRANCIA);
  return r;
}

// Preme `azione` e torna come finisce la riga rifatta: la stessa per «Riprova», una nuova per «Ri-scarica».
export async function rifai(shell, azione, id) {
  const gia = (await elenco(shell)).map((x) => x.id);
  expect(await chiedi(shell, azione, id)).toMatchObject({ ok: true });
  let r = null;
  await expect.poll(async () => {
    r = (await elenco(shell)).find((x) => (azione === 'riprova' ? x.id === id : !gia.includes(x.id))) || null;
    return !!r && (r.state === 'completed' || r.state === 'interrupted');
  }, { timeout: 45000 }).toBe(true);
  return r;
}
