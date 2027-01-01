// #410.2 — "Salva file" nel menu del tasto destro su un link a un file.
//
// Il gemello di "Salva immagine come…": oggi il clic destro su un link offriva
// solo apri/copia/salva-per-dopo/condividi, mancava lo scaricamento del file
// puntato. La voce "Salva file" deve:
//  1) comparire SOLO sui link a un file (PDF, ZIP, allegato…), non sui link a
//     un'altra pagina (scaricare l'HTML non ha senso);
//  2) scaricare il file passando per l'intercettazione dei download di #410.1,
//     così menu e clic sul link producono lo STESSO risultato visibile
//     (parità dei cammini): file su disco + voce di cronologia "completato".
//
// Asserisce il SUCCESSO (il file arriva e viene registrato), non l'assenza di un
// errore. Senza il fix la voce non esiste → il primo assert (voce visibile) è
// rosso. In test FILO_DOWNLOAD_DIR salva direttamente nella cartella isolata,
// senza il dialogo nativo (impossibile da automatizzare headless).

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from './helpers/menuContestuale.mjs';

// Un finto "PDF": basta che sia un file con byte noti servito come allegato.
const FILE = Buffer.from('%PDF-1.4\n% finto pdf #410.2\n' + 'y'.repeat(1024));

test('clic destro su un link a un file → "Salva file" scarica e registra il file (parità col clic)', async ({ app, shell, openTab, testServer }) => {
  // Server del file: risponde con Content-Disposition:attachment. Porta diversa
  // dal testServer ⇒ altra origine, come nel caso reale.
  const fileServer = createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': FILE.length,
      'Content-Disposition': 'attachment; filename="manuale.pdf"',
    });
    res.end(FILE);
  });
  await new Promise((r) => fileServer.listen(0, '127.0.0.1', r));
  const fileUrl = `http://127.0.0.1:${fileServer.address().port}/manuale.pdf`;

  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px">
      <h1>Pagina con un allegato</h1>
      <a id="file" href="${fileUrl}">Il manuale (PDF)</a>
      <p><a id="pagina" href="https://esempio.invalid/altra-pagina">Un'altra pagina</a></p>
    </body></html>`);
    const pageUrl = page.url();

    // 1) Sul link a un FILE la voce compare.
    await page.locator('#file').click({ button: 'right' });
    const save = menuDi(page).locator('.sn-menu button', { hasText: 'Salva file' });
    await expect(save).toBeVisible();

    // 2) Sceglierla scarica il file: byte giusti su disco…
    await save.click();
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    expect(dir).toBeTruthy();
    await expect
      .poll(() => (existsSync(dir) ? readdirSync(dir) : []), { timeout: 15000 })
      .toContain('manuale.pdf');
    expect(readFileSync(join(dir, 'manuale.pdf')).equals(FILE)).toBe(true);

    // …e una voce di cronologia "completato" (lo stesso stato del clic sul link).
    await expect.poll(async () => {
      const r = await shell.evaluate(() => window.filoShell.downloads.list());
      const e = ((r && r.items) || []).find((it) => it.filename === 'manuale.pdf');
      return e ? e.state : null;
    }, { timeout: 15000 }).toBe('completed');
    const list = (await shell.evaluate(() => window.filoShell.downloads.list())).items;
    const entry = list.find((it) => it.filename === 'manuale.pdf');
    expect(entry.totalBytes).toBe(FILE.length);
    expect(entry.savePath).toContain('manuale.pdf');

    // La scheda NON è navigata sul PDF: resta sulla pagina di partenza.
    expect(page.url()).toBe(pageUrl);

    // 3) Sul link a una PAGINA la voce NON compare (scaricherebbe l'HTML).
    await page.locator('#pagina').click({ button: 'right' });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
    await expect(menuDi(page).locator('.sn-menu button', { hasText: 'Salva file' })).toHaveCount(0);
    // …ma le altre azioni sul link ci sono ancora (il menu non si è impoverito).
    // L'indirizzo del link si prende con Condividi (#3069.5).
    await expect(menuDi(page).locator('.sn-menu button', { hasText: 'Condividi link' })).toBeVisible();
  } finally {
    try { fileServer.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => fileServer.close(r));
  }
});

// Un sito che dà il file solo a chi arriva da una pagina: come al clic, il nome è quello della pagina, il suo sito vede da
// dove si arriva, un altro solo l'origine, e nessuno se il collegamento chiede di tacerlo.
test('«Salva file» prende il nome dato dalla pagina e dice da dove si arriva quanto il clic', async ({ shell, openTab }) => {
  const viste = {};
  let deposito = '';
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/p') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset=utf-8><body style="padding:40px"><a id="nome" download="fattura marzo.pdf" href="/get?id=5">fattura</a>
        <p><a id="altrove" href="/via/listino.pdf">listino</a></p><p><a id="muto" rel="noreferrer" href="/get/muto.pdf">muto</a></p>`);
      return;
    }
    if (u.pathname === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    const da = req.headers.referer || '';
    (viste[req.url] ||= new Set()).add(da);
    if (u.pathname.startsWith('/via/')) { res.writeHead(302, { Location: `${deposito}/get/listino.pdf` }); res.end(); return; }
    if (!da) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': FILE.length });
    res.end(FILE);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  deposito = `http://localhost:${srv.address().port}`;
  const riga = (nome) => shell.evaluate((n) => window.filoShell.downloads.list().then((r) => ((r && r.items) || []).find((x) => x.filename === n)?.state || null), nome);
  try {
    const page = await openTab(`${base}/p`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    for (const [id, nome, esito] of [['#nome', 'fattura marzo.pdf', 'completed'], ['#altrove', 'listino.pdf', 'completed'], ['#muto', 'muto.pdf', 'interrupted']]) {
      await page.locator(id).click({ button: 'right' });
      await menuDi(page).locator('.sn-menu button', { hasText: 'Salva file' }).click();
      await expect.poll(() => riga(nome), { timeout: 15000 }).toBe(esito);
    }
    const dette = Object.fromEntries(Object.entries(viste).map(([u, s]) => [u, [...s].filter(Boolean)]));
    expect(dette).toEqual({ '/get?id=5': [`${base}/p`], '/via/listino.pdf': [`${base}/p`], '/get/listino.pdf': [`${base}/`], '/get/muto.pdf': [] });
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});
