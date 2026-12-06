// Verifica #941.2 giro 1, rilievo 1: un video salvato dal tasto destro e arrivato lascia l'avviso «Scaricamento avviato»
// accanto al «Video salvato» della pagina. Successo: a file arrivato l'avviso di via non c'è più (o è diventato la fine).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const GROSSO = 8 * 1024 * 1024;

async function apriServer() {
  const aperte = new Set();
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': GROSSO });
    res.write(Buffer.alloc(64 * 1024, 1));
    aperte.add(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    finisci() { for (const r of aperte) { try { r.end(Buffer.alloc(GROSSO - 64 * 1024, 1)); } catch (_) {} } aperte.clear(); },
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const statoDi = async (shell, re) => {
  const r = await shell.evaluate(() => window.filoShell.downloads.list());
  return (((r && r.items) || []).find((it) => re.test(it.filename)) || {}).state ?? null;
};
const avvisoDiVia = (dove, nome) => dove.locator('.shell-notif-msg', { hasText: `Scaricamento avviato: ${nome}` });

test('r1 a video arrivato l\'avviso di via non resta a dire che è partito accanto a «Video salvato»', async ({ shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Pagina col video</title></head><body style="padding:24px">
      <video id="v" src="${srv.base}/finito.mp4" preload="none" width="320" height="180" style="display:block;background:#333"></video></body></html>`);
    await page.locator('#v').click({ button: 'right', position: { x: 20, y: 20 } });
    const voce = menuDi(page).locator('.sn-menu button', { hasText: 'Salva video come' });
    await expect(voce).toBeVisible();
    await voce.click();
    await expect.poll(() => statoDi(shell, /finito/), { timeout: 20_000 }).toBe('progressing');
    const vista = await avvisi();
    await expect(avvisoDiVia(vista, 'finito.mp4')).toBeVisible({ timeout: 10_000 });

    srv.finisci();
    await expect.poll(() => statoDi(shell, /finito/), { timeout: 30_000 }).toBe('completed');
    // Un link al traguardo cambia lo stesso avviso in «Scaricato» all'istante: qui si concede un secondo.
    await expect(avvisoDiVia(vista, 'finito.mp4')).toHaveCount(0, { timeout: 1000 });
  } finally { await srv.close(); }
});
