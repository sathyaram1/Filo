// Verifica #737.15 giro 2, rilievo 1: «paga» con la scritta sull'arancione e il prezzo su fondo bianco, premuto una volta
// sul bordo e una sul prezzo, è un pulsante solo; la barra col suo sfondo che contiene soltanto «paga» non è «paga».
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
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };

async function negozio(app, openTab, testServer, { attorno = (b) => b, ridisegna = false } = {}) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${attorno('<div id="box"></div>')}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;color:#fff">Paga ora <span id="s" style="background:#fff;color:#333;padding:6px 12px">39,90 €</span></div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  return page;
}

async function premi(page, dove) {
  if (typeof dove === 'string') await page.click(dove);
  else await page.click(dove.selettore, { position: dove.position });
}

async function dueVolte(app, page, primo, secondo) {
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(page, secondo);
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('PAGAMENTO');
}

test('r1 «paga» col prezzo su fondo bianco, premuto prima sul bordo e poi sul prezzo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer);
  await dueVolte(app, page, bordo, '#s');
});

test('r1 «paga» col prezzo su fondo bianco, premuto prima sul prezzo e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer);
  await dueVolte(app, page, '#s', bordo);
});

test('r1 «paga» col prezzo su fondo bianco, ridisegnato dal sito dopo il clic sul prezzo, riporta davanti il pagamento premuto sul bordo', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, { ridisegna: true });
  await dueVolte(app, page, '#s', bordo);
});

test('r1 dopo il pagamento aperto da «paga», un clic sul margine della barra che lo contiene lo lascia dietro', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, {
    attorno: (b) => `<div id="barra" style="width:400px;padding:30px;background:#f3ece4">${b}</div>`,
  });
  // L'etichetta bianca dentro l'arancione: la scritta di «paga» sta tutta in un pezzo col suo sfondo.
  await page.evaluate(() => { const a = document.getElementById('a'); a.firstChild.remove(); document.getElementById('s').textContent = 'Paga ora'; });
  await premi(page, bordo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click('#barra', { position: { x: 5, y: 5 } });
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il clic sulla barra attorno a «paga» resta sul negozio').toBe('NEGOZIO');
});
