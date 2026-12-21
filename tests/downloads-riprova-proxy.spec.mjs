// #2301.1 — un file scaricato da una scheda aperta da un altro paese si rifà dallo stesso paese: «Riprova» e
// «Ri-scarica» con la scheda aperta, chiusa, e dopo un riavvio di Filo, quando resta solo il paese salvato sulla riga.
// Il proxy è un inoltro HTTP di prova che conta le richieste viste; i file stanno sul loopback, che passa dal proxy.
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { createServer, request as httpRequest } from 'node:http';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDi } from './helpers/menuContestuale.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PDF = Buffer.from('%PDF-1.4\n% fattura di prova\n' + 'f'.repeat(4096));

async function proxyDiProva() {
  const viste = [];
  const server = createServer((req, res) => {
    viste.push(req.url);
    let u;
    try { u = new URL(req.url); } catch (_) { res.writeHead(400); res.end(); return; }
    const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
    req.pipe(fuori);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, viste, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

// La pagina col link e il file, che al primo tentativo risponde «occupato». `aperto()` lo fa scendere.
async function sitoDelFile(nome) {
  const stato = { aperto: false, viste: [] };
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="padding:40px"><a id="l" download href="/${nome}">fattura</a></body></html>`);
      return;
    }
    if (u.pathname !== `/${nome}`) { res.writeHead(404); res.end(); return; }
    stato.viste.push(req.url);
    if (!stato.aperto) { res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(PDF);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { stato, base, file: `${base}/${nome}`, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

const impostaFornitore = (app, porta) => app.evaluate(async (_e, endpoint) => {
  await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: endpoint, bypass: '<-loopback>' } });
}, `http://utente-{country}:segreto@127.0.0.1:${porta}`);

const idScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) { const t = w._filoTabs?.tabs.find((x) => x.url === u); if (t) return t.id; }
  return null;
}, url);
const conLaScheda = (app, id, metodo, ...arg) => app.evaluate(({ BrowserWindow }, [i, m, a]) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs?.tabs.some((t) => t.id === i))._filoTabs[m](i, ...a), [id, metodo, arg]);

// La scheda passata dal proxy ha una vista nuova: la pagina viva è quella col link pronto.
async function paginaViva(app, url) {
  for (let i = 0; i < 150; i++) {
    for (const p of app.windows().filter((w) => !w.isClosed() && w.url() === url).reverse()) {
      try { if (await p.evaluate(() => document.documentElement.dataset.filoReady === '1' && !!document.getElementById('l'))) return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`nessuna scheda viva su ${url}`);
}

const elenco = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

// Apre la pagina da un altro paese e clicca il link: il file cade al primo tentativo, e la riga ricorda il paese.
async function scaricaDallaFrancia(app, shell, apri, sito, nome) {
  const url = `${sito.base}/pagina`;
  await apri(url);
  await expect.poll(() => idScheda(app, url), { timeout: 15000 }).not.toBeNull();
  const tabId = await idScheda(app, url);
  expect(await conLaScheda(app, tabId, 'setTabProxy', 'FR')).toMatchObject({ ok: true, country: 'fr' });
  const page = await paginaViva(app, url);
  await page.locator('#l').click();
  let riga = null;
  await expect.poll(async () => { riga = (await elenco(shell)).find((x) => x.filename === nome); return riga && riga.state; }, { timeout: 30000 }).toBe('interrupted');
  expect(riga.paese).toEqual({ country: 'fr', tier: 'datacenter' });
  return { tabId, riga };
}

test('scheda aperta da un altro paese: «Riprova» e, a scheda chiusa, «Ri-scarica» passano dal suo proxy e il file arriva', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const proxy = await proxyDiProva();
  const sito = await sitoDelFile('fattura-fr.pdf');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, riga } = await scaricaDallaFrancia(app, shell, openTab, sito, 'fattura-fr.pdf');
    expect(proxy.viste).toContain(sito.file);

    sito.stato.aperto = true;
    const prima = proxy.viste.filter((u) => u === sito.file).length;
    expect(await shell.evaluate((id) => window.filoShell.downloads.riprova(id), riga.id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await elenco(shell)).find((x) => x.id === riga.id)?.state, { timeout: 20000 }).toBe('completed');
    expect(proxy.viste.filter((u) => u === sito.file).length).toBe(prima + 1);
    expect(sito.stato.viste.length).toBe(proxy.viste.filter((u) => u === sito.file).length);

    await conLaScheda(app, tabId, 'closeTab');
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'fattura-fr' }) }).first();
    await voce.click({ button: 'right' });
    await menuDi(dl).voce('Ri-scarica').click();
    await expect.poll(async () => (await elenco(shell)).filter((x) => /^fattura-fr/.test(x.filename) && x.state === 'completed').length, { timeout: 20000 }).toBe(2);
    expect(proxy.viste.filter((u) => u === sito.file).length).toBe(prima + 2);
    expect(sito.stato.viste.length).toBe(proxy.viste.filter((u) => u === sito.file).length);
    const copia = (await elenco(shell)).find((x) => x.id !== riga.id && /^fattura-fr/.test(x.filename));
    expect(copia.paese).toEqual({ country: 'fr', tier: 'datacenter' });
  } finally { await sito.close(); await proxy.close(); }
});

// Fuori dalla fixture: Filo si chiude e si riapre sulla stessa cartella dei dati.
function lancia(userData) {
  return electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: {
      ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_TEST_IN_PAUSA_APERTE: '1',
      FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test',
    },
  });
}

test('chiusa e riaperta Filo, «Riprova» di un file partito da un altro paese esce ancora da quel paese: lo dice solo la riga salvata', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-riavvio-paese-');
  const proxy = await proxyDiProva();
  const sito = await sitoDelFile('fattura-riavvio.pdf');
  let app = await lancia(userData);
  try {
    let shell = await primaFinestra(app);
    await impostaFornitore(app, proxy.port);
    const apri = (u) => shell.evaluate((x) => window.filoShell.tabs.open(x), u);
    const { riga } = await scaricaDallaFrancia(app, shell, apri, sito, 'fattura-riavvio.pdf');
    // Il paese è sul disco, non solo in memoria.
    await expect.poll(() => { try { return readFileSync(join(userData, 'storage.json'), 'utf8').includes('"country":"fr"'); } catch (_) { return false; } }, { timeout: 15000 }).toBe(true);
    await chiudiApp(app, { tetto: 15000 });

    app = await lancia(userData);
    shell = await primaFinestra(app);
    let dopo = null;
    await expect.poll(async () => { dopo = (await elenco(shell)).find((x) => x.id === riga.id); return dopo && dopo.state; }, { timeout: 20000 }).toBe('interrupted');
    expect(dopo.paese).toEqual({ country: 'fr', tier: 'datacenter' });
    sito.stato.aperto = true;
    const prima = proxy.viste.filter((u) => u === sito.file).length;
    expect(await shell.evaluate((id) => window.filoShell.downloads.riprova(id), riga.id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await elenco(shell)).find((x) => x.id === riga.id)?.state, { timeout: 20000 }).toBe('completed');
    expect(proxy.viste.filter((u) => u === sito.file).length).toBe(prima + 1);
    expect(sito.stato.viste.length).toBe(proxy.viste.filter((u) => u === sito.file).length);
  } finally {
    await chiudiApp(app);
    await sito.close();
    await proxy.close();
    rmSync(userData, { recursive: true, force: true });
  }
});
