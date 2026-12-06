// #2555.7 — nel pannello degli scaricamenti il tasto destro risponde in ogni stato del file (in arrivo, in pausa,
// annullato), con le stesse azioni dei pulsanti della riga; e nei menu a icone della finestra la riga del nome a riposo
// dice di cosa parla il menu, come nel tasto destro delle pagine.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { aspettaGriglia, rigaDelNome, scegli, fotoDelMenu, tastoDestro, apriEAspetta } from './helpers/menuLinguetta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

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

// #2817.1 — le azioni di un file si decidono in un posto: annullato, il pannello offre quello che offre la pagina, coi
// suoi nomi, e le voci in più funzionano anche da lì.
test('annullato: il tasto destro del pannello ha le voci della pagina Scaricamenti, e «Copia percorso» e «Ri-scarica» funzionano', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serverLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/lento.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 15000 }).toBe('progressing');
    await shell.evaluate((id) => window.filoShell.downloads.cancel(id), (await lento(shell)).id);
    await expect.poll(async () => (await lento(shell))?.state, { timeout: 10000 }).toBe('cancelled');
    const rec = await lento(shell);
    const ATTESE = ['Apri cartella', 'Copia percorso', 'Ri-scarica', 'Rimuovi'];

    // La pagina Scaricamenti, sulla stessa riga.
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'lento.pdf' }) });
    await expect(voce).toBeVisible({ timeout: 10000 });
    await expect(voce.locator('.dl-btn')).toHaveText(['Ri-scarica', 'Rimuovi']);
    await voce.click({ button: 'right' });
    const menu = menuDi(dl);
    for (const n of ATTESE) await expect(menu.voce(n)).toBeVisible();
    await expect(menu.voce('Rimuovi dalla lista')).toHaveCount(0);
    await dl.locator('h1').click();

    // Il pannello, con gli stessi pulsanti e lo stesso tasto destro.
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });
    await expect(riga.locator('.dl-row-btn')).toHaveText(['Ri-scarica', 'Rimuovi']);
    await riga.click({ button: 'right' });
    expect((await aspettaGriglia(app, ATTESE)).map((c) => c.nome)).toEqual(ATTESE);
    await fotoDelMenu(app, join(SHOTS, 'scaricamenti-pannello-menu-annullato.png'));
    await scegli(app, 'Copia percorso');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);

    // «Ri-scarica» ne fa partire una copia nuova dallo stesso indirizzo; quella annullata resta com'è.
    await sceltaDalPannello(app, riga, 'Ri-scarica');
    await expect.poll(async () => (await elenco(shell)).filter((r) => r.id !== rec.id && /^lento/.test(r.filename) && r.state === 'progressing').length, { timeout: 15000 }).toBe(1);
    expect((await elenco(shell)).find((r) => r.id === rec.id)?.state).toBe('cancelled');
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
