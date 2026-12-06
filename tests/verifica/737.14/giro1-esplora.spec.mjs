// #737.14 giro 1: le richieste della pagina per la sua finestra, provate fuori dai casi delle prove del lavoro.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { id: t.id, url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { id: t.id, url: t.url || '', titolo: '', attiva: false }; }
  });
});
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
const pulsante = (id, testo, js) => `<button id="${id}" style="width:200px;height:60px">${testo}</button><script>document.getElementById('${id}').onclick=function(){${js}}</script>`;
const testo = '<p id="testo" style="width:300px;height:60px">Il testo dell\'articolo.</p>';

async function dueVolte(app, page, atteso, { primo = '#a', secondo = '#a', dentro = page, tasto = false } = {}) {
  if (typeof primo === 'string') await dentro.click(primo);
  else await dentro.click(primo.selettore, { position: primo.position });
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === atteso)?.attiva, { timeout: 8000 }).toBe(true);
  const n = (await schede(app)).length;
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  if (tasto) { await dentro.focus(secondo); await page.keyboard.press('Enter'); } else await dentro.click(secondo);
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe(atteso);
  expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n);
}

test('esplora: «paga» con la scritta su un suo sfondo, prima sul bordo poi sulla scritta', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${testo}
    <div id="a" style="width:240px;height:60px;padding:20px;background:#c84;cursor:pointer"><span id="s" style="background:#fff;border-radius:4px;padding:4px">Paga ora</span></div>
    <script>var w=null;document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
  await dueVolte(app, page, 'PAGAMENTO', { primo: { selettore: '#a', position: { x: 5, y: 5 } }, secondo: '#s' });
});

test('esplora: pagamento su un altro sito, finestra vuota aperta col clic e portata al pagamento dopo la risposta', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${testo}
    <script>var w=null;function paga(){if(w&&!w.closed){w.focus();return;}w=window.open('');fetch(location.href).then(function(){w.location=${JSON.stringify(dest)};});}</script>${pulsante('a', 'Paga', 'paga()')}`));
  await dueVolte(app, page, 'PAGAMENTO');
});

test('esplora: pagamento su un altro sito aperto dopo la risposta del negozio, che al secondo clic registra di nuovo e lo riapre per nome', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${testo}
    <script>function paga(){fetch(location.href).then(function(){return new Promise(function(ok){setTimeout(ok,500)})}).then(function(){window.open(${JSON.stringify(dest)},'pagamento');});}</script>${pulsante('a', 'Paga', 'paga()')}`));
  await dueVolte(app, page, 'PAGAMENTO');
});

test('esplora: aiuto dello stesso sito, riportato davanti tre secondi dopo il clic', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>AIUTO</title>');
  const page = await openTab(testServer.html(`<title>ELENCO</title>${testo}
    <script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},3000);return;}w=window.open(${JSON.stringify(dest)});}</script>${pulsante('a', 'Aiuto', 'apri()')}`));
  await dueVolte(app, page, 'AIUTO');
});

test('esplora: riquadro del sito del pagamento che riporta davanti la sua finestra dopo una risposta', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const riquadro = testServer.html(`<script>var w=null;function paga(){if(w&&!w.closed){fetch(location.href).then(function(){w.focus()});return;}w=window.open(${JSON.stringify(dest)},'pagamento');}</script>${pulsante('a', 'Paga', 'paga()')}`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><iframe src="${riquadro}" width="300" height="120"></iframe>${testo}`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  const fr = page.frames().find((f) => f.url() === riquadro);
  await dueVolte(app, page, 'PAGAMENTO', { dentro: fr });
});

test('esplora: riquadro dello stesso sito della pagina che riporta davanti l\'aiuto dopo una risposta', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>AIUTO</title>');
  const riquadro = testServer.html(`<script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},500);return;}w=window.open(${JSON.stringify(dest)});}</script>${pulsante('a', 'Aiuto', 'apri()')}`);
  const page = await openTab(testServer.html(`<title>ELENCO</title><iframe src="${riquadro}" width="300" height="120"></iframe>${testo}`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  const fr = page.frames().find((f) => f.url() === riquadro);
  await dueVolte(app, page, 'AIUTO', { dentro: fr });
});

test('esplora: «paga» premuto la seconda volta con Invio dalla tastiera', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${testo}
    <script>var w=null;function paga(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');}</script>${pulsante('a', 'Paga', 'paga()')}`));
  await dueVolte(app, page, 'PAGAMENTO', { tasto: true });
});
