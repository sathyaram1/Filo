// Verifica #1717.1, giro 2: l'«avanti» del sito su una pagina che ha scritto qualcosa nella sua voce (un campo
// compilato, lo stato che le app di una pagina sola salvano nella cronologia) deve ridare l'ora in cui la pagina era arrivata.

import { test, expect } from '../../helpers/reteFinta.mjs';

const pagina = (titolo, extra = '') => `<title>${titolo}</title><body style="padding:40px;font:16px sans-serif"><h1>${titolo}</h1>${extra}</body>`;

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

// La pagina in vista è arrivata a `dal`: l'ora si inietta nella sua voce, l'orologio vero non si sposta.
async function datata(app, id, dal) {
  const voce = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === args.id);
    t._arrivo.voci.set(t._arrivo.chiave, args.dal);
    t._arrivo = { ...t._arrivo, dal: args.dal };
    t.paginaDal = args.dal;
    return t._arrivo.chiave;
  }, { id, dal });
  expect(voce).toBeTruthy();
}

// A, collegamento a B, `usa` su B (quello che fa l'utente), Indietro di Filo, poi il pulsante «avanti» del sito su A.
async function avantiDelSito(app, shell, rete, corpoB, usa = null) {
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', '<a id="vai" href="/b">vai</a><button id="avanti" onclick="history.forward()">avanti</button>'));
  const urlB = rete.pagina('example.org', '/b', pagina('Pagina B', corpoB));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), urlA);
  const pageA = await suPagina(app, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  const pageB = await suPagina(app, urlB);
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await datata(app, id, due);
  if (usa) await usa(pageB);
  await pageB.waitForTimeout(600);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlA);
  await tornata.waitForTimeout(600);
  await tornata.click('#avanti');
  await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  expect(await schedaPerId(app, id), 'B torna dalla cronologia con l\'ora in cui era arrivata, non adesso').toMatchObject({ paginaDal: due, paginaIgnota: false });
}

test('r1 B con un campo scritto dall\'utente: l\'«avanti» del sito ridà l\'ora di B', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await avantiDelSito(app, shell, rete, '<input id="q" name="q">', (p) => p.fill('#q', 'scarpe da corsa'));
});

test('r1 B che salva il suo stato nella cronologia la prima volta, come le app di una pagina sola: l\'«avanti» del sito ridà l\'ora di B', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await avantiDelSito(app, shell, rete, '<script>if (!history.state) history.replaceState({ idx: 0 }, "")</script>');
});

test('r1 B che riscrive il suo stato a ogni caricamento: l\'«avanti» del sito ridà l\'ora di B', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await avantiDelSito(app, shell, rete, '<script>setTimeout(() => history.replaceState({ chiave: Math.random() }, ""), 300)</script>');
});
