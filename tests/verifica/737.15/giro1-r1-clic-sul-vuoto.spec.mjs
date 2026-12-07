// Verifica #737.15 giro 1, rilievo 1: dopo il pagamento aperto dal riquadro di «paga», un clic sul vuoto della pagina
// del negozio, o sul margine di un contenitore attorno al pulsante, non è «paga» premuto di nuovo.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { url: '', titolo: '', attiva: false }; }
  });
});
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;

async function negozio(app, openTab, testServer, ridisegna) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="carrello" style="padding:40px"><div id="box"></div>
    <p style="width:300px">Il riepilogo dell'ordine.</p></div>
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  await page.click('#a', { position: { x: 5, y: 5 } });
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  return page;
}

async function vuoto(page) {
  const p = await page.evaluate(() => ({ x: window.innerWidth - 20, y: window.innerHeight - 20 }));
  const dove = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).localName, p);
  expect(['html', 'body'], 'il punto è il vuoto della pagina').toContain(dove);
  return p;
}

test('r1 un clic sul vuoto della pagina del negozio lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, false);
  const p = await vuoto(page);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il vuoto della pagina non è «paga»').toBe('NEGOZIO');
});

test('r1 un clic sul margine del carrello che contiene «paga» lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, false);
  await page.click('#carrello', { position: { x: 5, y: 5 } });
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il margine del carrello non è «paga»').toBe('NEGOZIO');
});

test('r1 col pulsante ridisegnato dal sito, un clic sul vuoto della pagina lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, true);
  const p = await vuoto(page);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il vuoto della pagina non è «paga»').toBe('NEGOZIO');
});
