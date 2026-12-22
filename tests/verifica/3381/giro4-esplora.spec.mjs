import { test, expect } from '../../fixtures/electron.mjs';
import { createServer, connect } from 'node:net';
import { readFileSync } from 'node:fs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import {
  FRANCIA, PDF, ascolta, sitoDelFile, fornitoreConPassword, impostaFornitore, conLaScheda, apriDallaFrancia, elenco, riga, chiedi, scarica, rifai,
} from '../../helpers/fileDaUnPaese.mjs';

const imposta = (app, endpoint) => app.evaluate(async (_e, ep) => {
  await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: ep, bypass: '<-loopback>' } });
}, endpoint);

async function socks5() {
  const viste = [];
  const srv = createServer((s) => {
    s.on('error', () => {});
    s.once('data', (d) => {
      if (d[0] !== 5) { s.destroy(); return; }
      s.write(Buffer.from([5, 0]));
      s.once('data', (r) => {
        let host; let off;
        if (r[3] === 1) { host = [...r.subarray(4, 8)].join('.'); off = 8; } else if (r[3] === 3) { host = r.subarray(5, 5 + r[4]).toString(); off = 5 + r[4]; } else { s.destroy(); return; }
        const port = r.readUInt16BE(off);
        viste.push(`${host}:${port}`);
        const f = connect({ host, port }, () => { s.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); s.pipe(f); f.pipe(s); });
        f.on('error', () => s.destroy());
      });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, viste, close: () => new Promise((r) => { srv.close(r); }) };
}

test('A fornitore socks5, con e senza schema scritto: a scheda chiusa «Riprova» e «Ri-scarica» escono da lì', async ({ app, shell, openTab }) => {
  test.setTimeout(150000);
  const p = await socks5();
  const sito = await sitoDelFile('calzino.pdf', 'occupato');
  try {
    for (const ep of [`socks5://127.0.0.1:${p.port}`, `127.0.0.1:${p.port}`]) {
      await imposta(app, ep);
      sito.stato.modo = 'occupato';
      const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
      await page.locator('#l').click();
      let r = null;
      await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
      await conLaScheda(app, tabId, 'closeTab');
      sito.stato.modo = 'subito';
      const f = await rifai(shell, 'riprova', r.id);
      const c = await rifai(shell, 'riscarica', r.id);
      console.log('A', ep.slice(0, 7), f.state, f.paese, c.state, c.paese, p.viste.length, sito.stato.viste.length);
      expect([f.state, c.state]).toEqual(['completed', 'completed']);
      await shell.evaluate(() => window.filoShell.downloads.clearCompleted?.());
    }
  } finally { await sito.close(); await p.close(); }
});

test('B stesse intestazioni al sito fra il primo clic e il file rifatto (UA, lingua, GPC)', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitoreConPassword();
  const viste = [];
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="padding:40px"><a id="l" download href="/x.pdf">x</a>'); return; }
    if (req.url !== '/x.pdf') { res.writeHead(404); res.end(); return; }
    viste.push(req.headers);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length }); res.end(PDF);
  });
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, `${srv.base}/pagina`);
    const { id } = await scarica(shell, page, 'x.pdf');
    await conLaScheda(app, tabId, 'setTabProxy', 'DE');
    await rifai(shell, 'riscarica', id);
    await conLaScheda(app, tabId, 'closeTab');
    await rifai(shell, 'riscarica', id);
    for (const h of viste) console.log('B', JSON.stringify(h));
    expect(new Set(viste.map((h) => h['user-agent'])).size).toBe(1);
    expect(new Set(viste.map((h) => h['sec-gpc'])).size).toBe(1);
  } finally { await srv.close(); await proxy.close(); }
});

test('C clic in fretta su «Riprova», annulla e riprova ancora', async ({ shell, openTab }) => {
  test.setTimeout(120000);
  const sito = await sitoDelFile('fretta.pdf', 'occupato');
  try {
    const page = await openTab(sito.pagina);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
    sito.stato.modo = 'lento';
    const n = sito.stato.viste.length;
    await shell.evaluate((id) => Promise.all([1, 2, 3, 4, 5].map(() => window.filoShell.downloads.riprova(id))), r.id);
    await expect.poll(async () => (await riga(shell, r.id)).receivedBytes, { timeout: 15000 }).toBeGreaterThan(100000);
    expect(sito.stato.viste.length).toBe(n + 1);
    expect((await elenco(shell)).length).toBe(1);
    await chiedi(shell, 'cancel', r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state).toBe('cancelled');
    // riprova e annulla subito, poi di nuovo
    await shell.evaluate(async (id) => { const p = window.filoShell.downloads.riprova(id); window.filoShell.downloads.cancel(id); await p; }, r.id);
    await new Promise((ok) => setTimeout(ok, 1500));
    console.log('C dopo annulla immediato', JSON.stringify(await riga(shell, r.id)));
    await chiedi(shell, 'cancel', r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state).toBe('cancelled');
    sito.stato.modo = 'subito';
    expect((await rifai(shell, 'riprova', r.id)).state).toBe('completed');
  } finally { await sito.close(); }
});

test('D una pagina vera scaricata col link: «Riprova» e «Ri-scarica» la riportano', async ({ shell, openTab }) => {
  test.setTimeout(120000);
  let modo = 'occupato';
  const viste = [];
  const HTML = '<!doctype html><title>guida</title><p>' + 'guida '.repeat(500);
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="padding:40px"><a id="l" download href="/guida.html">x</a><br><a id="m" download="relazione" href="/rel">y</a>'); return; }
    if (!/^\/(guida|rel)/.test(req.url)) { res.writeHead(404); res.end(); return; }
    viste.push([req.url, req.headers.referer || '']);
    if (modo === 'occupato') { res.writeHead(503, { 'Content-Type': 'text/html' }); res.end('occupato'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(HTML) }); res.end(HTML);
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    for (const sel of ['#l', '#m']) {
      modo = 'occupato';
      await page.locator(sel).click();
      let r = null;
      await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('interrupted');
      modo = 'bene';
      const f = await rifai(shell, 'riprova', r.id);
      const c = await rifai(shell, 'riscarica', r.id);
      console.log('D', sel, r.filename, f.state, f.filename, c.state, c.filename, JSON.stringify(viste));
      expect([f.state, c.state]).toEqual(['completed', 'completed']);
      expect(readFileSync(f.savePath, 'utf8')).toBe(HTML);
      await new Promise((ok) => setTimeout(ok, 1100));
    }
  } finally { await srv.close(); }
});

test('E immagine salvata col clic destro dalla Francia, scheda chiusa, «Riprova»: esce da lì con la password', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  const proxy = await fornitoreConPassword();
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  let cade = true;
  const viste = [];
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'entrato=si; Path=/' }); res.end('<!doctype html><body style="padding:40px"><img id="pic" src="/i.png" width="80" height="80">'); return; }
    if (req.url !== '/i.png') { res.writeHead(404); res.end(); return; }
    const mostra = req.headers['sec-fetch-dest'] === 'image';
    if (!mostra) viste.push([req.headers.referer || '', req.headers.cookie || '', req.headers['user-agent']]);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': !mostra && cade ? PNG.length * 10 : PNG.length });
    if (!mostra && cade) { res.write(PNG); setTimeout(() => res.destroy(), 100); return; }
    res.end(PNG);
  });
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, `${srv.base}/pagina`, '#pic');
    await page.locator('#pic').click({ button: 'right' });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.url.endsWith('/i.png')); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    expect(r.paese).toEqual(FRANCIA);
    cade = false;
    await conLaScheda(app, tabId, 'closeTab');
    const f = await rifai(shell, 'riprova', r.id);
    console.log('E', f.state, JSON.stringify(viste), proxy.dalPaese('i.png'));
    expect(f.state).toBe('completed');
    expect(viste[1]).toEqual(viste[0]);
    expect((await rifai(shell, 'riscarica', r.id)).state).toBe('completed');
    expect(viste[2]).toEqual(viste[0]);
  } finally { await srv.close(); await proxy.close(); }
});

test('F file con nome che il sito cambia e con caratteri strani, «Ri-scarica» in fretta tre volte: tre copie distinte', async ({ shell, openTab }) => {
  test.setTimeout(120000);
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="padding:40px"><a id="l" download href="/x?id=%F0%9F%98%80&b=<b>">x</a>'); return; }
    if (!req.url.startsWith('/x')) { res.writeHead(404); res.end(); return; }
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': PDF.length, 'Content-Disposition': "attachment; filename*=UTF-8''%F0%9F%98%80%20%3Cimg%20onerror%3Dx%3E.pdf" }); res.end(PDF); }, 700);
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return r && r.state; }, { timeout: 40000 }).toBe('completed');
    await shell.evaluate((id) => Promise.all([1, 2, 3].map(() => window.filoShell.downloads.riscarica(id))), r.id);
    await expect.poll(async () => (await elenco(shell)).filter((x) => x.state === 'completed').length, { timeout: 20000 }).toBe(4);
    const e = await elenco(shell);
    console.log('F', JSON.stringify(e.map((x) => x.filename)));
    expect(new Set(e.map((x) => x.savePath)).size).toBe(4);
    const dl = await openTab('filo://downloads/downloads.html');
    await dl.waitForTimeout(800);
    await dl.screenshot({ path: 'tests/.shots/3381-g4-elenco.png' });
  } finally { await srv.close(); }
});
