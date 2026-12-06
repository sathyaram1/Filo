// #2555.7 — nel pannello degli scaricamenti il tasto destro risponde in ogni stato del file (in arrivo, in pausa,
// annullato), con le stesse azioni dei pulsanti della riga; e nei menu a icone della finestra la riga del nome a riposo
// dice di cosa parla il menu, come nel tasto destro delle pagine.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { aspettaGriglia, rigaDelNome, scegli, fotoDelMenu, tastoDestro, apriEAspetta } from './helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');

// Un file che scende a pezzi in `ms`: abbastanza lento da restare a metà mentre lo si usa.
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
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));

async function sceltaDalPannello(app, riga, testo) {
  await riga.click({ button: 'right' });
  await aspettaGriglia(app, [testo]);
  await scegli(app, testo);
  await expect.poll(() => menuInVista(app)).toBe(false);
}

test('pannello degli scaricamenti: tasto destro su un file in arrivo → Pausa, Riprendi, Annulla, poi Rimuovi', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serverLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/lento.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 15000 }).toBe('progressing');
    const rec = await lento(shell);
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });

    // Le stesse azioni dei pulsanti della riga, a icone; a riposo la riga del nome dice di cosa parla il menu.
    await riga.click({ button: 'right' });
    const celle = await aspettaGriglia(app, ['Pausa', 'Annulla']);
    expect(celle.map((c) => c.detto)).toEqual(['Pausa · P', 'Annulla · X', 'Rimuovi · T']);
    expect(await rigaDelNome(app)).toEqual({ testo: 'lo scaricamento', riposo: true });
    await fotoDelMenu(app, join(SHOTS, 'scaricamenti-pannello-menu-in-arrivo.png'));
    expect(await rigaDelNome(app, 'Pausa')).toEqual({ testo: 'Pausa · P', riposo: false });
    expect(await rigaDelNome(app, '')).toEqual({ testo: 'lo scaricamento', riposo: true });
    await scegli(app, 'Pausa');
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 10000 }).toBe('paused');
    await expect(riga.locator('.dl-row-btn', { hasText: 'Riprendi' })).toBeVisible();

    await sceltaDalPannello(app, riga, 'Riprendi');
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 10000 }).toBe('progressing');

    await sceltaDalPannello(app, riga, 'Annulla');
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 10000 }).toBe('cancelled');

    // Annullato, resta da toglierlo dall'elenco: anche dal tasto destro.
    await sceltaDalPannello(app, riga, 'Rimuovi');
    await expect.poll(async () => !!(await lento(shell)), { timeout: 10000 }).toBe(false);
  } finally { await srv.close(); }
});

test('la riga del nome a riposo nel menu della linguetta dice «la scheda», e ci torna lasciando le icone', async ({ app, shell, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Una</title><p>una'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaGriglia(app, ['Chiudi']);
  expect(await rigaDelNome(app)).toEqual({ testo: 'la scheda', riposo: true });
  await fotoDelMenu(app, join(SHOTS, 'linguetta-menu-riposo.png'));
  expect((await rigaDelNome(app, 'Chiudi')).testo).toMatch(/^Chiudi · la scheda/);
  expect(await rigaDelNome(app, '')).toEqual({ testo: 'la scheda', riposo: true });
});
