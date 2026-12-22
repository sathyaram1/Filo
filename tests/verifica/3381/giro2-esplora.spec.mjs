import { test, expect } from '../../fixtures/electron.mjs';
import { request as httpRequest } from 'node:http';
import { readFileSync } from 'node:fs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import {
  FRANCIA, ascolta, sitoDelFile, fornitoreConPassword, impostaFornitore, conLaScheda, apriDallaFrancia, elenco, riga, chiedi, scarica, rifai,
} from '../../helpers/fileDaUnPaese.mjs';

// `lentoSuNiente`: quanto ci mette a dire che un indirizzo che non esiste non esiste. `rifiuta`: password sbagliata.
async function fornitore({ lentoSuNiente = 0 } = {}) {
  const stato = { rifiuta: false, viste: [] };
  const srv = await ascolta((req, res) => {
    const m = /^Basic (.+)$/.exec(String(req.headers['proxy-authorization'] || ''));
    const chi = m ? Buffer.from(m[1], 'base64').toString() : '';
    stato.viste.push({ url: req.url, chi, t: Date.now() });
    if (stato.rifiuta || !/^utente-[a-z]{2}:segreto$/.test(chi)) {
      res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="fornitore"' }); res.end(); return;
    }
    const u = new URL(req.url);
    if (u.hostname === 'filo.invalid') { setTimeout(() => { try { res.writeHead(502); res.end(); } catch (_) {} }, lentoSuNiente); return; }
    const headers = { ...req.headers };
    delete headers['proxy-authorization'];
    const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.on('error', () => res.destroy()); r.pipe(res); });
    fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
    res.on('close', () => fuori.destroy());
    req.pipe(fuori);
  });
  return { ...srv, stato };
}

for (const chiusa of [false, true]) {
  test(`A fornitore lento sul nome che non esiste, scheda ${chiusa ? 'chiusa' : 'aperta'}: quanto resta muto il clic`, async ({ app, shell, openTab }) => {
    test.setTimeout(120000);
    const proxy = await fornitore({ lentoSuNiente: 8000 });
    const sito = await sitoDelFile('muto.pdf', 'occupato');
    try {
      await impostaFornitore(app, proxy.port);
      const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
      const { id } = await scarica(shell, page, 'muto.pdf', 'interrupted');
      sito.stato.modo = 'subito';
      if (chiusa) await conLaScheda(app, tabId, 'closeTab');
      const t0 = Date.now();
      const p = chiedi(shell, 'riprova', id);
      let inCorso = 0;
      while (Date.now() - t0 < 12000) {
        const r = await riga(shell, id);
        if (r.state !== 'interrupted') { inCorso = Date.now() - t0; break; }
        await new Promise((r2) => setTimeout(r2, 50));
      }
      await p;
      console.log('RIGA CAMBIA DOPO', chiusa ? 'chiusa' : 'aperta', inCorso);
      expect(inCorso).toBeLessThan(1500);
    } finally { await sito.close(); await proxy.close(); }
  });
}

test('B due file grossi rifatti a scheda chiusa: il secondo non ferma il primo', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitore();
  const sito = await sitoDelFile('grande.pdf', 'lento');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    const { id } = await scarica(shell, page, 'grande.pdf', 'cancelled');
    await conLaScheda(app, tabId, 'closeTab');
    await chiedi(shell, 'riprova', id);
    await chiedi(shell, 'riprova', id);
    await expect.poll(async () => (await riga(shell, id)).receivedBytes, { timeout: 15000 }).toBeGreaterThan(100000);
    const prima = (await riga(shell, id)).receivedBytes;
    await chiedi(shell, 'riscarica', id);
    await expect.poll(async () => (await elenco(shell)).filter((x) => x.state === 'progressing' && x.receivedBytes > 200000).length, { timeout: 20000 }).toBe(2);
    expect((await riga(shell, id)).receivedBytes).toBeGreaterThan(prima);
    expect(sito.stato.viste.length).toBe(3);
  } finally { await sito.close(); await proxy.close(); }
});

test('C file vero che il sito serve come text/html, caduto a metà: «Riprova» lo porta', async ({ shell, openTab }) => {
  test.setTimeout(90000);
  let lento = true;
  const CSV = Buffer.from('a;b;c\n1;2;3\n'.repeat(20000));
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><a id="l" download="movimenti.csv" href="/esporta?f=csv">x</a></body></html>'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': CSV.length });
    if (lento) { res.write(CSV.subarray(0, 100000)); return; }
    res.end(CSV);
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.receivedBytes; }, { timeout: 20000 }).toBeGreaterThan(50000);
    console.log('C', r.filename, r.mime, r.receivedBytes);
    await chiedi(shell, 'cancel', r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state).toBe('cancelled');
    lento = false;
    const f = await rifai(shell, 'riprova', r.id);
    console.log('C esito', f.state, f.filename);
    expect(f.state).toBe('completed');
  } finally { await srv.close(); }
});

test('D fornitore che rifiuta la password: «Riprova» dice non riuscito in fretta', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitore();
  const sito = await sitoDelFile('negato.pdf', 'occupato');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    const { id } = await scarica(shell, page, 'negato.pdf', 'interrupted');
    await conLaScheda(app, tabId, 'closeTab');
    sito.stato.modo = 'subito';
    proxy.stato.rifiuta = true;
    const n = sito.stato.viste.length;
    const t0 = Date.now();
    await chiedi(shell, 'riprova', id);
    await expect.poll(async () => (await riga(shell, id)).state, { timeout: 60000 }).toBe('interrupted');
    console.log('D ms', Date.now() - t0);
    expect(sito.stato.viste.length).toBe(n);
    proxy.stato.rifiuta = false;
    expect((await rifai(shell, 'riprova', id)).state).toBe('completed');
  } finally { await sito.close(); await proxy.close(); }
});

test('E programma protetto dalla pagina: «Riprova» fa una domanda sola, e col sì arriva', async ({ app, shell, openTab }) => {
  test.setTimeout(90000);
  let aperto = false;
  const viste = [];
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/setup.exe">x</a></body></html>'); return; }
    const ref = String(req.headers.referer || '');
    viste.push(ref);
    if (!aperto) { res.writeHead(503); res.end('x'); return; }
    if (!ref) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 5000 }); res.end(Buffer.alloc(5000, 1));
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    const t0 = Date.now();
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
    console.log('PRIMO CLIC RIFIUTATO, ms', Date.now() - t0);
    aperto = true;
    await shell.evaluate(() => { window.__eventi = []; });
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__ask = [];
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w._filoTabs) continue;
        const s = w.webContents.send.bind(w.webContents);
        w.webContents.send = (c, p) => { if (c === 'shell:download') globalThis.__ask.push([p.kind, p.item && p.item.state]); return s(c, p); };
      }
    });
    await chiedi(shell, 'riprova', r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state, { timeout: 20000 }).toBe('pending');
    await new Promise((ok) => setTimeout(ok, 1500));
    console.log('E eventi', JSON.stringify(await app.evaluate(() => globalThis.__ask)), viste);
    expect((await riga(shell, r.id)).state).toBe('pending');
    await shell.evaluate((id) => window.filoShell.downloads.confirm(id, true), r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state, { timeout: 20000 }).toBe('completed');
  } finally { await srv.close(); }
});

test('F «Riprova» di un file grosso, la rete cade a metà: riprende da solo', async ({ shell, openTab }) => {
  test.setTimeout(120000);
  const TUTTO = Buffer.alloc(4 * 1024 * 1024, 9);
  let modo = 'occupato';
  const viste = [];
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><a id="l" download href="/f.zip">x</a></body></html>'); return; }
    viste.push(String(req.headers.range || ''));
    if (modo === 'occupato') { res.writeHead(503); res.end('x'); return; }
    const m = /bytes=(\d+)-/.exec(req.headers.range || '');
    const da = m ? Number(m[1]) : 0;
    const h = { 'Content-Type': 'application/zip', 'Accept-Ranges': 'bytes', ETag: '"abc"', 'Last-Modified': 'Tue, 01 Dec 2026 10:00:00 GMT', 'Content-Length': TUTTO.length - da };
    if (m) h['Content-Range'] = `bytes ${da}-${TUTTO.length - 1}/${TUTTO.length}`;
    res.writeHead(m ? 206 : 200, h);
    if (modo === 'cade') { modo = 'bene'; res.write(TUTTO.subarray(da, da + 1500000)); setTimeout(() => res.destroy(), 1500); return; }
    res.end(TUTTO.subarray(da));
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    const t0 = Date.now();
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
    console.log('PRIMO CLIC RIFIUTATO, ms', Date.now() - t0);
    modo = 'cade';
    const f = await rifai(shell, 'riprova', r.id);
    console.log('F', f.state, viste);
    expect(f.state).toBe('completed');
    expect(readFileSync(f.savePath).length).toBe(TUTTO.length);
  } finally { await srv.close(); }
});

test('G la frase del rifiuto, chiaro e scuro', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitoreConPassword();
  const sito = await sitoDelFile('frase.pdf', 'subito');
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    await scarica(shell, page, 'frase.pdf');
    await conLaScheda(app, tabId, 'closeTab');
    const dl = await openTab('filo://downloads/downloads.html');
    for (const tema of ['light', 'dark']) {
      await impostaFornitore(app, proxy.port);
      await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
      await dl.reload();
      await dl.locator('.dl-item').first().click({ button: 'right' });
      await dl.waitForTimeout(400);
      await dl.screenshot({ path: `tests/.shots/3381-menu-${tema}.png` });
      await impostaFornitore(app, 0);
      await menuDi(dl).voce('Ri-scarica').click();
      await expect(dl.getByText('Questo file arrivava da un altro paese')).toBeVisible();
      await dl.waitForTimeout(400);
      await dl.screenshot({ path: `tests/.shots/3381-rifiuto-${tema}.png` });
    }
  } finally { await sito.close(); await proxy.close(); }
});

test('H tolta dall’elenco mentre si sceglie da dove uscire (immagine salvata): non torna', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitore({ lentoSuNiente: 3000 });
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  let cade = true;
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><img id="pic" src="/i.png" width="80" height="80"></body></html>'); return; }
    if (req.url !== '/i.png') { res.writeHead(404); res.end(); return; }
    const mostra = req.headers['sec-fetch-dest'] === 'image';
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': !mostra && cade ? PNG.length * 10 : PNG.length });
    if (!mostra && cade) { res.write(PNG); setTimeout(() => res.destroy(), 100); return; }
    res.end(PNG);
  });
  try {
    await impostaFornitore(app, proxy.port);
    const { page } = await apriDallaFrancia(app, openTab, `${srv.base}/pagina`, '#pic');
    await page.locator('#pic').click({ button: 'right' });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.url.endsWith('/i.png')); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    expect(r.paese).toEqual(FRANCIA);
    cade = false;
    const p = chiedi(shell, 'riprova', r.id);
    await new Promise((ok) => setTimeout(ok, 500));
    await chiedi(shell, 'remove', r.id);
    await p;
    await new Promise((ok) => setTimeout(ok, 2000));
    const dopo = await elenco(shell);
    console.log('H', JSON.stringify(dopo.map((x) => [x.filename, x.state])));
    expect(dopo).toEqual([]);
  } finally { await srv.close(); await proxy.close(); }
});
