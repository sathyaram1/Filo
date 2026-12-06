import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sitoCheTarda(ms) {
  const attese = [];
  const server = createServer((req, res) => {
    const t = setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Pagina tardiva</title></head><body><h1>Pagina tardiva</h1></body></html>');
    }, ms);
    attese.push({ res, t });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const chiudi = async () => {
    for (const { res, t } of attese.splice(0)) { clearTimeout(t); try { res.end(''); } catch (_) {} }
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  };
  return { url: `http://localhost:${server.address().port}/p`, chiudi };
}

test('una scheda chiusa prima che il sito risponda torna in Chiuse di recente col suo indirizzo, non come Nuova scheda', async ({ app, testServer, openTab }) => {
  const sito = await sitoCheTarda(15000);
  try {
    await testServer.openReady(openTab, '<!doctype html><title>Finestra normale</title><h1>Finestra normale</h1>');
    await app.evaluate(({ BrowserWindow }, u) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      w._filoTabs.openTab(u); w.show(); w.focus();
    }, sito.url);
    await new Promise((r) => setTimeout(r, 800));
    const titoloScheda = await app.evaluate(({ BrowserWindow }, u) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => x.url === u);
      const titolo = t && t.title;
      w._filoTabs.closeTab(t.id);
      return titolo;
    }, sito.url);
    console.log('titolo della scheda in attesa:', titoloScheda);
    let voce = null;
    await expect.poll(async () => {
      voce = await app.evaluate(async (_e, u) => ((await globalThis.SN_ARCHIVED_TABS.list()) || []).find((p) => p.url === u) || null, sito.url);
      return !!voce;
    }, { timeout: 12000 }).toBe(true);
    console.log('titolo archiviato:', voce.title);
    expect(voce.title).not.toBe('Nuova scheda');
  } finally {
    await sito.chiudi();
  }
});
