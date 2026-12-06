// #737.14 giro 1, rilievo 1: «paga» fatto di un riquadro con dentro la scritta su un suo sfondo (un'etichetta, un prezzo):
// il secondo clic su un pezzo diverso dal primo deve riportare davanti la finestra del pagamento.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { url: '', titolo: '', attiva: false }; }
  });
});
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);

async function negozio(app, openTab, testServer, primo, secondo) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><p id="testo" style="width:300px;height:60px">Il testo.</p>
    <div id="a" style="width:240px;height:60px;padding:20px;background:#c84;cursor:pointer"><span id="s" style="background:#fff;border-radius:4px;padding:4px">Paga ora</span></div>
    <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  await page.click(primo.sel, primo.position ? { position: primo.position } : {});
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  const n = (await schede(app)).length;
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click(secondo.sel, secondo.position ? { position: secondo.position } : {});
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('PAGAMENTO');
  expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n);
}

test('r1 premuto prima sul bordo colorato e poi sull\'etichetta, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await negozio(app, openTab, testServer, { sel: '#a', position: { x: 5, y: 5 } }, { sel: '#s' });
});

test('r1 premuto prima sull\'etichetta e poi sul bordo colorato, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await negozio(app, openTab, testServer, { sel: '#s' }, { sel: '#a', position: { x: 5, y: 5 } });
});
