// Verifica #1717.1, giro 2: l'«avanti» del sito su pagine vere (lette, scritte, con riquadri), e le voci oltre le 50.

import { test, expect } from '../../helpers/reteFinta.mjs';

const pagina = (titolo, extra = '', alta = false) => `<title>${titolo}</title><body style="padding:40px;font:16px sans-serif${alta ? ';height:6000px' : ''}"><h1>${titolo}</h1>${extra}</body>`;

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
  const voce = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === args.id);
    t._arrivo.voci.set(t._arrivo.chiave, args.dal);
    t._arrivo = { ...t._arrivo, dal: args.dal };
    t.paginaDal = args.dal;
    return t._arrivo.chiave;
  }, { id, dal });
  expect(voce).toBeTruthy();
}

const dueOreFa = () => new Date(Date.now() - 2 * 3600 * 1000).toISOString();
const AVANTI = '<a id="vai" href="/b">vai</a><button id="avanti" onclick="history.forward()">avanti</button>';

// B è la pagina che l'utente ha usato prima di tornare indietro: `usa` fa quello che fa lui (scorre, scrive…).
async function avantiDelSito(app, shell, rete, corpoB, usa, attesaMs = 600) {
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', AVANTI));
  const urlB = rete.pagina('example.org', '/b', corpoB);
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  const pageB = await suPagina(app, urlB);
  const due = dueOreFa();
  await datata(app, id, due);
  if (usa) await usa(pageB);
  await pageB.waitForTimeout(attesaMs);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlA);
  await tornata.waitForTimeout(attesaMs);
  await tornata.click('#avanti');
  await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  return { s: await schedaPerId(app, id), due };
}

test('B letta fino a metà, Indietro di Filo, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<p>testo</p>', true), (p) => p.evaluate(() => window.scrollTo(0, 2000)));
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('B con un campo scritto, Indietro di Filo, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<input id="q" name="q">'), async (p) => { await p.fill('#q', 'ciao'); });
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('B con un riquadro incorporato, Indietro di Filo, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlF = rete.pagina('example.org', '/f', pagina('Riquadro'));
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', `<iframe src="${urlF}" width="300" height="200"></iframe>`), null);
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('B che riscrive la sua voce al caricamento, Indietro di Filo, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<script>history.replaceState({ letto: Date.now() }, "")</script>'), null);
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('V1 B che scrive la sua voce solo la prima volta, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<script>if (!history.state) history.replaceState({ idx: 0 }, "")</script>'), null);
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('V2 B che riscrive la sua voce dopo il caricamento, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<script>setTimeout(() => history.replaceState({ k: Math.random() }, ""), 300)</script>'), null, 1200);
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('V3 B che riscrive la sua voce uguale a ogni caricamento, «avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const { s, due } = await avantiDelSito(app, shell, rete, pagina('Pagina B', '<script>history.replaceState({ k: 1 }, "")</script>'), null);
  expect(s).toMatchObject({ paginaDal: due, paginaIgnota: false });
});

test('B che cambia indirizzo senza ricaricare, Indietro di Filo due volte, «avanti» del sito due volte: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', AVANTI));
  const urlB = rete.pagina('example.org', '/b', pagina('Pagina B', '<button id="filtro" onclick="history.pushState({}, \'\', \'/b?f=1\')">filtro</button><button id="avanti" onclick="history.forward()">avanti</button>'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  const pageB = await suPagina(app, urlB);
  const due = dueOreFa();
  await datata(app, id, due);
  await pageB.click('#filtro');
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toMatch(/\/b\?f=1$/);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await tornata.waitForTimeout(500);
  await tornata.click('#avanti');
  await suPagina(app, urlB);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ url: urlB, paginaDal: due, paginaIgnota: false });
});

test('cinquantaquattro pagine, poi molto indietro dall\'elenco della cronologia e di nuovo avanti: ogni pagina ha la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(180_000);
  const N = 54;
  const urls = [];
  for (let i = 0; i < N; i++) {
    urls.push(rete.pagina('example.org', `/p${i}`, pagina(`Pagina ${i}`, i < N - 1 ? `<a id="vai" href="/p${i + 1}">avanti</a>` : '')));
  }
  let page = await apri(app, shell, urls[0]);
  const id = await idDi(app, urls[0]);
  const ore = [];
  for (let i = 1; i < N; i++) {
    await page.click('#vai');
    page = await suPagina(app, urls[i]);
    await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urls[i]);
    ore[i] = (await schedaPerId(app, id)).paginaDal;
  }
  // Venti passi indietro di fila, poi tre avanti.
  for (let k = N - 2; k >= N - 21; k--) {
    await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
    await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urls[k]);
    await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).toBe(ore[k]);
  }
  for (let k = N - 20; k <= N - 18; k++) {
    await shell.evaluate((i) => window.filoShell.tabs.forward(i), id);
    await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urls[k]);
    await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).toBe(ore[k]);
  }
});
