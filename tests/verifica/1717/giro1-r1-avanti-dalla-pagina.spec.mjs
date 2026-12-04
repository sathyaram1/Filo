// Verifica #1717 giro 1: un passo nella cronologia chiesto dalla pagina (il suo «avanti», history.forward()) riprende
// l'ora d'arrivo della voce come Indietro e Avanti di Filo, invece di dire la pagina «appena arrivata».

import { test, expect } from '../../helpers/reteFinta.mjs';

const PAGINA = (titolo, extra = '') => `<title>${titolo}</title><body style="padding:40px;font:16px sans-serif"><h1>${titolo}</h1>${extra}</body>`;

const schedaPerId = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
  return t ? { url: t.url, paginaDal: t.paginaDal, paginaIgnota: t.paginaIgnota } : null;
}, id);

async function suPagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 10_000 }).toBe(true);
  await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return p;
}

test('r1 A, collegamento a B, Indietro di Filo, poi l\'«avanti» della pagina: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA('Pagina A', '<a id="vai" href="/b">vai</a><button id="avanti" onclick="history.forward()">avanti</button>'));
  const urlB = rete.pagina('example.org', '/b', PAGINA('Pagina B'));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), urlA);
  const pageA = await suPagina(app, urlA);
  const id = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u).id, urlA);

  await pageA.click('#vai');
  await suPagina(app, urlB);
  // B è arrivata due ore fa: l'ora si inietta nella voce, l'orologio vero non si sposta.
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === args.id);
    t._arrivo.voci.set(t._arrivo.url, args.due);
    t._arrivo = { ...t._arrivo, dal: args.due };
    t.paginaDal = args.due;
  }, { id, due });

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).toBeNull();

  // Il pulsante «avanti» del sito: lo stesso passo che fa il tasto Avanti di Filo.
  await tornata.click('#avanti');
  await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  expect(await schedaPerId(app, id)).toMatchObject({ paginaDal: due, paginaIgnota: false });
});
