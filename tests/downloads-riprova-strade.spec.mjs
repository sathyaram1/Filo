// #1886.1 — «Riprova» rifà il file con lo scaricamento normale, che si mette in pausa e riprende da solo; presenta la
// pagina da cui partiva il clic solo se il sito rifiuta il nuovo tentativo, e se rifiuta anche quello la riga lo dice
// e ripropone «Riprova». Un «Salva immagine come…» si rifà con le regole del primo tentativo.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from './helpers/menuContestuale.mjs';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

test.beforeEach(({ app }) => ripresaSpenta(app));

const SHOTS = join(process.cwd(), 'tests', '.shots');
const PEZZO = Buffer.alloc(64 * 1024, 7);
const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function ascolta(fn) {
  const srv = createServer(fn);
  const aperte = new Set();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    aperte,
    async close() {
      for (const t of aperte) clearInterval(t);
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const voce = async (shell, prova) => (await elenco(shell)).find(prova) || null;
const pagina = (href) => `<!doctype html><html><body style="padding:40px"><a id="l" download href="${href}">scarica</a></body></html>`;

async function clicCaduto(shell, openTab, base, nome) {
  const page = await openTab(`${base}/pagina`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await page.locator('#l').click();
  await expect.poll(async () => (await voce(shell, (x) => x.url.endsWith(`/${nome}`)))?.state, { timeout: 30000 }).toBe('interrupted');
}

test('«Riprova» di un file grosso partito da una pagina: mentre scende la riga ha «Pausa», e la pausa lo ferma davvero', async ({ shell, openTab }) => {
  test.setTimeout(90_000);
  let colpi = 0;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('/archivio.zip')); return; }
    if (u.pathname !== '/archivio.zip') { res.writeHead(404); res.end(); return; }
    if (++colpi === 1) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': PEZZO.length * 800, 'Content-Disposition': 'attachment; filename="archivio.zip"' });
    const t = setInterval(() => { if (!res.destroyed) res.write(PEZZO); }, 250);
    srv.aperte.add(t);
    res.on('close', () => { clearInterval(t); srv.aperte.delete(t); });
  });
  try {
    await clicCaduto(shell, openTab, srv.base, 'archivio.zip');
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'archivio.zip' }) });
    await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
    await expect.poll(async () => (await voce(shell, (x) => x.url.endsWith('/archivio.zip')))?.receivedBytes || 0, { timeout: 20000 }).toBeGreaterThan(0);
    await expect(riga.locator('.dl-btn', { hasText: 'Pausa' })).toBeVisible({ timeout: 10000 });
    await riga.screenshot({ path: join(SHOTS, 'download-1886-riprova-pausa.png') });
    await riga.locator('.dl-btn', { hasText: 'Pausa' }).click();
    await expect.poll(async () => (await voce(shell, (x) => x.url.endsWith('/archivio.zip')))?.state, { timeout: 10000 }).toBe('paused');
    expect(colpi).toBe(2);
  } finally { await srv.close(); }
});

// Un sito può rifiutare senza un errore: a chi non arriva dalla sua pagina risponde con una pagina, o ci rimanda.
test('un sito che al nuovo tentativo risponde con una pagina: «Riprova» e «Ri-scarica» portano il file, o dicono non riuscito', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  let modo = '';
  let lento = true;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    const html = (testo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(testo); };
    if (u.pathname === '/pagina') { html(pagina('/protetto/manuale.pdf')); return; }
    if (modo === 'scaduto') { html('<html><body>Entra di nuovo</body></html>'); return; }
    if (!String(req.headers.referer || '').startsWith(srv.base)) {
      if (modo === 'rimando') { res.writeHead(302, { Location: '/pagina' }); res.end(); } else html('<html><body>Scarica dalla nostra pagina</body></html>');
      return;
    }
    const corpo = { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="manuale.pdf"' };
    if (lento) { res.writeHead(200, { ...corpo, 'Content-Length': PEZZO.length * 800 }); res.write(PEZZO); return; }
    res.writeHead(200, { ...corpo, 'Content-Length': PDF.length });
    res.end(PDF);
  });
  const inizio = (r) => readFileSync(r.savePath).subarray(0, 5).toString();
  const finita = async (prova) => {
    let r = null;
    await expect.poll(async () => { r = await voce(shell, prova); return !!r && (r.state === 'completed' || r.state === 'interrupted'); }, { timeout: 30000 }).toBe(true);
    return r;
  };
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let primo = null;
    await expect.poll(async () => { primo = await voce(shell, (x) => /manuale/.test(x.filename)); return primo?.state; }, { timeout: 20000 }).toBe('progressing');
    await shell.evaluate((id) => window.filoShell.downloads.cancel(id), primo.id);
    lento = false;

    for (const come of ['pagina', 'rimando']) {
      modo = come;
      await expect.poll(async () => (await voce(shell, (x) => x.id === primo.id)).state).not.toBe('progressing');
      const gia = (await elenco(shell)).map((x) => x.id);
      const azione = come === 'pagina' ? 'riprova' : 'riscarica';
      expect(await shell.evaluate(([a, id]) => window.filoShell.downloads[a](id), [azione, primo.id])).toMatchObject({ ok: true });
      const r = await finita((x) => (azione === 'riprova' ? x.id === primo.id : !gia.includes(x.id)));
      expect(r.state, come).toBe('completed');
      expect(r.filename).toMatch(/^manuale.*\.pdf$/);
      expect(inizio(r)).toBe('%PDF-');
    }

    // Una pagina anche a chi arriva dalla sua: non è il file, e non si salva al suo posto.
    modo = 'scaduto';
    const gia = (await elenco(shell)).map((x) => x.id);
    await shell.evaluate((id) => window.filoShell.downloads.riscarica(id), primo.id);
    const r = await finita((x) => !gia.includes(x.id));
    expect(r.state).toBe('interrupted');
    expect(r.filename).toMatch(/^manuale.*\.pdf$/);
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    expect(readdirSync(dir).filter((f) => !/^manuale( \(\d+\))?\.pdf$/.test(f))).toEqual([]);
    expect(readdirSync(dir)).toHaveLength(2);
  } finally { await srv.close(); }
});

test('«Riprova» verso un sito spento dice subito non riuscito, senza tenere la riga in corso', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('/spento.zip')); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': PEZZO.length * 800, 'Content-Disposition': 'attachment; filename="spento.zip"' });
    res.write(PEZZO);
  });
  let chiuso = false;
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = await voce(shell, (x) => x.filename === 'spento.zip'); return r?.state; }, { timeout: 20000 }).toBe('progressing');
    await shell.evaluate((id) => window.filoShell.downloads.cancel(id), r.id);
    await srv.close();
    chiuso = true;
    for (const azione of ['riprova', 'riscarica']) {
      const gia = (await elenco(shell)).map((x) => x.id);
      const t0 = Date.now();
      expect(await shell.evaluate(([a, id]) => window.filoShell.downloads[a](id), [azione, r.id])).toMatchObject({ ok: true });
      await expect.poll(async () => (await voce(shell, (x) => (azione === 'riprova' ? x.id === r.id : !gia.includes(x.id))))?.state, { timeout: 30000, intervals: [100] }).toBe('interrupted');
      expect(Date.now() - t0, azione).toBeLessThan(5000);
    }
  } finally { if (!chiuso) await srv.close(); }
});

test('«Riprova» che il sito rifiuta anche presentando la pagina: la riga dice non riuscito e ripropone «Riprova», che poi riesce', async ({ shell, openTab, avvisi }) => {
  test.setTimeout(90_000);
  let paginaUrl = '';
  let aperto = false;
  const visti = [];
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('/protetto/bolletta.pdf')); return; }
    const ref = String(req.headers.referer || '');
    visti.push(ref);
    // Senza la pagina: rifiutato (il nuovo tentativo di Chromium). Con la pagina: occupato finché non si apre.
    if (ref !== paginaUrl) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('solo dalla pagina'); return; }
    if (!aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="bolletta.pdf"' });
    res.end(PDF);
  });
  try {
    paginaUrl = `${srv.base}/pagina`;
    await clicCaduto(shell, openTab, srv.base, 'bolletta.pdf');
    const primo = await voce(shell, (x) => x.url.endsWith('/bolletta.pdf'));
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'bolletta.pdf' }) });
    const quanti = visti.length;
    await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
    // Due richieste: quella di Chromium, rifiutata, e quella con la pagina, che trova il sito ancora occupato.
    await expect.poll(() => visti.slice(quanti), { timeout: 20000 }).toEqual(['', paginaUrl]);
    await expect.poll(async () => (await voce(shell, (x) => x.id === primo.id))?.state, { timeout: 20000 }).toBe('interrupted');
    await expect(riga.locator('.dl-btn', { hasText: 'Riprova' })).toBeVisible({ timeout: 10000 });
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif', { hasText: 'Scaricamento non riuscito: bolletta.pdf' }).last().locator('.shell-notif-action', { hasText: 'Riprova' }))
      .toBeVisible({ timeout: 10000 });
    expect((await elenco(shell)).filter((x) => /bolletta/.test(x.filename))).toHaveLength(1);

    aperto = true;
    await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible({ timeout: 20000 });
    expect((await voce(shell, (x) => x.id === primo.id))?.state).toBe('completed');
  } finally { await srv.close(); }
});

test('«Riprova» di un «Salva immagine come…» su una pagina che chiede di non dire da dove arrivi: il sito non lo sa nemmeno al nuovo tentativo', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const visti = [];
  let riprovando = false;
  const img = await ascolta((req, res) => {
    if (req.headers['sec-fetch-dest'] === 'image') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length, 'Cache-Control': 'no-store' });
      res.end(PNG);
      return;
    }
    visti.push({ riprovando, ref: String(req.headers.referer || '') });
    if (!riprovando) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length * 10 });
      res.write(PNG);
      setTimeout(() => res.destroy(), 100);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length });
    res.end(PNG);
  });
  const sito = await ascolta((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' });
    res.end(`<!doctype html><html><head><meta name="referrer" content="no-referrer"></head><body style="padding:40px">
      <img id="pic" src="${img.base}/foto-riservata.png" width="64" height="64"></body></html>`);
  });
  try {
    const page = await openTab(`${sito.base}/articolo?id=7`);
    await page.waitForFunction(() => { const i = document.getElementById('pic'); return document.documentElement.dataset.filoReady === '1' && i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    await page.locator('#pic').click({ button: 'right' });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    let primo = null;
    await expect.poll(async () => { primo = await voce(shell, (x) => x.url.endsWith('/foto-riservata.png')); return primo && primo.state; }, { timeout: 30000 }).toBe('interrupted');
    riprovando = true;
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'foto-riservata.png' }) });
    await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible({ timeout: 20000 });
    expect((await voce(shell, (x) => x.id === primo.id))?.state).toBe('completed');
    expect(visti.filter((v) => v.riprovando).length).toBeGreaterThanOrEqual(1);
    expect(visti.map((v) => v.ref)).toEqual(visti.map(() => ''));
  } finally { await img.close(); await sito.close(); }
});
