// La finestra che una pagina apre col clic resta sua, come in un browser: la riempie, la porta altrove, la chiude, le
// risponde. Diventa una scheda di Filo con le stesse difese delle altre. Regola: setWindowOpenHandler in src/main/tabs.js.

import { expect } from './fixtures/electron.mjs';
import { test } from './helpers/schedeGiudicate.mjs';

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
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
const aperta = (app, titolo) => expect.poll(async () => (await schede(app)).find((s) => s.titolo === titolo)?.attiva, { timeout: 8000, message: titolo }).toBe(true);
const testo = '<p id="testo" style="width:300px;height:60px">Il testo dell\'articolo che si sta leggendo.</p>';

// Le tabelle provano molte pagine nello stesso Filo: ogni riga chiude le sue schede, così i titoli non si confondono.
async function sgombera(app, restano) {
  await app.evaluate(({ BrowserWindow }, ids) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    for (const id of tm.tabs.map((t) => t.id).filter((i) => !ids.includes(i))) tm.closeTab(id);
  }, restano);
}

test('la pagina riempie la finestra aperta col clic, la porta altrove, ne riceve la risposta e la chiude; Filo resta aperto', async ({ app, openTab, testServer }) => {
  const report = testServer.html('<title>REPORT</title>');
  const paga = testServer.html('<title>PAGAMENTO</title><script>opener.postMessage("pagato","*")</script>');
  const page = await openTab(testServer.html(`<title>NEGOZIO</title>
    ${pulsante('a', 'Stampa ricevuta', "window.__w=window.open('');window.__w.document.write('<title>RICEVUTA</title><h1>Ricevuta</h1>');window.__w.document.close();")}
    ${pulsante('c', 'Chiudi', 'window.__w.close()')}
    ${pulsante('r', 'Apri il report', `var w=window.open('');setTimeout(function(){w.location=${JSON.stringify(report)}},800)`)}
    ${pulsante('p', 'Paga', `window.open(${JSON.stringify(paga)})`)}
    <script>window.__esito='';addEventListener('message',function(e){window.__esito=e.data})</script>`));
  const prima = (await schede(app)).length;
  await page.click('#a');
  await aperta(app, 'RICEVUTA');
  expect((await schede(app)).length, 'una scheda sola, quella della ricevuta').toBe(prima + 1);
  expect(await nellaScheda(app, 'RICEVUTA', 'document.querySelector("h1").textContent')).toBe('Ricevuta');
  await davanti(app, page.url());
  await page.click('#c');
  await expect.poll(async () => (await schede(app)).length, { timeout: 8000 }).toBe(prima);
  expect(await page.evaluate(() => window.__w.closed)).toBe(true);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs && !w.isDestroyed()))).toBe(true);

  await page.click('#r');
  await expect.poll(async () => (await schede(app)).some((s) => s.url === report), { timeout: 8000 }).toBe(true);
  expect((await schede(app)).length, 'nessuna scheda bianca').toBe(prima + 1);
  await davanti(app, page.url());
  await page.click('#p');
  await expect.poll(() => page.evaluate(() => window.__esito), { timeout: 8000 }).toBe('pagato');
});

test('nella finestra tenuta dalla pagina Filo c\'è: da sola non apre schede, col clic sì', async ({ app, openTab, testServer }) => {
  const ad = testServer.html('<title>AD</title>');
  const dalClic = testServer.html('<title>DAL CLIC</title>');
  const figliaUrl = testServer.html(`<title>FIGLIA</title>${pulsante('x', 'apri', `window.open(${JSON.stringify(dalClic)})`)}
    <script>setTimeout(function(){window.open(${JSON.stringify(ad)})},800)</script>`);
  const page = await openTab(testServer.html(pulsante('b', 'Apri', `window.open(${JSON.stringify(figliaUrl)})`)));
  await page.click('#b');
  await aperta(app, 'FIGLIA');
  await expect.poll(() => nellaScheda(app, 'FIGLIA', 'document.documentElement.dataset.filoReady || ""'), { timeout: 8000 }).toBe('1');
  await page.waitForTimeout(1500);
  expect((await schede(app)).some((s) => s.url === ad), 'da sola non apre').toBe(false);

  const figlia = app.windows().find((w) => { try { return w.url() === figliaUrl; } catch (_) { return false; } });
  await figlia.click('#x');
  await expect.poll(async () => (await schede(app)).some((s) => s.url === dalClic), { timeout: 8000 }).toBe(true);
});

// Come nei browser la finestra chiesta di nuovo per nome dal clic torna davanti (#737.8), anche quando la richiesta non
// carica una pagina nuova: un'ancora, l'anteprima riscritta, il focus.
test('la finestra chiesta di nuovo per nome col clic torna davanti, comunque la pagina la chieda', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const link = (id, dest, nome) => `<a id="${id}" href="${dest}" target="${nome}" style="display:block;width:200px;height:40px">vai</a>`;
  const modulo = (id, dest) => `<form action="${dest}" target="_new"><button id="${id}" style="width:200px;height:60px">cerca</button></form>`;
  const righe = {
    'un collegamento': (u, d) => [link('a', u, '_new') + link('b', d, '_new'), 'DUE'],
    'window.open': (u, d) => [pulsante('a', 'aiuto', `window.open(${JSON.stringify(u)},'aiuto')`) + pulsante('b', 'aiuto', `window.open(${JSON.stringify(d)},'aiuto')`), 'DUE'],
    'un modulo': (u, d) => [modulo('a', u) + modulo('b', d), 'DUE'],
    'un\'ancora della stessa pagina': (u) => [link('a', `${u}#uno`, 'aiuto') + link('b', `${u}#due`, 'aiuto'), 'UNO'],
    'l\'anteprima riscritta': () => [`<script>function scrivi(t){var w=window.open('','anteprima');w.document.open();w.document.write('<title>'+t+'</title>');w.document.close();}</script>
      ${pulsante('a', 'prima', "scrivi('UNO')")}${pulsante('b', 'seconda', "scrivi('DUE')")}`, 'DUE'],
    '«se è già aperta riportala davanti»': (u) => [`<script>var w=null;function apri(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(u)},'aiuto');}</script>
      ${pulsante('a', 'aiuto', 'apri()')}${pulsante('b', 'aiuto di nuovo', 'apri()')}`, 'UNO'],
  };
  const base = (await schede(app)).map((s) => s.id);
  for (const [forma, pagina] of Object.entries(righe)) {
    const [corpo, attesa] = pagina(testServer.html('<title>UNO</title><h1 id="uno">uno</h1><div style="height:3000px"></div><h1 id="due">due</h1>'), testServer.html('<title>DUE</title>'));
    const page = await openTab(testServer.html(`<title>ELENCO</title>${corpo}`));
    const n = (await schede(app)).length;
    await page.click('#a');
    await expect.poll(() => attiva(app), { timeout: 8000, message: forma }).toBe('UNO');
    await davanti(app, page.url());
    await page.waitForTimeout(300);
    await page.click('#b');
    await expect.poll(() => attiva(app), { timeout: 8000, message: forma }).toBe(attesa);
    expect((await schede(app)).length, `${forma}: la stessa scheda di prima`).toBe(n + 1);
    await sgombera(app, base);
  }
});

// Col blocco spento la finestra nuova non spende il clic: lì conta che la finestra nata da quel clic resti dove l'ha messa.
test('Ctrl+clic apre dietro la finestra chiesta per nome, e la pagina che si legge resta davanti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const dest = testServer.html('<title>DIETRO</title>');
  const daPulsante = pulsante('a', 'apri', `var w=window.open(${JSON.stringify(dest)},'aiuto');setTimeout(function(){w.focus()},300)`);
  const base = (await schede(app)).map((s) => s.id);
  for (const [forma, corpo, blocco] of [
    ['un collegamento', `<a id="a" href="${dest}" target="_new" style="display:block;width:200px;height:60px">vai</a>`, true],
    ['un pulsante, blocco popup acceso', daPulsante, true],
    ['un pulsante, blocco popup spento', daPulsante, false],
  ]) {
    await app.evaluate(({ BrowserWindow }, b) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.security.blockPopups = b; }, blocco);
    const page = await openTab(testServer.html(`<title>ELENCO</title>${corpo}`));
    await page.click('#a', { modifiers: ['Control'] });
    await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'DIETRO'), { timeout: 8000, message: forma }).toBe(true);
    await page.waitForTimeout(1000);
    expect(await attiva(app), forma).toBe('ELENCO');
    await sgombera(app, base);
  }
});

test('senza un clic, o parecchi secondi dopo, la pagina non porta davanti la sua finestra', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const uno = testServer.html('<title>UNO</title>');
  const due = testServer.html('<title>DUE</title>');
  const page = await openTab(testServer.html(`<title>ELENCO</title><script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},6000);return;}w=window.open(${JSON.stringify(uno)},'aiuto');}</script>${pulsante('a', 'Aiuto', 'apri()')}`));
  await page.click('#a');
  await aperta(app, 'UNO');
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  await page.click('#a');
  await page.waitForTimeout(7000);
  expect(await attiva(app), 'oltre i secondi del clic la richiesta non è più dell\'utente').toBe('ELENCO');
  await page.evaluate((u) => { window.open(u, 'aiuto'); }, due);
  await expect.poll(async () => (await schede(app)).some((s) => s.titolo === 'DUE'), { timeout: 8000 }).toBe(true);
  expect(await attiva(app), 'senza un clic la pagina che si legge resta davanti').toBe('ELENCO');
});

// #737.13 — conta la richiesta della pagina che tiene la finestra, di qualunque sito sia la finestra, mai quella che la
// finestra fa per sé. Il focus di una finestra di un altro sito non si vede: lì vale il pulsante che l'ha aperta.
const classico = (dest, nome = 'pagamento') => `<script>var w=null;function paga(){if(w&&!w.closed)w.focus();else w=window.open(${JSON.stringify(dest)}${nome ? `,'${nome}'` : ''});}</script>`;

test('«paga» premuto di nuovo riporta davanti la finestra di un altro sito, e il resto della pagina no; la pagina può anche chiuderla', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const dest = testServer.html('<title>PAGAMENTO</title><h1>Paga qui</h1>', { pubblico: true });
  const base = (await schede(app)).map((s) => s.id);
  for (const nome of ['pagamento', '']) {
    const page = await openTab(testServer.html(`<title>NEGOZIO</title>${classico(dest, nome)}${pulsante('a', 'Paga', 'paga()')}${pulsante('c', 'Chiudi', 'w.close()')}${testo}`));
    const n = (await schede(app)).length;
    await page.click('#a');
    await aperta(app, 'PAGAMENTO');
    await davanti(app, page.url());
    await page.waitForTimeout(300);
    await page.click('#testo');
    await page.waitForTimeout(1000);
    expect(await attiva(app), 'il clic sul testo resta sulla pagina').toBe('NEGOZIO');
    await page.click('#a');
    await expect.poll(() => attiva(app), { timeout: 8000 }).toBe('PAGAMENTO');
    expect((await schede(app)).length, 'la stessa finestra di prima').toBe(n + 1);

    // #2659 — la finestra di un altro sito vive in un altro processo: chiusa dalla pagina, la sua scheda se ne va lo stesso.
    await davanti(app, page.url());
    await page.click('#c');
    await expect.poll(() => page.evaluate(() => w.closed), { timeout: 8000 }).toBe(true);
    await expect.poll(async () => (await schede(app)).length, { timeout: 8000 }).toBe(n);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.every((t) => !t.view.webContents.isDestroyed())),
      'nessuna scheda col contenuto distrutto').toBe(true);
    expect(await attiva(app)).toBe('NEGOZIO');
    await sgombera(app, base);
  }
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
  await aperta(app, 'CHAT');
  await davanti(app, page.url());
  await page.waitForTimeout(300);
  await page.click('#testo');
  await page.waitForTimeout(2000);
  expect(await attiva(app), 'il clic sul testo dell\'articolo resta sull\'articolo').toBe('ARTICOLO');
});

// Il pagamento aperto col clic su `primo`, si torna al negozio e si clicca `poi`: `torna` dice se è ancora «paga».
const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
const angolo = (selettore) => ({ selettore, position: { x: 3, y: 3 } });
async function giro(app, page, nome, { primo = '#a', poi = '#a', torna, dentro = page }) {
  const premi = (dove) => (typeof dove === 'string' ? dentro.click(dove) : dentro.click(dove.selettore, { position: dove.position }));
  await premi(primo);
  await aperta(app, 'PAGAMENTO');
  const n = (await schede(app)).length;
  await davanti(app, page.url());
  await page.waitForTimeout(400);
  if (poi === 'vuoto') {
    const p = await page.evaluate(() => ({ x: window.innerWidth - 20, y: window.innerHeight - 20 }));
    expect(['html', 'body'], 'il punto è il vuoto della pagina').toContain(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).localName, p));
    await page.mouse.click(p.x, p.y);
  } else await premi(poi);
  if (torna) {
    await expect.poll(() => attiva(app), { timeout: 6000, message: nome }).toBe('PAGAMENTO');
    expect((await schede(app)).length, `${nome}: la stessa finestra di prima`).toBe(n);
  } else {
    await page.waitForTimeout(1500);
    expect(await attiva(app), `${nome}: il clic fuori da «paga» resta sul negozio`).toBe('NEGOZIO');
  }
}

// #737.14 — come nei browser la richiesta della pagina vale per qualche secondo dopo il clic, non solo durante.
test('la finestra aperta o riportata davanti un attimo dopo il clic torna davanti al secondo clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const base = (await schede(app)).map((s) => s.id);
  const pagina = (dest, { nome = '', apre = 0, riporta = 0 }) => `<script>var w=null;function apri(){if(w&&!w.closed){setTimeout(function(){w.focus()},${riporta});return;}
    setTimeout(function(){w=window.open(${JSON.stringify(dest)}${nome ? `,'${nome}'` : ''})},${apre});}</script>`;
  for (const [nome, opzioni, pubblico] of [
    ['stesso sito, riportata dopo la risposta del sito', { riporta: 1200 }, false],
    ['altro sito, aperta un attimo dopo il clic', { nome: 'pagamento', apre: 300 }, true],
  ]) {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title>${pagina(dest, opzioni)}${pulsante('a', 'Aiuto', 'apri()')}${testo}`));
    await giro(app, page, nome, { torna: true });
    await sgombera(app, base);
  }
});

// #737.15–17 — «paga» fatto di un riquadro: il bordo, l'etichetta, il prezzo e l'icona dentro sono lo stesso pulsante; ciò
// che lo contiene soltanto, o che dentro fa altro, no. Lo dice l'elemento a cui il sito lega il clic, non l'impaginazione.
const riquadro = (dentro, stile = '') => `<div id="a" style="width:240px;height:60px;padding:20px;background:#e8711c;${stile}">${dentro}</div>`;
const ETICHETTA = '<span id="s" style="background:#fff;padding:6px 12px">Paga ora</span>';
const FILA = 'display:flex;align-items:center;justify-content:center';
const LUCCHETTO = '<svg width="16" height="16" viewBox="0 0 16 16" style="margin-left:6px"><rect x="3" y="7" width="10" height="8" fill="#fff"/></svg>';
const ICONA = '<svg id="i" width="24" height="24" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" fill="#555"/></svg>';
const INFO = 'Paga ora <span id="i" style="cursor:pointer;padding:2px 8px">i</span>';
const INFO_PER_SE = "document.getElementById('i').addEventListener('click',function(e){e.stopPropagation();});";

// `ascolta`: chi ha il clic, il pulsante (di serie), il riepilogo che lo contiene o l'intera pagina. `ridisegna`: il sito
// rifà il pulsante dopo il clic. `ritardo`: il negozio registra l'ordine, e apre il pagamento un attimo dopo.
function negozio(dest, { pulsante: p, ascolta = 'a', ridisegna = false, ritardo = 0, js = '' }) {
  const apri = `w=window.open(${JSON.stringify(dest)},'pagamento')`;
  const paga = `if(w&&!w.closed)w.focus();else ${ritardo ? `setTimeout(function(){${apri}},${ritardo})` : apri};${ridisegna ? 'setTimeout(disegna,50);' : ''}`;
  const smista = `function(e){if(!e.target.closest('#a')||e.target.closest('#i'))return;${paga}}`;
  return `<title>NEGOZIO</title><div id="riepilogo" style="width:400px;padding:30px;background:#f3ece4;text-align:center"><p id="totale">Totale 39,90 euro</p><div id="box"></div></div>${testo}
    <script>var w=null;function disegna(){document.getElementById('box').innerHTML=${JSON.stringify(p)};
      ${ascolta === 'a' ? `document.getElementById('a').addEventListener('click',function(){${paga}});` : ''}${js}}disegna();
      ${ascolta === 'riepilogo' ? `document.getElementById('riepilogo').addEventListener('click',${smista});` : ''}
      ${ascolta === 'pagina' ? `document.addEventListener('click',${smista});` : ''}</script>`;
}
async function tabella(app, openTab, testServer, righe, torna) {
  const base = (await schede(app)).map((s) => s.id);
  for (const [nome, { primo = bordo, poi, ...sito }] of Object.entries(righe)) {
    const page = await openTab(testServer.html(negozio(testServer.html('<title>PAGAMENTO</title>', { pubblico: true }), sito)));
    await giro(app, page, nome, { primo, poi, torna });
    await sgombera(app, base);
  }
}

test('«paga» fatto di un riquadro, premuto prima in un punto e poi in un altro, riporta davanti il pagamento', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await tabella(app, openTab, testServer, {
    'dal bordo all\'etichetta': { pulsante: riquadro(ETICHETTA), poi: '#s' },
    'dall\'etichetta al bordo, ridisegnato': { pulsante: riquadro(ETICHETTA), primo: '#s', poi: bordo, ridisegna: true },
    'dal bordo al prezzo, ridisegnato': { pulsante: riquadro('Paga ora <span id="s" style="background:#fff;padding:6px 12px">39,90 €</span>'), poi: '#s', ridisegna: true },
    'etichetta in fila col lucchetto, aperto dopo il clic': { pulsante: riquadro(ETICHETTA + LUCCHETTO, FILA), primo: '#s', poi: bordo, ritardo: 300 },
    'etichetta scritta come un blocco': { pulsante: riquadro(ETICHETTA.replace('padding', 'display:block;padding')), primo: '#s', poi: bordo },
    'etichetta che ascolta il clic per sé, aperto dopo il clic': {
      pulsante: riquadro(ETICHETTA, FILA), primo: '#s', poi: bordo, ritardo: 300,
      js: "document.getElementById('s').addEventListener('click',function(){this.dataset.n=(+this.dataset.n||0)+1;});",
    },
    'clic smistato dal riepilogo': { pulsante: riquadro(ETICHETTA), ascolta: 'riepilogo', poi: '#s' },
    'parola con l\'icona, riconosciuta dalla manina': { pulsante: `<span id="a" style="cursor:pointer">${ICONA} <span id="s">paga</span></span>`, primo: '#i', poi: '#s' },
    'parola con l\'icona, raggiungibile col tasto Tab': { pulsante: `<span id="a" tabindex="0">${ICONA} <span id="s">paga</span></span>`, primo: '#i', poi: '#s' },
  }, true);
});

test('dopo il pagamento aperto da «paga», un clic su ciò che lo contiene o su un comando suo dentro lo lascia dietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const buono = `${ETICHETTA} <button id="x">Togli il buono</button>`;
  const BUONO_PER_SE = "document.getElementById('x').addEventListener('click',function(e){e.stopPropagation();});";
  await tabella(app, openTab, testServer, {
    'il vuoto della pagina': { pulsante: riquadro(ETICHETTA), poi: 'vuoto' },
    'il totale, pulsante ridisegnato': { pulsante: riquadro(ETICHETTA), primo: '#s', poi: '#totale', ridisegna: true },
    'il margine del riepilogo, clic ascoltato dalla pagina': { pulsante: riquadro(ETICHETTA), primo: '#s', poi: angolo('#riepilogo'), ridisegna: true, ascolta: 'pagina' },
    'il margine del riepilogo, pulsante in riga aperto dopo il clic': { pulsante: riquadro(ETICHETTA, 'display:inline-block'), poi: angolo('#riepilogo'), ritardo: 300 },
    'il totale, clic smistato dal riepilogo': { pulsante: riquadro(ETICHETTA), poi: '#totale', ascolta: 'riepilogo' },
    'un pulsante vero dentro «paga», ridisegnato': { pulsante: riquadro(buono), poi: '#x', ridisegna: true, js: BUONO_PER_SE },
    // Quasi tutti i pulsanti fatti di riquadri hanno la manina, e la «i» la eredita: la dice il clic che tiene per sé.
    'la «i» dentro un «paga» con la manina': { pulsante: riquadro(INFO, 'cursor:pointer'), poi: '#i', js: INFO_PER_SE },
    'la «i» con la manina, clic ascoltato dalla pagina': { pulsante: riquadro(INFO), poi: '#i', ascolta: 'pagina' },
  }, false);
});

// Dentro un riquadro incorporato: il pagamento apre la finestra del suo sito, o quella di un altro.
test('il pulsante di un riquadro incorporato, premuto di nuovo, riporta davanti la sua finestra', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const base = (await schede(app)).map((s) => s.id);
  for (const suoSito of [true, false]) {
    const dest = testServer.html('<title>PAGAMENTO</title>', { pubblico: suoSito });
    const incorporato = testServer.html(`${classico(dest)}${pulsante('a', 'Paga', 'paga()')}`, { pubblico: true });
    const page = await openTab(testServer.html(`<title>NEGOZIO</title><iframe src="${incorporato}" width="300" height="120"></iframe>${testo}`));
    await expect.poll(() => page.frames().some((f) => f.url() === incorporato), { timeout: 8000 }).toBe(true);
    await giro(app, page, suoSito ? 'finestra del suo sito' : 'finestra di un altro sito', { torna: true, dentro: page.frames().find((f) => f.url() === incorporato) });
    await sgombera(app, base);
  }
});

test('il riquadro che chiede di continuo il primo piano per la sua finestra lo ottiene solo col clic su di lui', async ({ app, openTab, testServer }) => {
  const dest = testServer.html('<title>CHAT</title>', { pubblico: true });
  const incorporato = testServer.html(`${pulsante('a', 'Chat', `window.w=window.open(${JSON.stringify(dest)},'chat');setInterval(function(){window.w.focus()},200)`)}
    <p id="vuoto" style="width:200px;height:30px">.</p>`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>NEGOZIO</title><iframe src="${incorporato}" width="300" height="160"></iframe>${testo}`));
  await expect.poll(() => page.frames().some((f) => f.url() === incorporato), { timeout: 8000 }).toBe(true);
  const fr = page.frames().find((f) => f.url() === incorporato);
  await fr.click('#a');
  await aperta(app, 'CHAT');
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

// Electron farebbe di window.close() la chiusura della finestra di Filo, da qualunque pagina o riquadro.
test('window.close() di una pagina chiude al più la sua scheda, mai Filo', async ({ app, openTab, testServer }) => {
  const viva = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs && !w.isDestroyed()));
  const incorporato = testServer.html(pulsante('r', 'chiudi dal riquadro', 'window.close()'), { pubblico: true });
  const seconda = testServer.html(`<title>SECONDA</title>${pulsante('c', 'chiudi', 'window.close()')}`);
  const page = await openTab(testServer.html(`<title>PRIMA</title>${pulsante('c', 'chiudi', 'window.close()')}
    <a id="l" href="${seconda}">avanti</a><iframe src="${incorporato}" width="300" height="100"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url() === incorporato), { timeout: 8000 }).toBe(true);
  await page.frames().find((f) => f.url() === incorporato).click('#r');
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
