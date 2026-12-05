// Verifica #1805 giro 1 (#777): con Privacy massima, uno scaricamento dall'incognito resta della sua finestra e non va
// nella cronologia su disco (#588.2), anche ora che ogni sito ha il suo spazio.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(2048));

test('Privacy massima in incognito: il file scaricato sta nell\'elenco della finestra incognito e non su disco', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const srv = createServer((req, res) => {
    if (req.url.startsWith('/report.pdf')) {
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="report-priv.pdf"' });
      res.end(PDF);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><a id="pdf" href="/report.pdf">Scarica</a>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => w._filoTabs && !w._filoIncognito && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
    await shell.evaluate(() => window.filoShell.openIncognito());
    let incog = null;
    await expect.poll(() => { incog = app.windows().find((w) => { try { return w.url().includes('incognito=1'); } catch (_) { return false; } }); return !!incog; }, { timeout: 15000 }).toBe(true);
    await incog.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10000 });
    await app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(url), base + '/');
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => { try { return w.url().startsWith(base); } catch (_) { return false; } }); return !!page; }, { timeout: 15000 }).toBe(true);
    const part = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.tabs.map((t) => t.partition || ''));
    expect(part.some((p) => /-priv-/.test(p)), `partizioni: ${JSON.stringify(part)}`).toBe(true);
    await page.locator('#pdf').click();
    const elenco = async (sh) => ((await sh.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
    await expect.poll(async () => (await elenco(incog)).find((it) => it.filename === 'report-priv.pdf')?.state ?? null, { timeout: 20000 }).toBe('completed');
    expect((await elenco(shell)).find((it) => it.filename === 'report-priv.pdf')).toBeUndefined();
    const disco = await app.evaluate(async () => ((await globalThis.__filoStorage.get('downloads')).downloads || []).map((d) => d.filename));
    expect(disco).not.toContain('report-priv.pdf');
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});
