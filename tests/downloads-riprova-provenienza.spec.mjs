// #1684.1 — «Riprova» ripresenta la pagina di provenienza del primo tentativo: un sito che dà il file solo a chi arriva
// dalla sua pagina non lo rifiuta, né per un link né per «Salva immagine come…».
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from './helpers/menuContestuale.mjs';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

test.beforeEach(({ app }) => ripresaSpenta(app));

const PDF = Buffer.from('%PDF-1.4\n% finto pdf di prova\n' + 'x'.repeat(4096));
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function ascolta(fn) {
  const srv = createServer(fn);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const voce = async (shell, prova) => (await elenco(shell)).find(prova) || null;

async function riprovaDallaPagina(openTab, nome) {
  const dl = await openTab('filo://downloads/downloads.html');
  const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: nome }) });
  await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
  return { dl, riga };
}

test('«Riprova» su un link protetto presenta la pagina da cui partiva il clic, e il file arriva', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const visti = [];
  let pagina = '';
  let buoni = 0;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/protetto/bolletta.pdf">bolletta</a></body></html>');
      return;
    }
    if (!u.pathname.startsWith('/protetto/')) { res.writeHead(404); res.end(); return; }
    const ref = String(req.headers.referer || '');
    visti.push(ref);
    if (ref !== pagina) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('solo dalla pagina'); return; }
    if (++buoni === 1) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="bolletta.pdf"' });
    res.end(PDF);
  });
  try {
    pagina = `${srv.base}/pagina`;
    const page = await openTab(pagina);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let primo = null;
    await expect.poll(async () => {
      primo = await voce(shell, (x) => x.url.endsWith('/protetto/bolletta.pdf'));
      return primo && primo.state;
    }, { timeout: 30000 }).toBe('interrupted');
    const { riga } = await riprovaDallaPagina(openTab, 'bolletta.pdf');
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible({ timeout: 20000 });
    expect((await voce(shell, (x) => x.id === primo.id))?.state).toBe('completed');
    expect(visti.length).toBeGreaterThanOrEqual(2);
    expect(visti[visti.length - 1]).toBe(pagina);
  } finally { await srv.close(); }
});

// #2294.1 — una pagina che chiede di tacere da dove si arriva; il file rifiutato lo si sa subito, e tiene il suo nome.
test('un link rifiutato lo dice subito e col motivo; «Riprova» non rivela la pagina che chiede di tacerla e il file tiene il nome dato dalla pagina', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const visti = [];
  let occupato = true;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/privata') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download="fattura marzo.pdf" href="/get?id=5">fattura</a></body></html>');
      return;
    }
    if (u.pathname !== '/get') { res.writeHead(404); res.end(); return; }
    visti.push(String(req.headers.referer || ''));
    if (occupato) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length });
    res.end(PDF);
  });
  try {
    const page = await openTab(`${srv.base}/privata`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    const diQui = (x) => String(x.url).includes('/get?id=5');
    await expect.poll(async () => (await voce(shell, diQui))?.state, { timeout: 6000 }).toBe('interrupted');
    const primo = await voce(shell, diQui);
    expect(primo.nota).toContain('occupato');
    const { dl, riga } = await riprovaDallaPagina(openTab, 'fattura marzo');
    await expect.poll(() => visti.length, { timeout: 10000 }).toBeGreaterThanOrEqual(2);
    await expect.poll(async () => (await voce(shell, diQui))?.state, { timeout: 10000 }).toBe('interrupted');
    occupato = false;
    await riga.locator('.dl-btn', { hasText: 'Riprova' }).click();
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible({ timeout: 20000 });
    expect((await voce(shell, (x) => x.id === primo.id)).filename).toBe('fattura marzo.pdf');
    await riga.click({ button: 'right' });
    await menuDi(dl).voce('Ri-scarica').click();
    const nomi = async () => (await elenco(shell)).filter((x) => diQui(x) && x.state === 'completed').map((x) => x.filename).sort();
    await expect.poll(nomi, { timeout: 20000 }).toEqual(['fattura marzo (2).pdf', 'fattura marzo.pdf']);
    expect(visti.every((r) => r === '')).toBe(true);
  } finally { await srv.close(); }
});

// #2817.3 — «Ri-scarica» rifà il file come «Riprova»: dall'indirizzo cliccato, prima del rimando a quello firmato che
// vale una volta sola, e con la pagina da cui partiva il clic.
test('«Ri-scarica» su un link protetto che rimanda a un indirizzo firmato riparte dal clic, con la sua pagina, e il file arriva', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const visti = [];
  const usati = new Set();
  let firme = 0;
  let pagina = '';
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/clic/bolletta.pdf">bolletta</a></body></html>');
      return;
    }
    if (u.pathname === '/clic/bolletta.pdf') {
      const ref = String(req.headers.referer || '');
      visti.push(ref);
      if (ref !== pagina) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('solo dalla pagina'); return; }
      res.writeHead(302, { Location: `/firmato/${++firme}/bolletta.pdf` });
      res.end();
      return;
    }
    const firma = /^\/firmato\/(\d+)\//.exec(u.pathname);
    if (!firma || usati.has(firma[1])) { res.writeHead(410, { 'Content-Type': 'text/plain' }); res.end('scaduto'); return; }
    usati.add(firma[1]);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': 'attachment; filename="bolletta.pdf"' });
    res.end(PDF);
  });
  try {
    pagina = `${srv.base}/pagina`;
    const page = await openTab(pagina);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    await page.locator('#l').click();
    let primo = null;
    await expect.poll(async () => {
      primo = await voce(shell, (x) => /^bolletta/.test(x.filename));
      return primo && primo.state;
    }, { timeout: 30000 }).toBe('completed');
    expect(primo.url).toContain('/firmato/1/');

    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'bolletta' }) }).first();
    await expect(riga).toBeVisible({ timeout: 10000 });
    await riga.click({ button: 'right' });
    await menuDi(dl).voce('Ri-scarica').click();

    const copie = async () => (await elenco(shell)).filter((x) => x.id !== primo.id && /^bolletta/.test(x.filename));
    await expect.poll(async () => (await copie()).map((x) => x.state), { timeout: 20000 }).toEqual(['completed']);
    expect((await voce(shell, (x) => x.id === primo.id))?.state).toBe('completed');
    // Il nuovo tentativo è prima quello normale, senza provenienza (#1886.1): il sito lo rifiuta e si rifà con la pagina.
    expect(visti[0]).toBe(pagina);
    expect(visti[visti.length - 1]).toBe(pagina);
    expect(firme).toBe(2);
  } finally { await srv.close(); }
});

test('«Riprova» su un «Salva immagine come…» caduto a metà rifà la stessa richiesta del primo tentativo, una sola, e l’immagine arriva', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  // Le provenienze di chi prende i byte senza mostrarli: prima il menu che si apre e, per ultimo, il salvataggio.
  const prima = [];
  const dopo = [];
  let riprovando = false;
  const srv = await ascolta((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/articolo') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body style="padding:40px"><img id="pic" src="/foto-protetta.png" width="64" height="64"></body></html>');
      return;
    }
    if (u.pathname !== '/foto-protetta.png') { res.writeHead(404); res.end(); return; }
    const ref = String(req.headers.referer || '');
    const perMostrarla =req.headers['sec-fetch-dest'] === 'image';
    if (!perMostrarla) (riprovando ? dopo : prima).push(ref);
    if (!ref.startsWith(srv.base)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('hotlink'); return; }
    // Il primo salvataggio cade a metà, dopo le intestazioni: la riga nasce e resta «non riuscita».
    if (!riprovando && !perMostrarla) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length * 10 });
      res.write(PNG);
      setTimeout(() => res.destroy(), 100);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length, 'Cache-Control': 'no-store' });
    res.end(PNG);
  });
  try {
    const page = await openTab(`${srv.base}/articolo?codice=segreto`);
    await page.waitForFunction(() => { const i = document.getElementById('pic'); return document.documentElement.dataset.filoReady === '1' && i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    await page.locator('#pic').click({ button: 'right' });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    let primo = null;
    await expect.poll(async () => {
      primo = await voce(shell, (x) => x.url.endsWith('/foto-protetta.png'));
      return primo && primo.state;
    }, { timeout: 30000 }).toBe('interrupted');
    riprovando = true;
    const { riga } = await riprovaDallaPagina(openTab, 'foto-protetta.png');
    await expect(riga.locator('.dl-btn', { hasText: 'Apri file' })).toBeVisible({ timeout: 20000 });
    expect((await voce(shell, (x) => x.id === primo.id))?.state).toBe('completed');
    // Solo il sito, mai l'indirizzo intero della pagina col suo codice.
    expect(prima.at(-1)).toBe(`${srv.base}/`);
    expect(dopo).toEqual([`${srv.base}/`]);
  } finally { await srv.close(); }
});
