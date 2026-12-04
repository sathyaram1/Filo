// Verifica #1809, giro 2: gli stessi casi sul ramo e su main (spec-su-main), per dire di chi è il comportamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const BIN = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);
const PULSANTE = 'style="display:inline-block;padding:24px;font-size:20px"';
const MODULO = (azione) => `<title>Accedi</title><form id="f" action="${azione}" method="post">`
  + '<input name="utente" value="io"><input type="password" name="pw" value="segreta"><button id="entra">Entra</button></form>';

async function servi(app, pagine, { eta = {} } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, bin }) => {
    globalThis.__viste = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      globalThis.__viste.push(req.method + ' ' + req.url);
      const p = pg[u.hostname + u.pathname];
      if (typeof p === 'string') return new Response(p, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (p && typeof p === 'object') return new Response(p.stato === 302 ? null : (p.corpo ?? ''), { status: p.stato || 200, headers: { 'content-type': p.tipo || 'text/html; charset=utf-8', ...(p.headers || {}) } });
      if (/\.exe$/i.test(u.pathname)) {
        const nome = decodeURIComponent(u.pathname.split('/').pop());
        return new Response(bin, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${nome}"` } });
      }
      if (nostri.has(u.hostname)) return new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, ct: null, sandbox: null,
      rdap: async (reg) => (reg in eta ? eta[reg] : null),
      llm: async () => ({ suspicious: false, reason: null }),
    });
  }, { pg: pagine, eta, bin: BIN });
}

const avvisiAperti = (app) => app.evaluate(({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    const m = t.sbAvviso && t.sbAvviso.message;
    if (m) out.push({ url: t.sbAvviso.url, level: t.sbAvviso.level, title: m.title });
  }
  return out;
});
const titoloScheda = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    if (qui === h) return t.sbAvviso?.message?.title || '';
  }
  return '';
}, host);
const scaricamenti = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .map((x) => `${x.filename}:${x.state}`);
async function vistaAvviso(app, ms = 8000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avviso-sito.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la vista dell\'avviso non è nata');
}
const fermo = (ms) => new Promise((r) => setTimeout(r, ms));

test('X1 fuori incognito: Continua su Dati in chiaro, poi la pagina fa partire da sola un programma (sospetto): resta muto', async ({ app, openTab }) => {
  await servi(app, { 'banca-fidata.it/a': MODULO('http://banca-fidata.it/entra')
    + '<script>setTimeout(() => { location.href = "/aggiorna.exe"; }, 9000);</script>' }, { eta: { 'banca-fidata.it': 4000 } });
  await openTab('https://banca-fidata.it/a');
  await expect.poll(() => titoloScheda(app, 'banca-fidata.it'), { timeout: 12000 }).toBe('Dati in chiaro');
  const v = await vistaAvviso(app);
  await expect(v.locator('#avanti')).toBeEnabled({ timeout: 5000 });
  await v.locator('#avanti').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 5000 }).toBe(0);
  const fidato = await app.evaluate(() => globalThis.SN_SAFEBROWSE.fidato('banca-fidata.it'));
  await fermo(13000);
  const dopo = await avvisiAperti(app);
  console.log('ESITO X1', JSON.stringify({ fidato, dopo }));
  expect(dopo.map((a) => `${a.level}: ${a.title}`)).toEqual([]);
});

test('X2 link a un rimando che porta a fattura.pdf.exe di un dominio giovane: un avviso, o almeno il file', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-cinque.it/': `<a id="l" href="/vai" ${PULSANTE}>Fattura</a>`,
    'notizie-cinque.it/vai': { stato: 302, headers: { location: 'https://giovane-cinque.it/fattura.pdf.exe' } },
  }, { eta: { 'notizie-cinque.it': 4000, 'giovane-cinque.it': 2 } });
  const p = await openTab('https://notizie-cinque.it/');
  await p.click('#l', { noWaitAfter: true });
  await fermo(7000);
  const a = await avvisiAperti(app);
  const scar = await scaricamenti(shell);
  console.log('ESITO X2', JSON.stringify({ a, scar }));
  expect(a.length + scar.length).toBeGreaterThan(0);
});

test('X3 link a un rimando che porta a fattura.pdf.exe di un dominio vecchio: un avviso, o almeno il file', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-sei.it/': `<a id="l" href="/vai" ${PULSANTE}>Fattura</a>`,
    'notizie-sei.it/vai': { stato: 302, headers: { location: 'https://vecchio-sei.it/fattura.pdf.exe' } },
  }, { eta: { 'notizie-sei.it': 4000, 'vecchio-sei.it': 4000 } });
  const p = await openTab('https://notizie-sei.it/');
  await p.click('#l', { noWaitAfter: true });
  await fermo(7000);
  const a = await avvisiAperti(app);
  const scar = await scaricamenti(shell);
  console.log('ESITO X3', JSON.stringify({ a, scar }));
  expect(a.length + scar.length).toBeGreaterThan(0);
});

test('X5 controllo: link a un rimando che porta a un programma normale setup.exe: il file scende', async ({ app, shell, openTab }) => {
  await servi(app, {
    'notizie-sette.it/': `<a id="l" href="/vai" ${PULSANTE}>Programma</a>`,
    'notizie-sette.it/vai': { stato: 302, headers: { location: 'https://vecchio-sette.it/setup.exe' } },
  }, { eta: { 'notizie-sette.it': 4000, 'vecchio-sette.it': 4000 } });
  const p = await openTab('https://notizie-sette.it/');
  await p.click('#l', { noWaitAfter: true });
  await fermo(7000);
  const a = await avvisiAperti(app);
  const scar = await scaricamenti(shell);
  console.log('ESITO X5', JSON.stringify({ a, scar, viste: await app.evaluate(() => globalThis.__viste) }));
  expect(a.length + scar.length).toBeGreaterThan(0);
});

test('X4 meta upgrade fuori dalla testata: il modulo parte in chiaro e Dati in chiaro compare', async ({ app, openTab }) => {
  await servi(app, { 'meta-corpo.it/a': '<title>Accedi</title><body>' + MODULO('http://meta-corpo.it/entra').replace('<title>Accedi</title>', '')
    + '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></body>' }, { eta: { 'meta-corpo.it': 3000 } });
  const p = await openTab('https://meta-corpo.it/a');
  await fermo(3500);
  const titolo = await titoloScheda(app, 'meta-corpo.it');
  await p.evaluate(() => document.getElementById('f').submit()).catch(() => {});
  await fermo(2000);
  const invio = (await app.evaluate(() => globalThis.__viste)).filter((x) => x.startsWith('POST'));
  console.log('ESITO X4', JSON.stringify({ titolo, invio }));
  expect(invio[0]).toMatch(/^POST http:/);
  expect(titolo).toBe('Dati in chiaro');
});
