// #737.17 giro 2: «paga» accanto al totale nella stessa fila, la «i» col suo clic, chi ferma il clic su «paga».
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
const premi = (page, dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));
const testo = '<p id="testo" style="width:300px;height:60px">Il testo dell\'articolo.</p>';

async function dopoIlPagamento(app, page, primo, secondo) {
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(page, secondo);
  await page.waitForTimeout(1500);
  return attiva(app);
}

const apri = (dest, ritardo) => {
  const a = `w=window.open(${JSON.stringify(dest)},'pagamento')`;
  return `if(w&&!w.closed)w.focus();else ${ritardo ? `setTimeout(function(){${a}},${ritardo})` : a};`;
};

// La barra del carrello: il totale e «Paga ora» nella stessa fila, come le barre in fondo ai negozi.
const barra = '<div id="barra" style="display:inline-flex;align-items:center;gap:16px;padding:12px 16px;background:#f3ece4"><span id="totale">Totale 39,90 €</span><div id="a" style="padding:12px 24px;background:#e8711c;color:#fff">Paga ora</div></div>';

for (const ritardo of [0, 300]) {
  test(`A la barra che smista i clic, col totale accanto a «paga»${ritardo ? ', aperto un attimo dopo il clic' : ''}: un clic sul totale lascia dietro il pagamento`, async ({ app, openTab, testServer }) => {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title>${barra}${testo}
      <script>var w=null;document.getElementById('barra').addEventListener('click',function(e){if(!e.target.closest('#a'))return;${apri(dest, ritardo)}});</script>`));
    expect(await dopoIlPagamento(app, page, '#a', '#totale'), 'il totale non paga').toBe('NEGOZIO');
  });
}

test('A2 la barra che conta i clic per le statistiche, «paga» col clic suo, col totale accanto: un clic sul totale lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${barra}${testo}
    <script>var w=null,n=0;document.getElementById('barra').addEventListener('click',function(){n++;});document.getElementById('a').addEventListener('click',function(){${apri(dest, 0)}});</script>`));
  expect(await dopoIlPagamento(app, page, '#a', '#totale'), 'il totale non paga').toBe('NEGOZIO');
});

// La «i» col suo clic che lascia passare il clic, e «paga» che lo ignora quando viene dalla «i».
const conInfo = '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;cursor:pointer">Paga ora <span id="i" style="padding:2px 8px">i</span></div><div id="tip" hidden>Commissioni 0,50 €</div>';
test('B la «i» col suo clic, che «paga» ignora, lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${conInfo}${testo}
    <script>var w=null;document.getElementById('i').addEventListener('click',function(){document.getElementById('tip').hidden=false;});
    document.getElementById('a').addEventListener('click',function(e){if(e.target.closest('#i'))return;${apri(dest, 0)}});</script>`));
  expect(await dopoIlPagamento(app, page, { selettore: '#a', position: { x: 5, y: 5 } }, '#i'), 'la «i» non paga').toBe('NEGOZIO');
});

// «paga» con la scritta su un'etichetta, il cui clic il sito ferma lì (stopImmediatePropagation) dopo averlo gestito.
const etichetta = '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';
test('C «paga» che ferma il clic dopo averlo gestito, ripremuto sull\'etichetta, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${etichetta}${testo}
    <script>var w=null;document.getElementById('a').addEventListener('click',function(e){e.stopImmediatePropagation();${apri(dest, 0)}});</script>`));
  expect(await dopoIlPagamento(app, page, { selettore: '#a', position: { x: 5, y: 5 } }, '#s'), 'l\'etichetta è «paga»').toBe('PAGAMENTO');
});

test('C2 un vero pulsante con la scritta in un suo pezzo, che ferma il clic dopo averlo gestito, ripremuto sulla scritta, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><button id="a" style="padding:20px 40px"><span id="s">Paga ora</span></button>${testo}
    <script>var w=null;document.getElementById('a').addEventListener('click',function(e){e.stopImmediatePropagation();${apri(dest, 0)}});</script>`));
  expect(await dopoIlPagamento(app, page, { selettore: '#a', position: { x: 5, y: 5 } }, '#s'), 'la scritta è «paga»').toBe('PAGAMENTO');
});
