// #1986 giro 1: dopo il clic su un link già preparato la scheda si usa come ogni altra, e la conferma di uscita di un
// sito resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

async function sito(pagine) {
  const richieste = [];
  const server = createServer((req, res) => {
    const scopo = req.headers['sec-purpose'] || '';
    richieste.push({ url: req.url, buio: /prerender/.test(scopo), davanti: !scopo });
    const p = pagine[req.url];
    if (!p) { res.writeHead(404); res.end(); return; }
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><title>${req.url}</title><body style="margin:0">${p}</body>`);
    }, 0);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, richieste, chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}
const L = (id) => `<a id="${id}" style="display:block;height:30px" href="/${id}">pagina ${id}</a>`;
const CAMPO = '<input id="campo" style="display:block;height:30px">';

const nella = (app, codice) => app.evaluate(({ BrowserWindow }, codice) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return t.view.webContents.executeJavaScript(codice).catch(() => null);
}, codice);
const evento = (app, eventi) => app.evaluate(async ({ BrowserWindow }, eventi) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  for (const e of eventi) {
    tm.tabs.find((x) => x.id === tm.activeId).view.webContents.sendInputEvent(e);
    await new Promise((ok) => setTimeout(ok, 30));
  }
}, eventi);
const M = (type, y) => ({ type, x: 20, y, button: 'left', clickCount: 1 });
const stato = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { dove: new URL(t.url).pathname, titolo: t.title, indietro: !!t.canBack, avanti: !!t.canForward, schede: tm.tabs.length,
    vive: webContents.getAllWebContents().filter((w) => /^http:\/\/127/.test(w.getURL())).length };
});
const prepara = (app) => app.evaluate(() => {
  globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
  globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
});
const buio = (s, u) => expect.poll(() => s.richieste.filter((r) => r.url === u && r.buio).length, { timeout: 15_000 });
const pronto = (app) => expect.poll(() => nella(app, 'document.documentElement.dataset.filoContentReady || ""'), { timeout: 10_000 }).toBe('1');

test('due salti di fila, scrivere, indietro due volte, avanti, chiudere e riaprire la scheda', async ({ app, openTab }) => {
  const s = await sito({ '/a': L('b') + CAMPO, '/b': L('c') + CAMPO, '/c': L('a') + CAMPO });
  try {
    await prepara(app);
    await openTab(`${s.origin}/a`);
    await pronto(app);
    for (const id of ['b', 'c']) {
      await evento(app, [M('mouseMove', 100), M('mouseMove', 12)]);
      await buio(s, `/${id}`).toBe(1);
      await new Promise((ok) => setTimeout(ok, 500));
      await evento(app, [M('mouseDown', 12), M('mouseUp', 12)]);
      await expect.poll(async () => (await stato(app)).dove).toBe(`/${id}`);
      await pronto(app);
      expect(s.richieste.filter((r) => r.url === `/${id}` && r.davanti)).toEqual([]);
    }
    await evento(app, [M('mouseDown', 45), M('mouseUp', 45), { type: 'char', keyCode: 'x' }]);
    await expect.poll(() => nella(app, 'document.getElementById("campo").value')).toBe('x');
    const vai = (verso) => app.evaluate(({ BrowserWindow }, verso) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm[verso](tm.activeId);
    }, verso);
    await vai('goBack');
    await expect.poll(() => nella(app, 'location.pathname')).toBe('/b');
    await vai('goBack');
    await expect.poll(() => nella(app, 'location.pathname')).toBe('/a');
    await expect.poll(() => stato(app)).toMatchObject({ dove: '/a', titolo: '/a', indietro: false, avanti: true, schede: 2 });
    await vai('goForward');
    await expect.poll(() => nella(app, 'location.pathname')).toBe('/b');
    await expect.poll(async () => (await stato(app)).vive, { timeout: 10_000 }).toBe(1);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.closeTab(tm.activeId);
    });
    await expect.poll(async () => (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.length))).toBe(1);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa({}).then(() => null));
    await expect.poll(async () => { try { return (await stato(app)).dove; } catch (_) { return ''; } }, { timeout: 10_000 }).toBe('/b');
  } finally { await s.chiudi(); }
});

test('una pagina che chiede conferma prima di uscire la chiede ancora, con la pagina del link già pronta', async ({ app, openTab }) => {
  const s = await sito({ '/a': `${L('b')}<script>addEventListener('beforeunload', (e) => { e.preventDefault(); e.returnValue = 'x'; window.chiesto = (window.chiesto || 0) + 1; })</script><p style="height:60px">testo</p>`, '/b': '<h1>b</h1>' });
  try {
    await prepara(app);
    const page = await openTab(`${s.origin}/a`);
    page.on('dialog', (d) => { d.dismiss().catch(() => {}); });
    await pronto(app);
    await evento(app, [M('mouseDown', 70), M('mouseUp', 70), M('mouseMove', 100), M('mouseMove', 12)]);
    await buio(s, '/b').toBe(1);
    await new Promise((ok) => setTimeout(ok, 500));
    await evento(app, [M('mouseDown', 12), M('mouseUp', 12)]);
    await new Promise((ok) => setTimeout(ok, 1500));
    // Electron tiene la pagina quando il sito lo chiede: è quello che succede anche senza la pagina pronta.
    expect(await nella(app, '[location.pathname, window.chiesto]')).toEqual(['/a', 1]);
  } finally { await s.chiudi(); }
});
