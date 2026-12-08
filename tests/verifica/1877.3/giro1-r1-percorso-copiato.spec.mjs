// Verifica #1877.3 giro 1, rilievo 1: «Percorso copiato» sulla riga del pannello degli scaricamenti resta finché il
// pannello è aperto, invece del tempo che le Preferenze promettono per «Copiato».
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { aspettaGriglia, scegli } from '../../helpers/menuLinguetta.mjs';

async function serverLento() {
  const srv = createServer((req, res) => {
    const pezzi = 60;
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

test('r1 «Percorso copiato» nel pannello degli scaricamenti se ne va dopo il tempo promesso per «Copiato»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serverLento();
  try {
    await shell.evaluate((v) => window.filoShell.message({ type: 'update_settings', settings: { notifications: v } }),
      { durationSec: 2, breviSec: null, pulsanteSec: null });
    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#notifDurataEsempi')).toContainText('«Copiato» 0,9 s');

    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/lento.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    await expect.poll(async () => (await lento(shell))?.savePath || '', { timeout: 15000 }).not.toBe('');
    const rec = await lento(shell);
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });

    await riga.click({ button: 'right' });
    await aspettaGriglia(app, ['Copia percorso']);
    await scegli(app, 'Copia percorso');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);
    const nota = shell.locator('#dl-panel .dl-row-note', { hasText: 'Percorso copiato' });
    await expect(nota).toBeVisible({ timeout: 5000 });
    await shell.mouse.move(2, 400);
    await expect(nota, 'via dopo 0,9 s come «Copiato», non quando si chiude il pannello').toHaveCount(0, { timeout: 5000 });
    await expect(shell.locator('#dl-panel')).toBeVisible();
  } finally {
    await shell.evaluate((v) => window.filoShell.message({ type: 'update_settings', settings: { notifications: v } }),
      { durationSec: 5, breviSec: null, pulsanteSec: null }).catch(() => {});
    await srv.close();
  }
});
