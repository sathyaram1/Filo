// #2555.7 — nel pannello degli scaricamenti il tasto destro risponde in ogni stato del file (in arrivo, in pausa,
// annullato), con le stesse azioni dei pulsanti della riga; e nei menu a icone della finestra la riga del nome a riposo
// dice di cosa parla il menu, come nel tasto destro delle pagine.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { aspettaGriglia, rigaDelNome, scegli, fotoDelMenu, tastoDestro, apriEAspetta } from './helpers/menuLinguetta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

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
    await expect.poll(async () => (await lento(shell))?.savePath || '', { timeout: 10000 }).not.toBe('');
    const rec = await lento(shell);

    // #2817.3 — il percorso c'è già mentre il file scende: la pagina Scaricamenti lo copia dal tasto destro, come su main.
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'lento.pdf' }) });
    await expect(voce).toBeVisible({ timeout: 10000 });
    await voce.click({ button: 'right' });
    const menu = menuDi(dl);
    await expect(menu.voce('Annulla')).toBeVisible();
    await menu.voce('Copia percorso').click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);
    await app.evaluate(({ clipboard }) => clipboard.writeText(''));

    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });

    // Le stesse azioni dei pulsanti della riga, più il percorso, a icone; a riposo la riga del nome dice di cosa parla il menu.
    await riga.click({ button: 'right' });
    const celle = await aspettaGriglia(app, ['Pausa', 'Annulla']);
    expect(celle.map((c) => c.nome)).toEqual(['Pausa', 'Annulla', 'Copia link', 'Copia percorso', 'Mostra negli Scaricamenti', 'Rimuovi']);
    expect(celle[0].detto).toBe('Pausa · P');
    expect(await rigaDelNome(app)).toEqual({ testo: 'lo scaricamento', riposo: true });
    await fotoDelMenu(app, join(SHOTS, 'scaricamenti-pannello-menu-in-arrivo.png'));
    expect(await rigaDelNome(app, 'Pausa')).toEqual({ testo: 'Pausa · P', riposo: false });
    expect(await rigaDelNome(app, '')).toEqual({ testo: 'lo scaricamento', riposo: true });
    await scegli(app, 'Copia percorso');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);
    await expect.poll(() => menuInVista(app)).toBe(false);

    await sceltaDalPannello(app, riga, 'Pausa');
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
    // In più, dal pannello: l'indirizzo e la sua riga nella pagina Scaricamenti (#2097).
    expect((await aspettaGriglia(app, ATTESE)).map((c) => c.nome))
      .toEqual(['Apri cartella', 'Copia link', 'Copia percorso', 'Ri-scarica', 'Mostra negli Scaricamenti', 'Rimuovi']);
    await fotoDelMenu(app, join(SHOTS, 'scaricamenti-pannello-menu-annullato.png'));
    await scegli(app, 'Copia percorso');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(rec.savePath);

    // «Ri-scarica» ne fa partire una copia nuova dallo stesso indirizzo; quella annullata resta com'è.
    await sceltaDalPannello(app, riga, 'Ri-scarica');
    await expect.poll(async () => (await elenco(shell)).filter((r) => r.id !== rec.id && /^lento/.test(r.filename) && r.state === 'progressing').length, { timeout: 15000 }).toBe(1);
    expect((await elenco(shell)).find((r) => r.id === rec.id)?.state).toBe('cancelled');
  } finally { await srv.close(); }
});

// #2835.1 — gli altri stati del tasto destro: il file interrotto riprova, e i due «sì» (Scarica, Apri comunque) nel
// menu restano spenti quanto i pulsanti della riga, poi rispondono.
async function ascolta(fn) {
  const srv = createServer(fn);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}
const nelMenu = (app, js) => app.evaluate(({ BrowserWindow }, js) => {
  const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
  return m ? m.webContents.executeJavaScript(js) : null;
}, js);
// Le celle del menu in vista, spente comprese: [{ nome, spenta }].
async function celle(app, nomi) {
  let c = null;
  await expect.poll(async () => {
    c = JSON.parse((await nelMenu(app, `JSON.stringify([...document.querySelectorAll('.griglia .cella')]
      .map((x) => ({ nome: x.getAttribute('aria-label'), spenta: x.classList.contains('spenta') })))`)) || 'null');
    return !!c && nomi.every((n) => c.some((x) => x.nome === n));
  }, { timeout: 8000, message: `menu con ${nomi.join(', ')}` }).toBe(true);
  return c;
}
// Il tasto destro sulla riga nello stesso giro del renderer in cui il suo «sì» si vede spento: l'attimo che lo arma
// non passa fra il controllo e il clic. Il pointerdown è quello del tasto vero.
function destroColSiSpento(shell, nome, si) {
  return shell.waitForFunction(([nome, si]) => {
    const riga = [...document.querySelectorAll('#dl-panel .dl-row')].find((x) => x.textContent.includes(nome));
    const b = riga && [...riga.querySelectorAll('.dl-row-btn')].find((x) => x.textContent === si);
    if (!b || !b.disabled) return false;
    const r = riga.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, button: 2, clientX: Math.round(r.left + 20), clientY: Math.round(r.top + r.height / 2) };
    riga.dispatchEvent(new PointerEvent('pointerdown', o));
    riga.dispatchEvent(new MouseEvent('contextmenu', o));
    return true;
  }, [nome, si], { polling: 'raf', timeout: 15000 });
}
async function chiudiMenu(app) {
  await nelMenu(app, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await expect.poll(() => menuInVista(app)).toBe(false);
}

test('interrotto: il tasto destro del pannello offre «Riprova», e il file riparte e arriva', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await ripresaSpenta(app);
  const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));
  let richieste = 0;
  const srv = await ascolta((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/rotto.pdf">Scarica</a></body></html>');
      return;
    }
    if (p !== '/rotto.pdf') { res.writeHead(404); res.end(); return; }
    // La prima volta il server è occupato: lo scaricamento resta interrotto. Riprovando arriva.
    if (++richieste === 1) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="rotto.pdf"' });
    res.end(PDF);
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    const rotto = async () => (await elenco(shell)).find((r) => r.url.endsWith('/rotto.pdf')) || null;
    await expect.poll(async () => (await rotto())?.state, { timeout: 30000 }).toBe('interrupted');
    const rec = await rotto();
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs).webContents.send('shell:download', { kind: 'ask', item: it });
    }, rec);
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'rotto.pdf' });
    await expect(riga).toBeVisible({ timeout: 10000 });

    await riga.click({ button: 'right' });
    const nomi = (await aspettaGriglia(app, ['Riprova', 'Rimuovi'])).map((c) => c.nome);
    expect(nomi.slice(-3)).toEqual(['Riprova', 'Mostra negli Scaricamenti', 'Rimuovi']);
    await scegli(app, 'Riprova');
    await expect.poll(async () => (await elenco(shell)).find((r) => r.id === rec.id)?.state, { timeout: 20000 }).toBe('completed');
    expect(richieste).toBe(2);
  } finally { await srv.close(); }
});

test('domande sui programmi: nel tasto destro «Scarica» e «Apri comunque» restano spenti finché il pulsante non si arma, poi rispondono', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const EXE = Buffer.from('MZ finto eseguibile di prova\n' + 'z'.repeat(2048));
  const srv = await ascolta((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': EXE.length, 'Content-Disposition': 'attachment; filename="setup.exe"' });
    res.end(EXE);
  });
  try {
    await app.evaluate(({ shell: sh }) => {
      globalThis.__aperti = [];
      sh.openPath = (p) => { globalThis.__aperti.push(p); return Promise.resolve(''); };
    });
    const stato = async () => (await elenco(shell)).find((r) => r.filename === 'setup.exe')?.state ?? null;
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/setup.exe">Scarica</a></body></html>`);
    await page.locator('#l').click();
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'setup.exe' });
    const pulsante = (testo) => riga.locator('.dl-row-btn', { hasText: new RegExp(`^${testo}$`) });

    // Appena comparsa la domanda: nel menu «Scarica» è spento come il pulsante, e la sua cella non risponde.
    await destroColSiSpento(shell, 'setup.exe', 'Scarica');
    const prima = await celle(app, ['Scarica', 'Non scaricare']);
    expect(prima.find((c) => c.nome === 'Scarica').spenta).toBe(true);
    expect(prima.find((c) => c.nome === 'Non scaricare').spenta).toBe(false);
    await nelMenu(app, `document.querySelector('.cella[aria-label="Scarica"]').click()`);
    await shell.waitForTimeout(600);
    expect(await stato()).toBe('pending');
    await chiudiMenu(app);

    // Armato il pulsante, lo è anche la voce: sceglierla fa arrivare il file.
    await expect(pulsante('Scarica')).toBeEnabled({ timeout: 10000 });
    await riga.click({ button: 'right' });
    expect((await celle(app, ['Scarica'])).find((c) => c.nome === 'Scarica').spenta).toBe(false);
    await scegli(app, 'Scarica');
    await expect.poll(stato, { timeout: 20000 }).toBe('completed');

    // La seconda domanda, «aprirlo?», con la stessa pausa su «Apri comunque».
    await pulsante('Apri file').click();
    await destroColSiSpento(shell, 'setup.exe', 'Apri comunque');
    const apri = await celle(app, ['Apri comunque', 'Apri cartella', 'Annulla']);
    expect(apri.map((c) => [c.nome, c.spenta])).toEqual([['Apri comunque', true], ['Apri cartella', false], ['Copia link', false],
      ['Mostra negli Scaricamenti', false], ['Annulla', false]]);
    await nelMenu(app, `document.querySelector('.cella[aria-label="Apri comunque"]').click()`);
    await shell.waitForTimeout(600);
    expect(await app.evaluate(() => globalThis.__aperti.length)).toBe(0);
    await chiudiMenu(app);

    await expect(pulsante('Apri comunque')).toBeEnabled({ timeout: 10000 });
    await riga.click({ button: 'right' });
    expect((await celle(app, ['Apri comunque'])).find((c) => c.nome === 'Apri comunque').spenta).toBe(false);
    await scegli(app, 'Apri comunque');
    await expect.poll(() => app.evaluate(() => globalThis.__aperti.length), { timeout: 10000 }).toBe(1);
    await expect(pulsante('Apri comunque')).toHaveCount(0);
  } finally { await srv.close(); }
});

// A riposo la riga dice la scheda col suo titolo (#3069.2).
test('la riga del nome a riposo nel menu della linguetta dice la scheda, e ci torna lasciando le icone', async ({ app, shell, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Una</title><p>una'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaGriglia(app, ['Chiudi']);
  expect(await rigaDelNome(app)).toEqual({ testo: 'Una', riposo: true });
  await fotoDelMenu(app, join(SHOTS, 'linguetta-menu-riposo.png'));
  expect((await rigaDelNome(app, 'Chiudi')).testo).toMatch(/^Chiudi · la scheda/);
  expect(await rigaDelNome(app, '')).toEqual({ testo: 'Una', riposo: true });
});
