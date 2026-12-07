// #737.15 giro 3: se il pezzo premuto è una parte di «paga» o un pulsante intero dentro una barra lo decide la forma
// con cui il sito lo impagina (in riga o a blocco), che non dice niente: un'etichetta a blocco o in una fila resta fuori,
// un «paga» in riga dentro una barra col suo sfondo fa della barra lo stesso «paga».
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

async function negozio(app, openTab, testServer, { pulsante, attorno = (p) => p, ridisegna = false }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${attorno('<div id="box"></div>')}<p style="width:300px">Il riepilogo dell'ordine.</p>
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML=${JSON.stringify(pulsante)};
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  return page;
}

const premi = (page, dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));

async function dueVolte(app, page, primo, secondo) {
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(page, secondo);
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('PAGAMENTO');
}

// L'etichetta bianca dentro il riquadro arancione, impaginata in fila (il modo comune di centrare la scritta) o a blocco.
for (const [forma, pulsante] of [
  ['in fila', '<div id="a" style="display:flex;align-items:center;justify-content:center;width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>'],
  ['a blocco', '<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><div id="s" style="background:#fff;padding:6px 12px">Paga ora</div></div>'],
]) {
  test(`r1 «paga» con l'etichetta bianca ${forma}, premuto prima sull'etichetta e poi sul bordo, riporta davanti il pagamento`, async ({ app, openTab, testServer }) => {
    const page = await negozio(app, openTab, testServer, { pulsante });
    await dueVolte(app, page, '#s', bordo);
  });
}

test('r1 «paga» con l\'etichetta bianca in fila, ridisegnato dal sito dopo il clic sull\'etichetta, riporta davanti il pagamento premuto sul bordo', async ({ app, openTab, testServer }) => {
  const page = await negozio(app, openTab, testServer, {
    ridisegna: true,
    pulsante: '<div id="a" style="display:flex;align-items:center;justify-content:center;width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>',
  });
  await dueVolte(app, page, '#s', bordo);
});

// «Paga ora» impaginato in riga dentro una barra color sabbia che contiene soltanto lui: la barra non è «paga».
for (const ridisegna of [false, true]) {
  test(`r1 dopo il pagamento aperto da «paga» in riga${ridisegna ? ', ridisegnato dal sito,' : ''} un clic sul margine della barra attorno lo lascia dietro`, async ({ app, openTab, testServer }) => {
    const page = await negozio(app, openTab, testServer, {
      ridisegna,
      attorno: (p) => `<div id="barra" style="width:400px;padding:30px;background:#f3ece4">${p}</div>`,
      pulsante: '<span id="a" style="display:inline-block;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></span>',
    });
    await premi(page, bordo);
    await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
    await davanti(app, page.url());
    await page.waitForTimeout(400);
    await premi(page, { selettore: '#barra', position: { x: 5, y: 5 } });
    await page.waitForTimeout(1500);
    expect(await attiva(app), 'il margine della barra non è «paga»').toBe('NEGOZIO');
  });
}
