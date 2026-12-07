// Esplorazione del giro 3, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return { titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { titolo: '', attiva: false }; } });
});
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
const premi = (page, dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));

async function prova(app, openTab, testServer, { pulsante, primo, secondo, atteso, ridisegna = false }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="box"></div><p style="width:300px">Il riepilogo.</p>
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML=${JSON.stringify(pulsante)};
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(page, secondo);
  await page.waitForTimeout(1500);
  expect(await attiva(app)).toBe(atteso);
}

const flexManina = '<div id="a" style="display:flex;align-items:center;justify-content:center;cursor:pointer;width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';
const flex = '<div id="a" style="display:flex;align-items:center;justify-content:center;width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';

test('flex con manina, etichetta poi bordo', async ({ app, openTab, testServer }) => {
  await prova(app, openTab, testServer, { pulsante: flexManina, primo: '#s', secondo: bordo, atteso: 'PAGAMENTO' });
});
test('flex con manina, bordo poi etichetta', async ({ app, openTab, testServer }) => {
  await prova(app, openTab, testServer, { pulsante: flexManina, primo: bordo, secondo: '#s', atteso: 'PAGAMENTO' });
});
test('flex senza manina, bordo poi etichetta', async ({ app, openTab, testServer }) => {
  await prova(app, openTab, testServer, { pulsante: flex, primo: bordo, secondo: '#s', atteso: 'PAGAMENTO' });
});
test('flex senza manina, etichetta poi bordo, ridisegnato', async ({ app, openTab, testServer }) => {
  await prova(app, openTab, testServer, { pulsante: flex, primo: '#s', secondo: bordo, atteso: 'PAGAMENTO', ridisegna: true });
});
