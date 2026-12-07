// #737.16 giro 1: esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { id: t.id, url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { id: t.id, url: t.url || '', titolo: '', attiva: false }; }
  });
});
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
const premi = (page, dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));

async function giro(app, page, primo, secondo, atteso) {
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(600);
  expect(await attiva(app)).toBe('NEGOZIO');
  await premi(page, secondo);
  if (atteso === 'PAGAMENTO') await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('PAGAMENTO');
  else { await page.waitForTimeout(1500); expect(await attiva(app)).toBe('NEGOZIO'); }
}

const etichetta = (stileRiquadro, testoEt = 'Paga ora') => `<div id="a" style="padding:20px;background:#e8711c;${stileRiquadro}"><span id="s" style="background:#fff;padding:6px 12px">${testoEt}</span></div>`;
const filaCentrata = etichetta('width:240px;height:60px;display:flex;align-items:center;justify-content:center');

test('E1 delega sul riepilogo: clic sul totale', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${etichetta('width:240px;height:60px')}</div>
    <p style="width:300px">Il testo.</p>
    <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  await giro(app, page, bordo, '#totale', 'NEGOZIO');
});

test('E1b delega sul riepilogo: clic sul margine', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${etichetta('width:240px;height:60px')}</div>
    <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  await giro(app, page, bordo, { selettore: '#riepilogo', position: { x: 3, y: 3 } }, 'NEGOZIO');
});

for (const focus of [true, false]) {
  test(`E2 apertura un attimo dopo, fila centrata, etichetta poi bordo (focus ${focus})`, async ({ app, openTab, testServer }) => {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title>${filaCentrata}
      <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed){${focus ? 'w.focus();' : ''}return;}setTimeout(function(){w=window.open(${JSON.stringify(dest)},'pagamento')},300);});</script>`));
    await giro(app, page, '#s', bordo, 'PAGAMENTO');
  });
}

test('E2c apertura sincrona, fila centrata, etichetta poi bordo, senza focus (controllo)', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${filaCentrata}
    <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)return;w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  await giro(app, page, '#s', bordo, 'PAGAMENTO');
});

test('E3 apertura un attimo dopo, in riga nella barra: bordo poi margine della barra', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="barra" style="width:400px;padding:30px;background:#f3ece4;text-align:center">${etichetta('display:inline-block')}</div>
    <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed){w.focus();return;}setTimeout(function(){w=window.open(${JSON.stringify(dest)},'pagamento')},300);});</script>`));
  await giro(app, page, bordo, { selettore: '#barra', position: { x: 5, y: 5 } }, 'NEGOZIO');
});

for (const focus of [true, false]) {
  test(`E4 ridisegnato con un'altra scritta, bordo poi bordo (focus ${focus})`, async ({ app, openTab, testServer }) => {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="box"></div>
      <script>var w=null;function disegna(t){document.getElementById('box').innerHTML=${JSON.stringify(etichetta('width:240px;height:60px', '@@'))}.replace('@@',t);
        document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed){${focus ? 'w.focus();' : ''}return;}w=window.open(${JSON.stringify(dest)},'pagamento');setTimeout(function(){disegna('Pagamento aperto')},50);});}disegna('Paga ora');</script>`));
    await giro(app, page, bordo, bordo, 'PAGAMENTO');
  });
}
