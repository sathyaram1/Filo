// #737.17 giro 1: «paga» che apre il pagamento su un altro sito; il secondo clic su «paga» lo riporta davanti, un clic
// su altro lo lascia dietro.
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

// Il negozio lega il clic a «paga» stesso.
async function negozio(openTab, testServer, pulsante, { ritardo = 0, contenitore = '' } = {}) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const apri = `w=window.open(${JSON.stringify(dest)},'pagamento')`;
  return openTab(testServer.html(`<title>NEGOZIO</title>${contenitore ? contenitore.replace('@', pulsante) : pulsante}${testo}
    <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else ${ritardo ? `setTimeout(function(){${apri}},${ritardo})` : apri};});
    var i=document.getElementById('i');if(i)i.addEventListener('click',function(e){e.stopPropagation();});</script>`));
}

const lucchetto = '<svg width="16" height="16" viewBox="0 0 16 16" style="margin-left:6px"><rect x="3" y="7" width="10" height="8" fill="#fff"/></svg>';
const filaConAltro = (altro) => `<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;display:flex;align-items:center;justify-content:center"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span>${altro}</div>`;

for (const [cosa, altro] of [['un lucchetto', lucchetto], ['il prezzo', ' 39,90 €'], ['niente', '']]) {
  for (const ritardo of [0, 300]) {
    test(`A etichetta in fila centrata con accanto ${cosa}${ritardo ? ', aperto un attimo dopo' : ''}: etichetta poi bordo riporta davanti`, async ({ app, openTab, testServer }) => {
      const page = await negozio(openTab, testServer, filaConAltro(altro), { ritardo });
      expect(await dopoIlPagamento(app, page, '#s', bordo)).toBe('PAGAMENTO');
    });
  }
}

// La «i» delle commissioni dentro un «paga» che ha la sua manina, come quasi tutti i pulsanti fatti di riquadri.
const conInfo = '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;cursor:pointer">Paga ora <span id="i" style="cursor:pointer;padding:2px 8px;border-radius:50%">i</span></div>';
test('B la «i» dentro «paga» con la manina, col clic legato a «paga», lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer, conInfo);
  expect(await dopoIlPagamento(app, page, bordo, '#i')).toBe('NEGOZIO');
});

// Riepilogo che smista i clic, con «paga» in una fila centrata.
test('C riepilogo che smista, «paga» in fila centrata: etichetta poi bordo riporta davanti', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${filaConAltro('')}</div>${testo}
    <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  expect(await dopoIlPagamento(app, page, '#s', bordo)).toBe('PAGAMENTO');
});

test('D aperto un attimo dopo, riepilogo che smista: il totale lascia dietro', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${filaConAltro('')}</div>${testo}
    <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else setTimeout(function(){w=window.open(${JSON.stringify(dest)},'pagamento')},300);});</script>`));
  expect(await dopoIlPagamento(app, page, '#s', '#totale')).toBe('NEGOZIO');
});

// Aperto un attimo dopo: un clic altrove nel frattempo non deve diventare «paga».
test('E aperto un attimo dopo, il testo premuto mentre il negozio registra l\'ordine non diventa «paga»', async ({ app, openTab, testServer }) => {
  const page = await negozio(openTab, testServer, filaConAltro(''), { ritardo: 600 });
  await page.click('#s');
  await page.waitForTimeout(150);
  await page.click('#testo');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click(bordo.selettore, { position: bordo.position });
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il bordo di «paga» lo riporta davanti').toBe('PAGAMENTO');
});
