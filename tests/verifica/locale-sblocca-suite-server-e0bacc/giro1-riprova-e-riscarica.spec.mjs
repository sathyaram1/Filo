// Verifica: «Riprova» e «Ri-scarica» portano il file intero, nella finestra da cui era partito, normale e in incognito.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));

async function sito() {
  const stato = { guasto: true, biscotti: [] };
  const srv = createServer((req, res) => {
    if (!req.url.startsWith('/report.pdf')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'accesso=mio; Path=/' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/report.pdf">Scarica</a></body></html>');
      return;
    }
    stato.biscotti.push(String(req.headers.cookie || ''));
    if (stato.guasto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="report.pdf"' });
    res.end(PDF);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    stato,
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

async function trovaPagina(app, prova) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } }); return !!p; }, { timeout: 20000 }).toBe(true);
  return p;
}

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const azione = (shell, nome, id) => shell.evaluate(([n, i]) => window.filoShell.downloads[n](i), [nome, id]);

async function giro(barra, page, srv) {
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 15000 });
  await page.locator('#l').click();
  await expect.poll(async () => (await elenco(barra))[0]?.state, { timeout: 30000 }).toBe('interrupted');
  const [{ id }] = await elenco(barra);

  srv.stato.guasto = false;
  // Due clic di fila: una riga sola, uno scaricamento solo.
  const prima = srv.stato.biscotti.length;
  const esiti = await Promise.all([azione(barra, 'riprova', id), azione(barra, 'riprova', id)]);
  for (const e of esiti) expect(e).toMatchObject({ ok: true });
  await expect.poll(async () => (await elenco(barra)).map((x) => [x.id, x.state]), { timeout: 30000 }).toEqual([[id, 'completed']]);
  expect(srv.stato.biscotti.length - prima).toBe(1);
  expect(readFileSync((await elenco(barra))[0].savePath).equals(PDF)).toBe(true);

  expect(await azione(barra, 'riscarica', id)).toMatchObject({ ok: true });
  await expect.poll(async () => (await elenco(barra)).map((x) => x.state), { timeout: 30000 }).toEqual(['completed', 'completed']);
  const copia = (await elenco(barra)).find((x) => x.id !== id);
  expect(readFileSync(copia.savePath).equals(PDF)).toBe(true);
  // Stessa sessione del clic: ogni richiesta porta l'accesso fatto al sito.
  expect(srv.stato.biscotti.every((b) => b.includes('accesso=mio'))).toBe(true);
}

test('finestra normale: «Riprova» e «Ri-scarica» portano il file', async ({ shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = await sito();
  try { await giro(shell, await openTab(`${srv.base}/`), srv); } finally { await srv.close(); }
});

test('finestra in incognito: «Riprova» e «Ri-scarica» portano il file e la finestra normale non li vede', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const srv = await sito();
  try {
    await shell.evaluate(() => window.filoShell.openIncognito());
    const barra = await trovaPagina(app, (u) => u.includes('incognito=1'));
    await barra.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 15000 });
    await app.evaluate(({ BrowserWindow }, url) => {
      BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(url);
    }, `${srv.base}/`);
    await giro(barra, await trovaPagina(app, (u) => u.startsWith(srv.base)), srv);
    expect(await elenco(shell)).toEqual([]);
  } finally { await srv.close(); }
});
