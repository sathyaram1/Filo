import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { aspettaGriglia, rigaDelNome } from '../../helpers/menuLinguetta.mjs';

test('interrotto: tasto destro ha Riprova e Rimuovi', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 1024 * 1024,
      'Content-Disposition': 'attachment; filename="rotto.pdf"' });
    res.write(Buffer.alloc(32 * 1024, 0x61));
    setTimeout(() => res.destroy(), 1500);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${base}/rotto.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    const rec = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((r) => r.filename === 'rotto.pdf') || null;
    await expect.poll(async () => !!(await rec()), { timeout: 20000 }).toBe(true);
    const r = { ...(await rec()), state: 'interrupted' };
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, r);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'rotto.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });
    await riga.click({ button: 'right' });
    const celle = await aspettaGriglia(app, ['Riprova', 'Rimuovi']);
    console.log('CELLE', JSON.stringify(celle.map((c) => c.detto)));
    console.log('RIPOSO', JSON.stringify(await rigaDelNome(app)));
  } finally { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); }
});
