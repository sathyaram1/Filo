// Verifica #2817.1, giro 1: mentre un file scende, il tasto destro della pagina Scaricamenti dava «Copia percorso»
// (il percorso c'è già); con le azioni decise in un posto solo la voce sparisce, da pagina e pannello.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { aspettaGriglia } from '../../helpers/menuLinguetta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function serverLento() {
  const srv = createServer((req, res) => {
    const pezzi = 90;
    const pezzo = Buffer.alloc(16 * 1024, 0x61);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pezzo.length * pezzi,
      'Content-Disposition': 'attachment; filename="lento.pdf"' });
    let n = 0;
    const t = setInterval(() => {
      if (res.destroyed) { clearInterval(t); return; }
      res.write(pezzo);
      if (++n >= pezzi) { clearInterval(t); res.end(); }
    }, 1000);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const lento = async (shell) => (await elenco(shell)).find((r) => r.filename === 'lento.pdf') || null;

test('r1 in arrivo: il tasto destro della pagina e del pannello offre «Copia percorso», e copia il percorso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serverLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/lento.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 15000 }).toBe('progressing');
    await expect.poll(async () => (await lento(shell))?.savePath || '', { timeout: 10000 }).not.toBe('');
    const rec = await lento(shell);

    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'lento.pdf' }) });
    await expect(voce).toBeVisible({ timeout: 10000 });
    await voce.click({ button: 'right' });
    const menu = menuDi(dl);
    await expect(menu.voce('Annulla')).toBeVisible();
    await expect(menu.voce('Copia percorso')).toBeVisible();
    await menu.voce('Copia percorso').click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);

    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });
    await riga.click({ button: 'right' });
    expect((await aspettaGriglia(app, ['Annulla'])).map((c) => c.nome)).toContain('Copia percorso');
  } finally { await srv.close(); }
});
