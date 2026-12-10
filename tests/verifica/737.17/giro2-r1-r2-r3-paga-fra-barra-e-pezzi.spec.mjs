// #737.17 giro 2: il totale accanto a «paga» nella barra non è «paga»; «paga» che ferma il clic dopo averlo usato
// resta «paga»; la «i» col suo clic, che «paga» ignora, non è «paga».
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
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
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
const negozio = (openTab, testServer, corpo, script) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  return openTab(testServer.html(`<title>NEGOZIO</title>${corpo}${testo}<script>var w=null;${script(dest)}</script>`));
};

// La barra del carrello: il totale e «Paga ora» nella stessa fila, come le barre in fondo ai negozi.
const barra = '<div id="barra" style="display:inline-flex;align-items:center;gap:16px;padding:12px 16px;background:#f3ece4"><span id="totale">Totale 39,90 €</span><div id="a" style="padding:12px 24px;background:#e8711c;color:#fff">Paga ora</div></div>';

for (const ritardo of [0, 300]) {
  test(`r1 la barra che smista i clic, col totale accanto a «paga»${ritardo ? ', aperto un attimo dopo il clic' : ''}: un clic sul totale lascia dietro il pagamento`, async ({ app, openTab, testServer }) => {
    const page = await negozio(openTab, testServer, barra, (d) => `document.getElementById('barra').addEventListener('click',function(e){if(!e.target.closest('#a'))return;${apri(d, ritardo)}});`);
    expect(await dopoIlPagamento(app, page, '#a', '#totale'), 'il totale non paga').toBe('NEGOZIO');
  });
}

test('r1 la barra che conta i clic per le statistiche, «paga» col clic suo e il totale accanto: un clic sul totale lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer, barra, (d) => `var n=0;document.getElementById('barra').addEventListener('click',function(){n++;});document.getElementById('a').addEventListener('click',function(){${apri(d, 0)}});`);
  expect(await dopoIlPagamento(app, page, '#a', '#totale'), 'il totale non paga').toBe('NEGOZIO');
});

// Il sito usa il clic su «paga» e poi lo ferma lì, così nessun altro ascolto della pagina lo vede.
const ferma = (d) => `document.getElementById('a').addEventListener('click',function(e){e.stopImmediatePropagation();${apri(d, 0)}});`;
test('r2 «paga» con l\'etichetta bianca, che ferma il clic dopo averlo usato, ripremuto sull\'etichetta riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer, '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>', ferma);
  expect(await dopoIlPagamento(app, page, bordo, '#s'), 'l\'etichetta è «paga»').toBe('PAGAMENTO');
});

test('r2 un pulsante vero con la scritta in un suo pezzo, che ferma il clic dopo averlo usato, ripremuto sulla scritta riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer, '<button id="a" style="padding:20px 40px"><span id="s">Paga ora</span></button>', ferma);
  expect(await dopoIlPagamento(app, page, bordo, '#s'), 'la scritta è «paga»').toBe('PAGAMENTO');
});

// La «i» mostra le commissioni col suo clic e lo lascia passare; «paga» lo ignora quando viene dalla «i».
test('r3 la «i» col suo clic, che «paga» ignora, lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer,
    '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;cursor:pointer">Paga ora <span id="i" style="padding:2px 8px">i</span></div><div id="tip" hidden>Commissioni 0,50 €</div>',
    (d) => `document.getElementById('i').addEventListener('click',function(){document.getElementById('tip').hidden=false;});
      document.getElementById('a').addEventListener('click',function(e){if(e.target.closest('#i'))return;${apri(d, 0)}});`);
  expect(await dopoIlPagamento(app, page, bordo, '#i'), 'la «i» non paga').toBe('NEGOZIO');
});
