import { test, expect } from '../../helpers/reteFinta.mjs';

const pagina = (titolo, extra = '') => `<title>${titolo}</title><body><h1>${titolo}</h1>${extra}</body>`;

test('sonda eventi', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', pagina('A', '<a id="vai" href="/b">vai</a><button id="av" onclick="history.forward()">av</button>'));
  const urlB = rete.pagina('example.org', '/b', pagina('B', '<button id="ind" onclick="history.back()">ind</button>'));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), urlA);
  let p = null;
  const su = async (u) => {
    await expect.poll(() => { p = app.windows().find((w) => w.url() === u && !w.isClosed()) || null; return !!p; }, { timeout: 10_000 }).toBe(true);
    await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
    return p;
  };
  await su(urlA);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.url === u);
    const wc = t.view.webContents;
    globalThis.__log = [];
    const ps = () => { const h = wc.navigationHistory; return h.getAllEntries().map((e) => `${e.url.slice(-2)}:${(e.pageState || '').length}:${(e.pageState || '').slice(0, 60)}`); };
    wc.on('will-navigate', (e) => globalThis.__log.push(['will-navigate', e.url]));
    wc.on('did-start-navigation', (e) => { if (e.isMainFrame) globalThis.__log.push(['start', e.url, e.isSameDocument, !!e.initiator]); });
    wc.on('did-navigate', (e, url) => globalThis.__log.push(['did-navigate', url, wc.navigationHistory.getActiveIndex(), JSON.stringify(ps())]));
    globalThis.__id = t.id;
  }, urlA);
  const id = await app.evaluate(() => globalThis.__id);
  const passo = async (nome) => { await app.evaluate((_e, n) => globalThis.__log.push(['---', n]), nome); };
  await passo('clic B');
  await p.click('#vai'); await su(urlB);
  await passo('Indietro di Filo');
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id); await su(urlA);
  await passo('avanti del sito');
  await p.click('#av'); await su(urlB);
  await passo('indietro del sito');
  await p.click('#ind'); await su(urlA);
  await passo('di nuovo clic B');
  await p.click('#vai'); await su(urlB);
  await p.waitForTimeout(500);
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__log), null, 1));
});
