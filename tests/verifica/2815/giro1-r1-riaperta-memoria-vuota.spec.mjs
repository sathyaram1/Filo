// Verifica #2815.3, giro 1, rilievo 1: una scheda riaperta col suo zoom su un sito che la memoria non conosce (come
// dopo aver riaperto Filo) deve dare quel livello al sito, se no una scheda nuova dello stesso sito nasce al 100%.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = (n, link = '') => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1 id="p${n}">pagina ${n}</h1>${link ? `<a id="vai" href="${link}">avanti</a>` : ''}<p>testo</p></body></html>`;

const percentualeSu = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === u) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);

const cliccaLink = (app, url) => app.evaluate(({ webContents }, u) => {
  const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL() === u; } catch (_) { return false; } });
  return wc.executeJavaScript('document.getElementById("vai").click(); true');
}, url);

test('r1 una scheda riaperta col suo zoom su un sito che la memoria non conosce: le sorelle nuove la seguono, e un link non la fa saltare', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const dopo = testServer.html(PAGINA(9), { pubblico: true });
  const riaperta = testServer.html(PAGINA(1, dopo), { pubblico: true });
  // Come dopo aver riaperto Filo: la memoria è vuota e la scheda torna dalla pila col 144% salvato.
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.riapri({ url: u, zoom: 2 }).then(() => true);
  }, riaperta);
  await expect.poll(() => percentualeSu(app, riaperta), { timeout: 10_000 }).toBe(144);
  await new Promise((r) => setTimeout(r, 800));
  const sorella = testServer.html(PAGINA(3), { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return Promise.resolve(tm.openTab(u, { activate: false })).then(() => true);
  }, sorella);
  await expect.poll(() => percentualeSu(app, sorella), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const zSorella = await percentualeSu(app, sorella);

  await cliccaLink(app, riaperta);
  await expect.poll(() => percentualeSu(app, dopo), { timeout: 10_000 }).not.toBe(null);
  await new Promise((r) => setTimeout(r, 800));
  const zDopo = await percentualeSu(app, dopo);
  expect({ sorella: zSorella, dopoIlLink: zDopo }).toEqual({ sorella: 144, dopoIlLink: 144 });
});
