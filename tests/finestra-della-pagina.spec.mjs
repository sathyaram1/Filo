// La finestra che una pagina apre col clic resta sua, come in un browser: la riempie, la porta altrove, la chiude, le
// risponde. Diventa una scheda di Filo con le stesse difese delle altre. Regola: setWindowOpenHandler in src/main/tabs.js.

import { test, expect } from './fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { id: t.id, url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { id: t.id, url: t.url || '', titolo: '', attiva: false }; }
  });
});
const nellaScheda = (app, titolo, js) => app.evaluate(({ BrowserWindow }, [ti, codice]) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => { try { return x.view.webContents.getTitle() === ti; } catch (_) { return false; } });
  return t ? t.view.webContents.executeJavaScript(codice, false) : null;
}, [titolo, js]);
const pulsante = (id, testo, js) => `<button id="${id}" style="width:200px;height:60px">${testo}</button><script>document.getElementById('${id}').onclick=function(){${js}}</script>`;

test('«Stampa ricevuta»: la finestra vuota che la pagina apre col clic e riempie è una scheda con la ricevuta', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(pulsante('b', 'Stampa ricevuta',
    "var w=window.open('');w.document.write('<title>RICEVUTA</title><h1>Ricevuta</h1>');w.document.close();")));
  const prima = (await schede(app)).length;
  await page.click('#b');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'RICEVUTA')?.attiva, { timeout: 8000 }).toBe(true);
  expect((await schede(app)).length, 'una scheda sola, quella della ricevuta').toBe(prima + 1);
  expect(await nellaScheda(app, 'RICEVUTA', 'document.querySelector("h1").textContent')).toBe('Ricevuta');
});

test('la finestra aperta col clic e portata dopo una risposta all\'indirizzo giusto arriva lì, senza schede bianche', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>REPORT</title>');
  const page = await openTab(testServer.html(pulsante('b', 'Apri il report', `var w=window.open('');setTimeout(function(){w.location=${JSON.stringify(dest)}},800)`)));
  const prima = (await schede(app)).length;
  await page.click('#b');
  await expect.poll(async () => (await schede(app)).some((s) => s.url === dest), { timeout: 8000 }).toBe(true);
  expect((await schede(app)).length).toBe(prima + 1);
});

test('la pagina chiude la finestra che ha aperto, e la sua scheda se ne va', async ({ app, openTab, testServer }) => {
  const aperta = testServer.html('<title>APERTA</title>');
  const page = await openTab(testServer.html(`${pulsante('a', 'Apri', `window.__w=window.open(${JSON.stringify(aperta)})`)}${pulsante('c', 'Chiudi', 'window.__w.close()')}`));
  const prima = (await schede(app)).length;
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'APERTA'), { timeout: 8000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === u).id);
  }, page.url());
  await page.click('#c');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'APERTA'), { timeout: 8000 }).toBe(false);
  expect((await schede(app)).length).toBe(prima);
  expect(await page.evaluate(() => window.__w.closed)).toBe(true);
});

test('la finestra aperta col clic risponde alla pagina che l\'ha aperta', async ({ app, openTab, testServer }) => {
  const aperta = testServer.html('<title>PAGAMENTO</title><script>opener.postMessage("pagato","*")</script>');
  const page = await openTab(testServer.html(`${pulsante('b', 'Paga', `window.open(${JSON.stringify(aperta)})`)}
    <script>window.__esito='';addEventListener('message',function(e){window.__esito=e.data})</script>`));
  await page.click('#b');
  await expect.poll(() => page.evaluate(() => window.__esito), { timeout: 8000 }).toBe('pagato');
});

test('nella finestra tenuta dalla pagina Filo c\'è: da sola non apre schede, col clic sì', async ({ app, openTab, testServer }) => {
  const ad = testServer.html('<title>AD</title>');
  const dalClic = testServer.html('<title>DAL CLIC</title>');
  const aperta = testServer.html(`<title>FIGLIA</title>${pulsante('x', 'apri', `window.open(${JSON.stringify(dalClic)})`)}
    <script>setTimeout(function(){window.open(${JSON.stringify(ad)})},800)</script>`);
  const page = await openTab(testServer.html(pulsante('b', 'Apri', `window.open(${JSON.stringify(aperta)})`)));
  await page.click('#b');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'FIGLIA'), { timeout: 8000 }).toBe(true);
  await expect.poll(() => nellaScheda(app, 'FIGLIA', 'document.documentElement.dataset.filoReady || ""'), { timeout: 8000 }).toBe('1');
  await page.waitForTimeout(1500);
  expect((await schede(app)).some((s) => s.url === ad), 'da sola non apre').toBe(false);

  const figlia = app.windows().find((w) => { try { return w.url() === aperta; } catch (_) { return false; } });
  await figlia.click('#x');
  await expect.poll(async () => (await schede(app)).some((s) => s.url === dalClic), { timeout: 8000 }).toBe(true);
});

const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);

// Come nei browser la finestra chiesta di nuovo per nome dal clic torna davanti, coi collegamenti e con window.open (#737.8).
for (const [forma, apri] of [
  ['un collegamento con target="_new"', (id, dest) => `<a id="${id}" href="${dest}" target="_new" style="display:block;width:200px;height:60px">vai</a>`],
  ['window.open con lo stesso nome', (id, dest) => pulsante(id, 'aiuto', `window.open(${JSON.stringify(dest)},'aiuto')`)],
  ['un modulo con target="_new"', (id, dest) => `<form action="${dest}" target="_new"><button id="${id}" style="width:200px;height:60px">cerca</button></form>`],
]) {
  test(`la finestra chiesta di nuovo per nome da ${forma} torna davanti con la seconda pagina`, async ({ app, openTab, testServer }) => {
    const prima = testServer.html('<title>PRIMA DEST</title>');
    const seconda = testServer.html('<title>SECONDA DEST</title>');
    const page = await openTab(testServer.html(`<title>ELENCO</title>${apri('a', prima)}${apri('b', seconda)}`));
    const n = (await schede(app)).length;
    await page.click('#a');
    await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PRIMA DEST')?.attiva, { timeout: 8000 }).toBe(true);
    await davanti(app, page.url());
    await page.click('#b');
    await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'SECONDA DEST')?.attiva, { timeout: 8000 }).toBe(true);
    expect((await schede(app)).length, 'la stessa scheda di prima, riempita con la seconda pagina').toBe(n + 1);
  });
}

test('anche dal riquadro di un altro sito la finestra chiesta per nome col clic torna davanti', async ({ app, openTab, testServer }) => {
  const prima = testServer.html('<title>PRIMA DEST</title>');
  const seconda = testServer.html('<title>SECONDA DEST</title>');
  const link = (id, dest) => `<a id="${id}" href="${dest}" target="_new" style="display:block;width:200px;height:40px">vai</a>`;
  const riquadro = testServer.html(`${link('a', prima)}${link('b', seconda)}`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>ELENCO</title><iframe src="${riquadro}" width="300" height="120"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  const fr = () => page.frames().find((f) => f.url() === riquadro);
  await fr().click('#a');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PRIMA DEST')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await fr().click('#b');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'SECONDA DEST')?.attiva, { timeout: 8000 }).toBe(true);
});

test('Ctrl+clic su un collegamento che apre per nome apre dietro, e la pagina che si legge resta davanti', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>DIETRO</title>');
  const page = await openTab(testServer.html(`<title>ELENCO</title><a id="a" href="${dest}" target="_new" style="display:block;width:200px;height:60px">vai</a>`));
  await page.click('#a', { modifiers: ['Control'] });
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'DIETRO'), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(800);
  expect((await schede(app)).find((s) => s.titolo === 'ELENCO')?.attiva).toBe(true);
});

// Anche quando la richiesta non carica una pagina nuova: un'ancora della stessa pagina, l'anteprima riscritta, il focus.
for (const [forma, pagina, attesa] of [
  ['un collegamento a un\'altra ancora della stessa pagina', (aiuto) => `<a id="a" href="${aiuto}#uno" target="aiuto" style="display:block;width:200px;height:40px">uno</a>
    <a id="b" href="${aiuto}#due" target="aiuto" style="display:block;width:200px;height:40px">due</a>`, 'AIUTO'],
  ['l\'anteprima riscritta dalla pagina', () => `<script>function scrivi(t){var w=window.open('','anteprima');w.document.open();w.document.write('<title>'+t+'</title>');w.document.close();}</script>
    ${pulsante('a', 'prima', "scrivi('ANTEPRIMA')")}${pulsante('b', 'seconda', "scrivi('ANTEPRIMA 2')")}`, 'ANTEPRIMA 2'],
  ['«se è già aperta riportala davanti»', (aiuto) => `<script>var w=null;function apri(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(aiuto)},'aiuto');}</script>
    ${pulsante('a', 'aiuto', 'apri()')}${pulsante('b', 'aiuto di nuovo', 'apri()')}`, 'AIUTO'],
]) {
  test(`la finestra chiesta di nuovo per nome con ${forma} torna davanti`, async ({ app, openTab, testServer }) => {
    const aiuto = testServer.html('<title>AIUTO</title><h1 id="uno">uno</h1><div style="height:3000px"></div><h1 id="due">due</h1>');
    const page = await openTab(testServer.html(`<title>ELENCO</title>${pagina(aiuto)}`));
    const n = (await schede(app)).length;
    await page.click('#a');
    await expect.poll(async () => (await schede(app)).find((s) => s.attiva)?.titolo, { timeout: 8000 }).not.toBe('ELENCO');
    await davanti(app, page.url());
    await page.waitForTimeout(300);
    await page.click('#b');
    await expect.poll(async () => (await schede(app)).find((s) => s.attiva)?.titolo, { timeout: 8000 }).toBe(attesa);
    expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n + 1);
  });
}

// Col blocco spento la finestra nuova non spende il clic: lì conta che la finestra nata da quel clic resti dove l'ha messa.
for (const blocco of [true, false]) {
  test(`Ctrl+clic su un pulsante che apre una finestra per nome la apre dietro, anche se la pagina la riporta davanti (blocco popup ${blocco ? 'acceso' : 'spento'})`, async ({ app, openTab, testServer }) => {
    await app.evaluate(({ BrowserWindow }, b) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.security.blockPopups = b; }, blocco);
    const dest = testServer.html('<title>DIETRO</title>');
    const page = await openTab(testServer.html(`<title>ELENCO</title>${pulsante('a', 'apri', `var w=window.open(${JSON.stringify(dest)},'aiuto');setTimeout(function(){w.focus()},300)`)}`));
    await page.click('#a', { modifiers: ['Control'] });
    await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'DIETRO'), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(1000);
    expect((await schede(app)).find((s) => s.titolo === 'ELENCO')?.attiva).toBe(true);
  });
}

test('la finestra con nome che la pagina riempie da sola, senza clic, resta dietro', async ({ app, openTab, testServer }) => {
  const prima = testServer.html('<title>PRIMA DEST</title>');
  const seconda = testServer.html('<title>SECONDA DEST</title>');
  const page = await openTab(testServer.html(`<title>ELENCO</title>${pulsante('a', 'apri', `window.open(${JSON.stringify(prima)},'aiuto')`)}`));
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PRIMA DEST')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(5500);
  await page.evaluate((u) => { window.open(u, 'aiuto'); }, seconda);
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'SECONDA DEST'), { timeout: 8000 }).toBe(true);
  expect((await schede(app)).find((s) => s.titolo === 'ELENCO')?.attiva, 'senza un clic la pagina che si legge resta davanti').toBe(true);
});

// #737.13 — conta la richiesta della pagina che tiene la finestra, di qualunque sito sia la finestra, mai quella che la
// finestra fa per sé. Il focus di una finestra di un altro sito non si vede: lì vale il pulsante che l'ha aperta.
const classico = (dest, nome = 'pagamento') => `<script>var w=null;function paga(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'${nome}');}</script>`;
const testo = '<p id="testo" style="width:300px;height:60px">Il testo dell\'articolo che si sta leggendo.</p>';

for (const [forma, pagina] of [
  ['il pagamento su un altro sito', (dest) => `${classico(dest)}${pulsante('a', 'Paga', 'paga()')}`],
  ['l\'aiuto su un altro sito aperto senza nome', (dest) => `<script>var w=null;function aiuto(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)});}</script>${pulsante('a', 'Aiuto', 'aiuto()')}`],
]) {
  test(`«paga» premuto di nuovo riporta davanti ${forma}, e il resto della pagina no`, async ({ app, openTab, testServer }) => {
    const dest = testServer.html('<title>PAGAMENTO</title><h1>Paga qui</h1>', { pubblico: true });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title>${pagina(dest)}${testo}`));
    const n = (await schede(app)).length;
    await page.click('#a');
    await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
    await davanti(app, page.url());
    await page.waitForTimeout(300);
    await page.click('#testo');
    await page.waitForTimeout(1000);
    expect((await schede(app)).find((s) => s.attiva)?.titolo, 'il clic sul testo resta sulla pagina').toBe('NEGOZIO');
    await page.click('#a');
    await expect.poll(async () => (await schede(app)).find((s) => s.attiva)?.titolo, { timeout: 8000 }).toBe('PAGAMENTO');
    expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n + 1);
  });
}

test('il pulsante che chiude la finestra di un altro sito la chiude, e la pagina resta davanti', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>CHAT</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><script>var w=null;function chat(){if(w&&!w.closed)w.close();else w=window.open(${JSON.stringify(dest)},'chat');}</script>${pulsante('a', 'Chat', 'chat()')}`));
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'CHAT'), { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(300);
  await page.click('#a');
  await expect.poll(() => page.evaluate(() => w.closed), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(1000);
  expect((await schede(app)).find((s) => s.attiva)?.titolo).toBe('NEGOZIO');
});

// #2659 — la finestra di un altro sito vive in un altro processo: chiusa dalla pagina, la sua scheda se ne va lo stesso.
test('la pagina chiude la finestra di un altro sito che ha aperto, e la sua scheda se ne va', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>CHAT</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${pulsante('a', 'Apri', `window.__w=window.open(${JSON.stringify(dest)},'chat')`)}${pulsante('c', 'Chiudi', 'window.__w.close()')}`));
  const prima = (await schede(app)).length;
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'CHAT'), { timeout: 8000 }).toBe(true);
  expect((await schede(app)).length).toBe(prima + 1);
  await davanti(app, page.url());
  await page.click('#c');
  await expect.poll(() => page.evaluate(() => window.__w.closed), { timeout: 8000 }).toBe(true);
  await expect.poll(async () => (await schede(app)).length, { timeout: 8000 }).toBe(prima);
  const vive = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.every((t) => !t.view.webContents.isDestroyed()));
  expect(vive, 'nessuna scheda col contenuto distrutto').toBe(true);
  expect((await schede(app)).find((s) => s.attiva)?.titolo).toBe('NEGOZIO');
});

test('la finestra della pagina che si porta davanti da sola resta dietro quando clicchi sulla pagina', async ({ app, openTab, testServer }) => {
  // Chiede il primo piano di continuo, e finge anche le richieste che Filo ascolta, verso sé e verso la pagina.
  const chat = testServer.html(`<title>CHAT</title><script>setInterval(function(){
    window.focus();
    try { window.dispatchEvent(new Event('filo:finestra-davanti')); } catch (e) {}
    try { opener.dispatchEvent(new CustomEvent('filo:finestra-focus', { detail: JSON.stringify({ nome: '', url: location.href }) })); } catch (e) {}
  }, 100)</script>`);
  const page = await openTab(testServer.html(`<title>ARTICOLO</title>${pulsante('a', 'Chat', `window.open(${JSON.stringify(chat)})`)}${testo}`));
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'CHAT')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(300);
  await page.click('#testo');
  await page.waitForTimeout(2000);
  expect((await schede(app)).find((s) => s.attiva)?.titolo, 'il clic sul testo dell\'articolo resta sull\'articolo').toBe('ARTICOLO');
});

// #737.14 — come nei browser la richiesta della pagina vale per qualche secondo dopo il clic, non solo durante.
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
async function dueVolte(app, page, atteso, { primo = '#a', secondo = '#a', dentro = page } = {}) {
  const premi = (dove) => (typeof dove === 'string' ? dentro.click(dove) : dentro.click(dove.selettore, { position: dove.position }));
  await premi(primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === atteso)?.attiva, { timeout: 8000 }).toBe(true);
  const n = (await schede(app)).length;
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(secondo);
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe(atteso);
  expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n);
}

async function apriDueVolte(app, openTab, testServer, pagina, pubblico) {
  const dest = testServer.html('<title>AIUTO</title>', { pubblico });
  const page = await openTab(testServer.html(`<title>ELENCO</title>${pagina(dest)}${pulsante('a', 'Aiuto', 'apri()')}${testo}`));
  await dueVolte(app, page, 'AIUTO');
}

test('l\'aiuto dello stesso sito, riportato davanti un attimo dopo il clic, torna davanti al secondo clic', async ({ app, openTab, testServer }) => {
  await apriDueVolte(app, openTab, testServer, (dest) => `<script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},100);return;}w=window.open(${JSON.stringify(dest)},'aiuto');}</script>`, false);
});

test('l\'aiuto dello stesso sito aperto senza nome, riportato davanti dopo la risposta del sito, torna davanti al secondo clic', async ({ app, openTab, testServer }) => {
  await apriDueVolte(app, openTab, testServer, (dest) => `<script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},1200);return;}w=window.open(${JSON.stringify(dest)});}</script>`, false);
});

test('il pagamento su un altro sito aperto un attimo dopo il clic torna davanti al secondo clic', async ({ app, openTab, testServer }) => {
  await apriDueVolte(app, openTab, testServer, (dest) => `<script>var w=null;function apri(){if(w&&!w.closed){w.focus();return;}setTimeout(function(){w=window.open(${JSON.stringify(dest)},'pagamento')},300);}</script>`, true);
});

test('la pagina che riporta davanti la sua finestra parecchi secondi dopo il clic la lascia dietro', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>AIUTO</title>');
  const page = await openTab(testServer.html(`<title>ELENCO</title><script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},6000);return;}w=window.open(${JSON.stringify(dest)},'aiuto');}</script>${pulsante('a', 'Aiuto', 'apri()')}`));
  await page.click('#a');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'AIUTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click('#a');
  await page.waitForTimeout(7000);
  expect(await attiva(app), 'oltre i secondi del clic la richiesta non è più dell\'utente').toBe('ELENCO');
});

// Il pulsante fatto di un riquadro con la scritta dentro, e quello che il sito ridisegna dopo il clic.
async function riquadroConScritta(app, openTab, testServer, ridisegna) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="box"></div>${testo}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#c84"><span id="s">Paga ora</span></div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  await dueVolte(app, page, 'PAGAMENTO', { primo: { selettore: '#a', position: { x: 5, y: 5 } }, secondo: '#s' });
}

test('«paga» fatto di un riquadro con la scritta, premuto prima sul bordo e poi sulla scritta, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await riquadroConScritta(app, openTab, testServer, false);
});

test('«paga» fatto di un riquadro con la scritta, ridisegnato dal sito dopo il primo clic, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await riquadroConScritta(app, openTab, testServer, true);
});

// #737.15 — la scritta su un'etichetta con un suo sfondo e il bordo arancione attorno sono un pulsante solo.
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
async function conEtichetta(app, openTab, testServer, { primo, secondo, ridisegna = false }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="box"></div>${testo}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  await dueVolte(app, page, 'PAGAMENTO', { primo, secondo });
}

test('«paga» con la scritta su un\'etichetta bianca, premuto prima sul bordo e poi sull\'etichetta, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await conEtichetta(app, openTab, testServer, { primo: bordo, secondo: '#s' });
});

test('«paga» con la scritta su un\'etichetta bianca, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await conEtichetta(app, openTab, testServer, { primo: '#s', secondo: bordo });
});

test('«paga» con la scritta su un\'etichetta bianca, ridisegnato dal sito dopo il clic sull\'etichetta, riporta davanti il pagamento premuto sul bordo', async ({ app, openTab, testServer }) => {
  await conEtichetta(app, openTab, testServer, { primo: '#s', secondo: bordo, ridisegna: true });
});

// Fuori da «paga» il clic non è «paga»: la pagina, il carrello e il riepilogo col suo sfondo lo contengono soltanto.
async function fuoriDaPaga(app, openTab, testServer, { ridisegna = false, dove, primo = bordo, pagina = false }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const paga = `if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}`;
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="carrello" style="padding:40px">
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p><div id="box"></div></div>
    <p style="width:300px">Il riepilogo dell'ordine.</p></div>
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>';
      ${pagina ? '}document.addEventListener(\'click\',function(e){if(e.target.closest(\'#a\')){' + paga + '}});' : `document.getElementById('a').addEventListener('click',function(){${paga}});}`}disegna();</script>`));
  await page.click(primo.selettore || primo, { position: primo.position });
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  if (dove === 'vuoto') {
    const p = await page.evaluate(() => ({ x: window.innerWidth - 20, y: window.innerHeight - 20 }));
    expect(['html', 'body'], 'il punto è il vuoto della pagina').toContain(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).localName, p));
    await page.mouse.click(p.x, p.y);
  } else await page.click(dove, { position: { x: 5, y: 5 } });
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il clic fuori da «paga» resta sul negozio').toBe('NEGOZIO');
}

// #737.16 — ridisegnato dopo il clic sull'etichetta, il riepilogo col suo sfondo che contiene «paga» resta un contenitore,
// sia che il sito ascolti il clic sul pulsante sia che lo ascolti sull'intera pagina.
test('«paga» ridisegnato dopo il clic sull\'etichetta: un clic sul totale del riepilogo lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  await fuoriDaPaga(app, openTab, testServer, { ridisegna: true, primo: '#s', dove: '#totale' });
});

test('«paga» ridisegnato dopo il clic sull\'etichetta: un clic sul margine del riepilogo lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  await fuoriDaPaga(app, openTab, testServer, { ridisegna: true, primo: '#s', dove: '#riepilogo' });
});

test('«paga» ridisegnato dopo il clic sull\'etichetta, col clic ascoltato dalla pagina: un clic sul totale del riepilogo lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  await fuoriDaPaga(app, openTab, testServer, { ridisegna: true, primo: '#s', dove: '#totale', pagina: true });
});

test('«paga» ridisegnato dopo il clic sull\'etichetta, col clic ascoltato dalla pagina: un clic sul margine del riepilogo lascia dietro il pagamento', async ({ app, openTab, testServer }) => {
  await fuoriDaPaga(app, openTab, testServer, { ridisegna: true, primo: '#s', dove: '#riepilogo', pagina: true });
});

for (const [cosa, dove] of [['sul vuoto della pagina', 'vuoto'], ['sul margine del carrello', '#carrello'], ['sul totale del riepilogo col suo sfondo', '#totale'], ['sul margine del riepilogo', '#riepilogo']]) {
  test(`dopo il pagamento aperto da «paga» con l'etichetta, un clic ${cosa} lo lascia dietro`, async ({ app, openTab, testServer }) => {
    await fuoriDaPaga(app, openTab, testServer, { dove });
  });
}

test('dopo il pagamento aperto da «paga» ridisegnato dal sito, un clic sul vuoto della pagina lo lascia dietro', async ({ app, openTab, testServer }) => {
  await fuoriDaPaga(app, openTab, testServer, { ridisegna: true, dove: 'vuoto' });
});

test('un pulsante vero dentro il riquadro di «paga», che non paga, lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${classico(dest)}
    <div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c">Paga ora <button id="x">Togli il buono</button></div>
    <script>document.getElementById('a').addEventListener('click', paga);document.getElementById('x').addEventListener('click', function (e) { e.stopPropagation(); });</script>`));
  await page.click('#a', { position: { x: 5, y: 5 } });
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click('#x');
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il pulsante dentro fa la sua cosa, non è «paga»').toBe('NEGOZIO');
});

// La scritta sull'arancione e il prezzo su fondo bianco: il prezzo è un pezzo di «paga», non un pulsante suo.
async function conPrezzo(app, openTab, testServer, { primo, secondo, ridisegna = false }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="box"></div>${testo}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;color:#fff">Paga ora <span id="s" style="background:#fff;color:#333;padding:6px 12px">39,90 €</span></div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();</script>`));
  await dueVolte(app, page, 'PAGAMENTO', { primo, secondo });
}

test('«paga» col prezzo su fondo bianco, premuto prima sul bordo e poi sul prezzo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await conPrezzo(app, openTab, testServer, { primo: bordo, secondo: '#s' });
});

test('«paga» col prezzo su fondo bianco, premuto prima sul prezzo e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await conPrezzo(app, openTab, testServer, { primo: '#s', secondo: bordo });
});

test('«paga» col prezzo su fondo bianco, ridisegnato dal sito dopo il clic sul prezzo, riporta davanti il pagamento premuto sul bordo', async ({ app, openTab, testServer }) => {
  await conPrezzo(app, openTab, testServer, { primo: '#s', secondo: bordo, ridisegna: true });
});

// La barra col suo sfondo che contiene soltanto «paga», e il pulsante vero accanto all'etichetta: nessuno dei due è «paga».
async function dopoPaga(app, openTab, testServer, { ridisegna = false, dentro = '', poi }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><div id="barra" style="width:400px;padding:30px;background:#f3ece4"><div id="box"></div></div>
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML='<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span>${dentro}</div>';
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');${ridisegna ? 'setTimeout(disegna,50);' : ''}});
      var x=document.getElementById('x');if(x)x.addEventListener('click',function(e){e.stopPropagation();});}disegna();</script>`));
  await page.click('#a', { position: { x: 5, y: 5 } });
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click(poi.selettore, { position: poi.position });
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il clic fuori da «paga» resta sul negozio').toBe('NEGOZIO');
}

test('dopo il pagamento aperto da «paga», un clic sul margine della barra che contiene soltanto «paga» lo lascia dietro', async ({ app, openTab, testServer }) => {
  await dopoPaga(app, openTab, testServer, { poi: { selettore: '#barra', position: { x: 5, y: 5 } } });
});

for (const ridisegna of [false, true]) {
  test(`un pulsante vero accanto all'etichetta di «paga»${ridisegna ? ', ridisegnato dal sito,' : ''} lascia il pagamento dietro`, async ({ app, openTab, testServer }) => {
    await dopoPaga(app, openTab, testServer, { ridisegna, dentro: ' <button id="x">Togli il buono</button>', poi: { selettore: '#x' } });
  });
}

// #737.16 — ridisegnato dopo il clic sul bordo, l'etichetta e il prezzo dentro restano «paga».
test('«paga» con la scritta su un\'etichetta bianca, ridisegnato dal sito dopo il clic sul bordo, riporta davanti il pagamento premuto sull\'etichetta', async ({ app, openTab, testServer }) => {
  await conEtichetta(app, openTab, testServer, { primo: bordo, secondo: '#s', ridisegna: true });
});

test('«paga» col prezzo su fondo bianco, ridisegnato dal sito dopo il clic sul bordo, riporta davanti il pagamento premuto sul prezzo', async ({ app, openTab, testServer }) => {
  await conPrezzo(app, openTab, testServer, { primo: bordo, secondo: '#s', ridisegna: true });
});

// #737.16 — dov'è «paga» lo dice l'elemento a cui il sito lega il clic, non come impagina l'etichetta o il pulsante.
// `ritardo`: il negozio apre il pagamento un attimo dopo il clic, prima registra l'ordine (#737.17).
async function legatoAlPulsante(app, openTab, testServer, { pulsante, barra = false, ridisegna = false, ritardo = 0, poi = '' }) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const box = barra ? '<div id="barra" style="width:400px;padding:30px;background:#f3ece4;text-align:center"><div id="box"></div></div>' : '<div id="box"></div>';
  const apri = `w=window.open(${JSON.stringify(dest)},'pagamento')`;
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${box}${testo}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML=${JSON.stringify(pulsante)};
      document.getElementById('a').addEventListener('click',function(){if(w&&!w.closed)w.focus();else ${ritardo ? `setTimeout(function(){${apri}},${ritardo})` : apri};${ridisegna ? 'setTimeout(disegna,50);' : ''}});}disegna();${poi}</script>`));
  return page;
}

const etichetta = (stileRiquadro, stileEtichetta) => `<div id="a" style="padding:20px;background:#e8711c;${stileRiquadro}"><span id="s" style="background:#fff;padding:6px 12px;${stileEtichetta}">Paga ora</span></div>`;
const filaCentrata = etichetta('width:240px;height:60px;display:flex;align-items:center;justify-content:center', '');
const aBlocco = etichetta('width:240px;height:60px', 'display:block');
async function etichettaPoiBordo(app, openTab, testServer, opzioni) {
  const page = await legatoAlPulsante(app, openTab, testServer, opzioni);
  await dueVolte(app, page, 'PAGAMENTO', { primo: '#s', secondo: bordo });
}

test('«paga» con l\'etichetta bianca in una fila centrata, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: filaCentrata });
});

test('«paga» con l\'etichetta bianca in una fila centrata, ridisegnato dal sito, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: filaCentrata, ridisegna: true });
});

test('«paga» con l\'etichetta bianca scritta come un blocco, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: aBlocco });
});

test('«paga» con l\'etichetta bianca scritta come un blocco, ridisegnato dal sito, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: aBlocco, ridisegna: true });
});

// Aperto il pagamento col clic su `primo`, si torna al negozio e un clic su `poi` lo deve lasciare dietro.
async function restaDietro(app, page, primo, poi) {
  const premi = (dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));
  await premi(primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await premi(poi);
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il clic fuori da «paga» resta sul negozio').toBe('NEGOZIO');
}

async function bordoPoiBarra(app, openTab, testServer, opzioni = {}) {
  const page = await legatoAlPulsante(app, openTab, testServer, { pulsante: etichetta('display:inline-block', ''), barra: true, ...opzioni });
  await restaDietro(app, page, bordo, { selettore: '#barra', position: { x: 5, y: 5 } });
}

test('dopo il pagamento aperto da «paga» impaginato in riga, un clic sul margine della barra che lo contiene soltanto lo lascia dietro', async ({ app, openTab, testServer }) => {
  await bordoPoiBarra(app, openTab, testServer);
});

test('dopo il pagamento aperto da «paga» impaginato in riga e ridisegnato dal sito, un clic sul margine della barra che lo contiene soltanto lo lascia dietro', async ({ app, openTab, testServer }) => {
  await bordoPoiBarra(app, openTab, testServer, { ridisegna: true });
});

// #737.17 — aperto un attimo dopo il clic, «paga» lo dice ancora chi ascolta il clic, ricordato durante il clic.
test('«paga» con l\'etichetta bianca in una fila centrata, aperto un attimo dopo il clic, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: filaCentrata, ritardo: 300 });
});

test('dopo il pagamento aperto un attimo dopo il clic da «paga» impaginato in riga, un clic sul margine della barra che lo contiene soltanto lo lascia dietro', async ({ app, openTab, testServer }) => {
  await bordoPoiBarra(app, openTab, testServer, { ritardo: 300 });
});

// Il lucchetto o il prezzo accanto all'etichetta sono pezzi di «paga», non un altro contenuto da smistare.
const lucchetto = '<svg width="16" height="16" viewBox="0 0 16 16" style="margin-left:6px"><rect x="3" y="7" width="10" height="8" fill="#fff"/></svg>';
const filaConAltro = (altro) => `<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;display:flex;align-items:center;justify-content:center"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span>${altro}</div>`;
for (const [cosa, altro] of [['un lucchetto', lucchetto], ['il prezzo', ' 39,90 €']]) {
  for (const ritardo of [0, 300]) {
    test(`«paga» con l'etichetta bianca in una fila centrata e accanto ${cosa}${ritardo ? ', aperto un attimo dopo il clic' : ''}, premuto prima sull'etichetta e poi sul bordo, riporta davanti il pagamento`, async ({ app, openTab, testServer }) => {
      await etichettaPoiBordo(app, openTab, testServer, { pulsante: filaConAltro(altro), ritardo });
    });
  }
}

test('col clic ascoltato dal riepilogo, «paga» con l\'etichetta bianca in una fila centrata, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await dueVolte(app, await riepilogoCheSmista(app, openTab, testServer, filaConAltro('')), 'PAGAMENTO', { primo: '#s', secondo: bordo });
});

// Un'etichetta che ascolta il clic per un suo effetto non prende il posto di «paga», anche col pagamento aperto dopo.
test('«paga» con l\'etichetta che ascolta il clic per sé, aperto un attimo dopo il clic, premuto prima sull\'etichetta e poi sul bordo, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await etichettaPoiBordo(app, openTab, testServer, { pulsante: filaCentrata, ritardo: 300, poi: 'document.getElementById(\'s\').addEventListener(\'click\',function(){this.dataset.n=(+this.dataset.n||0)+1;});' });
});

// #737.17 — il riepilogo che ascolta i clic e li smista lui contiene anche il totale: è un contenitore, non «paga».
async function riepilogoCheSmista(app, openTab, testServer, pulsante = etichetta('width:240px;height:60px', '')) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  return openTab(testServer.html(`<title>NEGOZIO</title>
    <div id="riepilogo" style="width:320px;padding:16px;background:#f3ece4"><p id="totale">Totale 39,90 euro</p>${pulsante}</div>${testo}
    <script>var w=null;document.getElementById('riepilogo').addEventListener('click',function(e){if(!e.target.closest('#a'))return;if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)},'pagamento');});</script>`));
}

test('col clic ascoltato dal riepilogo, dopo il pagamento aperto da «paga» un clic sul totale del riepilogo lo lascia dietro', async ({ app, openTab, testServer }) => {
  await restaDietro(app, await riepilogoCheSmista(app, openTab, testServer), bordo, '#totale');
});

test('col clic ascoltato dal riepilogo, dopo il pagamento aperto da «paga» un clic sul margine del riepilogo lo lascia dietro', async ({ app, openTab, testServer }) => {
  await restaDietro(app, await riepilogoCheSmista(app, openTab, testServer), bordo, { selettore: '#riepilogo', position: { x: 3, y: 3 } });
});

test('col clic ascoltato dal riepilogo, «paga» premuto prima sul bordo e poi sull\'etichetta riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await dueVolte(app, await riepilogoCheSmista(app, openTab, testServer), 'PAGAMENTO', { primo: bordo, secondo: '#s' });
});

// #737.17 — la «i» con la sua manina dentro «paga» mostra le commissioni e non paga, comunque il sito ascolti il clic.
const conInfo = (tag, stile = '') => `<${tag} id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;${stile}">Paga ora <span id="i" style="cursor:pointer;padding:2px 8px">i</span></${tag}>`;
const legatoAPaga = 'document.getElementById(\'a\').addEventListener(\'click\',paga);document.getElementById(\'i\').addEventListener(\'click\',function(e){e.stopPropagation();});';
async function infoDentroPaga(app, openTab, testServer, tag, ascolto, stile) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${classico(dest)}${conInfo(tag, stile)}${testo}<script>${ascolto}</script>`));
  await restaDietro(app, page, bordo, '#i');
}

// Quasi tutti i pulsanti fatti di riquadri hanno la manina, e la «i» la eredita: la dice il clic che tiene per sé.
test('la «i» dentro un «paga» con la manina, col clic legato al pulsante, lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  await infoDentroPaga(app, openTab, testServer, 'div', legatoAPaga, 'cursor:pointer');
});

test('la «i» con la manina dentro «paga», col clic legato al pulsante, lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  await infoDentroPaga(app, openTab, testServer, 'div', legatoAPaga);
});

test('la «i» con la manina dentro «paga», col clic legato a un pulsante vero, lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  await infoDentroPaga(app, openTab, testServer, 'button', legatoAPaga);
});

test('la «i» con la manina dentro «paga», col clic ascoltato dalla pagina, lascia il pagamento dietro', async ({ app, openTab, testServer }) => {
  await infoDentroPaga(app, openTab, testServer, 'div', 'document.addEventListener(\'click\',function(e){if(e.target.closest(\'#a\')&&!e.target.closest(\'#i\'))paga();});');
});

// Senza sfondo né bordo il pulsante lo dicono la manina del puntatore o il tasto Tab: icona e parola sono lo stesso.
const icona = '<svg id="i" width="24" height="24" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" fill="#555"/></svg>';
async function parolaConIcona(app, openTab, testServer, attributi) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>${classico(dest)}<span id="a" ${attributi}>${icona} <span id="s">paga</span></span>${testo}
    <script>document.getElementById('a').addEventListener('click', paga)</script>`));
  await dueVolte(app, page, 'PAGAMENTO', { primo: '#i', secondo: '#s' });
}

test('«paga» scritto come una parola con l\'icona, riconosciuto solo dalla manina, premuto sull\'icona e poi sulla parola riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await parolaConIcona(app, openTab, testServer, 'style="cursor:pointer"');
});

test('«paga» scritto come una parola con l\'icona, raggiungibile col tasto Tab, premuto sull\'icona e poi sulla parola riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  await parolaConIcona(app, openTab, testServer, 'tabindex="0"');
});

// Dentro un riquadro: il pagamento incorporato apre la finestra del suo sito, o quella di un altro.
async function dalRiquadro(app, openTab, testServer, suoSito) {
  const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: suoSito });
  const riquadro = testServer.html(`${classico(dest)}${pulsante('a', 'Paga', 'paga()')}`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><iframe src="${riquadro}" width="300" height="120"></iframe>${testo}`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  const fr = page.frames().find((f) => f.url() === riquadro);
  await dueVolte(app, page, 'PAGAMENTO', { dentro: fr });
}

test('il pulsante di un riquadro premuto di nuovo riporta davanti la finestra del sito del riquadro', async ({ app, openTab, testServer }) => {
  await dalRiquadro(app, openTab, testServer, true);
});

test('il pulsante di un riquadro premuto di nuovo riporta davanti la finestra di un altro sito', async ({ app, openTab, testServer }) => {
  await dalRiquadro(app, openTab, testServer, false);
});

test('il focus della pagina sembra quello di Chrome e non le manda messaggi', async ({ openTab, testServer }) => {
  const page = await openTab(testServer.html('<title>PAGINA</title><script>window.__msg=0;addEventListener("message",function(){window.__msg++});onmessage=function(){window.__msg++}</script>'));
  const r = await page.evaluate(async () => {
    window.focus(); focus(); window.focus.call(null);
    await new Promise((ok) => setTimeout(ok, 300));
    return [Function.prototype.toString.call(window.focus), window.focus.name, window.focus.length, Object.prototype.hasOwnProperty.call(window.focus, 'prototype'), window.__msg];
  });
  expect(r).toEqual(['function focus() { [native code] }', 'focus', 0, false, 0]);
});

test('il riquadro che chiede di continuo il primo piano per la sua finestra lo ottiene solo col clic su di lui', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>CHAT</title>', { pubblico: true });
  const riquadro = testServer.html(`${pulsante('a', 'Chat', `window.w=window.open(${JSON.stringify(dest)},'chat');setInterval(function(){window.w.focus()},200)`)}
    <p id="vuoto" style="width:200px;height:30px">.</p>`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><iframe src="${riquadro}" width="300" height="160"></iframe>${testo}`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  const fr = page.frames().find((f) => f.url() === riquadro);
  await fr.click('#a');
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'CHAT')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(5500);
  expect(await attiva(app), 'da solo il riquadro non la riporta davanti').toBe('NEGOZIO');
  await page.click('#testo');
  await page.waitForTimeout(1500);
  expect(await attiva(app), 'il clic sulla pagina non vale per il riquadro').toBe('NEGOZIO');
  await page.waitForTimeout(4000);
  await fr.click('#vuoto');
  await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('CHAT');
});

test('la pagina chiude la ricevuta che ha scritto, e Filo resta aperto', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(`${pulsante('b', 'Stampa', "window.__w=window.open('');window.__w.document.write('<title>RICEVUTA</title>');window.__w.document.close();")}${pulsante('c', 'Chiudi', 'window.__w.close()')}`));
  const prima = (await schede(app)).length;
  await page.click('#b');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'RICEVUTA'), { timeout: 8000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === u).id);
  }, page.url());
  await page.click('#c');
  await expect.poll(async () => (await schede(app)).length, { timeout: 8000 }).toBe(prima);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs && !w.isDestroyed()))).toBe(true);
});

// Electron farebbe di window.close() la chiusura della finestra di Filo, da qualunque pagina o riquadro.
test('window.close() di una pagina chiude al più la sua scheda, mai Filo', async ({ app, openTab, testServer }) => {
  const viva = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs && !w.isDestroyed()));
  const riquadro = testServer.html(pulsante('r', 'chiudi dal riquadro', 'window.close()'), { pubblico: true });
  const seconda = testServer.html(`<title>SECONDA</title>${pulsante('c', 'chiudi', 'window.close()')}`);
  const page = await openTab(testServer.html(`<title>PRIMA</title>${pulsante('c', 'chiudi', 'window.close()')}
    <a id="l" href="${seconda}">avanti</a><iframe src="${riquadro}" width="300" height="100"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url() === riquadro), { timeout: 8000 }).toBe(true);
  await page.frames().find((f) => f.url() === riquadro).click('#r');
  await page.waitForTimeout(800);
  expect(await viva(), 'un riquadro non chiude Filo').toBe(true);
  expect((await schede(app)).some((s) => s.titolo === 'PRIMA'), 'né la scheda').toBe(true);

  await page.click('#l');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'SECONDA'), { timeout: 8000 }).toBe(true);
  await page.click('#c');
  await page.waitForTimeout(800);
  expect(await viva()).toBe(true);
  expect((await schede(app)).some((s) => s.titolo === 'SECONDA'), 'con una storia la pagina non si chiude, come in un browser').toBe(true);

  const sola = await openTab(testServer.html(`<title>SOLA</title>${pulsante('c', 'chiudi', 'window.close()')}`));
  await sola.click('#c');
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'SOLA'), { timeout: 8000 }).toBe(false);
  expect(await viva(), 'alla prima pagina si chiude la scheda, non Filo').toBe(true);
});
