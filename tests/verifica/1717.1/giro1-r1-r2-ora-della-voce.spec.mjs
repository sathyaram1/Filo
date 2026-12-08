// Verifica #1717.1, giro 1: l'ora d'arrivo che l'Aiuto riceve per una pagina tornata o riaperta.

import { test, expect } from '../../helpers/reteFinta.mjs';

const pagina = (titolo, extra = '') => `<title>${titolo}</title><body style="padding:40px;font:16px sans-serif"><h1>${titolo}</h1>${extra}</body>`;

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  return suPagina(app, url);
}

async function suPagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url && !w.isClosed()) || null; return !!p; }, { timeout: 10_000 }).toBe(true);
  await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return p;
}

const idDi = (app, url) => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u).id, url);

const schedaPerId = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
  return t ? { url: t.url, paginaDal: t.paginaDal, paginaIgnota: t.paginaIgnota } : null;
}, id);

async function datata(app, id, dal) {
  await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === args.id);
    t._arrivo.voci.set(t._arrivo.chiave, args.dal);
    t._arrivo = { ...t._arrivo, dal: args.dal };
    t.paginaDal = args.dal;
  }, { id, dal });
}

test('r1 elenco, articolo, Indietro, di nuovo lo stesso articolo dal collegamento: l\'articolo è appena arrivato', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/elenco', pagina('Elenco', '<a id="vai" href="/articolo">articolo</a>'));
  const urlB = rete.pagina('example.org', '/articolo', pagina('Articolo'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  await suPagina(app, urlB);
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await datata(app, id, due);

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlA);
  const clic = Date.now();
  await tornata.click('#vai');
  await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  const s = await schedaPerId(app, id);
  expect(s.paginaIgnota).toBe(false);
  expect(s.paginaDal, 'il clic di adesso è un arrivo nuovo, non il ritorno della visita di due ore fa').not.toBe(due);
  expect(Date.parse(s.paginaDal)).toBeGreaterThanOrEqual(clic - 1000);
});

test('r2 una scheda con più di cinquanta pagine aperte di fila: Indietro riprende l\'ora della pagina di prima', async ({ app, shell, rete }) => {
  test.setTimeout(120_000);
  const N = 54;
  const urls = [];
  for (let i = 0; i < N; i++) {
    urls.push(rete.pagina('example.org', `/p${i}`, pagina(`Pagina ${i}`, i < N - 1 ? `<a id="vai" href="/p${i + 1}">avanti</a>` : '')));
  }
  let page = await apri(app, shell, urls[0]);
  const id = await idDi(app, urls[0]);
  let arrivata = null;
  for (let i = 1; i < N; i++) {
    if (i === N - 1) arrivata = (await schedaPerId(app, id)).paginaDal;
    await page.click('#vai');
    page = await suPagina(app, urls[i]);
    await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urls[i]);
  }
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await suPagina(app, urls[N - 2]);
  expect(arrivata, 'la pagina di prima aveva la sua ora').toBeTruthy();
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ url: urls[N - 2], paginaDal: arrivata, paginaIgnota: false });
});
