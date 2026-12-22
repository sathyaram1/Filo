// Confronto con main: tutto in un file, perché lì gli aiuti della cartella non ci sono.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer, request as httpRequest } from 'node:http';
import { readFileSync } from 'node:fs';

const PDF = Buffer.from('%PDF-1.4\n% fattura di prova\n' + 'f'.repeat(4096));
async function ascolta(fn) {
  const srv = createServer(fn);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}
const pagina = (href) => `<!doctype html><html><body style="padding:40px"><a id="l" download href="${href}">scarica</a></body></html>`;
const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const riga = async (shell, id) => (await elenco(shell)).find((x) => x.id === id) || null;
const riprova = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riprova(i), id);
const riscarica = (shell, id) => shell.evaluate((i) => window.filoShell.downloads.riscarica(i), id);
const finita = async (shell, trova) => { const s = (await trova())?.state; return s === 'completed' || s === 'interrupted' ? s : 'attesa'; };
const idScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((x) => x.url === u); if (t) return t.id; }
  return null;
}, url);
const conLaScheda = (app, id, metodo, ...arg) => app.evaluate(({ BrowserWindow }, [i, m, a]) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs.some((t) => t.id === i))._filoTabs[m](i, ...a), [id, metodo, arg]);
async function paginaViva(app, url) {
  for (let i = 0; i < 150; i++) {
    for (const p of app.windows().filter((w) => !w.isClosed() && w.url() === url).reverse()) {
      try { if (await p.evaluate(() => document.documentElement.dataset.filoReady === '1' && !!document.getElementById('l'))) return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('nessuna scheda viva');
}

for (const azione of ['Riprova', 'Ri-scarica']) {
  test(`C accesso, scheda proxata chiusa: ${azione}`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const gia = azione === 'Ri-scarica';
    let aperto = gia;
    const viste = [];
    const dalProxy = [];
    const proxy = await ascolta((req, res) => {
      dalProxy.push(req.url);
      const u = new URL(req.url);
      const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
      req.pipe(fuori);
    });
    const sito = await ascolta((req, res) => {
      if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'entrato=si; Path=/' }); res.end(pagina('/accesso.pdf')); return; }
      if (req.url !== '/accesso.pdf') { res.writeHead(404); res.end(); return; }
      viste.push(String(req.headers.cookie || ''));
      if (!aperto) { res.writeHead(503); res.end('occupato'); return; }
      if (!/entrato/.test(String(req.headers.cookie || ''))) { res.writeHead(401); res.end('entra'); return; }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="accesso.pdf"' });
      res.end(PDF);
    });
    try {
      await app.evaluate(async (_e, e) => { await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: e, bypass: '<-loopback>' } }); }, `http://utente-{country}:segreto@127.0.0.1:${proxy.port}`);
      const url = `${sito.base}/pagina`;
      await openTab(url);
      await expect.poll(() => idScheda(app, url), { timeout: 15000 }).not.toBeNull();
      const tabId = await idScheda(app, url);
      expect(await conLaScheda(app, tabId, 'setTabProxy', 'FR')).toMatchObject({ ok: true });
      await (await paginaViva(app, url)).locator('#l').click();
      let r = null;
      await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.filename === 'accesso.pdf'); return r && r.state; }, { timeout: 30000 }).toBe(gia ? 'completed' : 'interrupted');
      await conLaScheda(app, tabId, 'closeTab');
      aperto = true;
      await (gia ? riscarica : riprova)(shell, r.id);
      const nuova = async () => (gia ? (await elenco(shell)).find((x) => x.id !== r.id) : riga(shell, r.id));
      await expect.poll(() => finita(shell, nuova), { timeout: 40000 }).toBe('completed');
      const file = dalProxy.filter((u) => /accesso\.pdf/.test(u)).length;
      console.log('MISURA', azione, JSON.stringify(viste), 'dal proxy', file);
      expect(file).toBe(viste.length);
    } finally { await sito.close(); await proxy.close(); }
  });
}

for (const azione of ['Riprova', 'Ri-scarica']) {
  for (const rimando of [false, true]) {
    test(`D sito che senza provenienza dà una pagina (rimando: ${rimando}): ${azione}`, async ({ shell, openTab }) => {
      test.setTimeout(90_000);
      const gia = azione === 'Ri-scarica';
      let base = '';
      let aperto = gia;
      const srv = await ascolta((req, res) => {
        if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(pagina('/protetto/manuale.pdf')); return; }
        if (!String(req.headers.referer || '').startsWith(base)) {
          if (rimando) { res.writeHead(302, { Location: '/pagina' }); res.end(); } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html>dalla pagina</html>'); }
          return;
        }
        if (!aperto) { res.writeHead(503); res.end('occupato'); return; }
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="manuale.pdf"' });
        res.end(PDF);
      });
      base = srv.base;
      try {
        const page = await openTab(`${base}/pagina`);
        await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
        await page.locator('#l').click();
        let r = null;
        await expect.poll(async () => { r = (await elenco(shell)).find((x) => /manuale/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe(gia ? 'completed' : 'interrupted');
        aperto = true;
        await (gia ? riscarica : riprova)(shell, r.id);
        const nuova = async () => (gia ? (await elenco(shell)).find((x) => x.id !== r.id) : riga(shell, r.id));
        await expect.poll(() => finita(shell, nuova), { timeout: 40000 }).toBe('completed');
        expect(readFileSync((await nuova()).savePath).subarray(0, 5).toString()).toBe('%PDF-');
      } finally { await srv.close(); }
    });
  }
}

test('F link su una pagina no-referrer: Riprova non dice da dove', async ({ shell, openTab }) => {
  test.setTimeout(90_000);
  const visti = [];
  let colpi = 0;
  const srv = await ascolta((req, res) => {
    if (req.url.startsWith('/pagina')) { res.writeHead(200, { 'Content-Type': 'text/html', 'Referrer-Policy': 'no-referrer' }); res.end(pagina('/f/riservato.pdf')); return; }
    visti.push(String(req.headers.referer || ''));
    if (++colpi < 3) { res.writeHead(503); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="riservato.pdf"' });
    res.end(PDF);
  });
  try {
    const page = await openTab(`${srv.base}/pagina?token=segreto`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => /riservato/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    await riprova(shell, r.id);
    await expect.poll(() => finita(shell, () => riga(shell, r.id)), { timeout: 40000 }).not.toBe('attesa');
    console.log('MISURA referer', JSON.stringify(visti));
    expect(visti).toEqual(visti.map(() => ''));
  } finally { await srv.close(); }
});

test('G server spento: Riprova lo dice in fretta', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(pagina('/spento.pdf')); return; }
    res.writeHead(503); res.end('occupato');
  });
  const page = await openTab(`${srv.base}/pagina`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await page.locator('#l').click();
  let r = null;
  await expect.poll(async () => { r = (await elenco(shell)).find((x) => /spento/.test(x.url)); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
  await srv.close();
  const t0 = Date.now();
  await riprova(shell, r.id);
  await expect.poll(() => finita(shell, () => riga(shell, r.id)), { timeout: 60000, intervals: [100] }).toBe('interrupted');
  const ms = Date.now() - t0;
  console.log('MISURA spento', ms);
  expect(ms).toBeLessThan(10000);
});
