// #3254 — una scheda che la pagina apre col clic dell'utente resta nascosta finché un modello dice se è pubblicità.
// Il modello è finto; le regole di domanda e memoria: tests/unit/schedeGiudizio.test.mjs. Cosa si manda e cosa si
// ricorda: tests/schede-pubblicitarie-dati.spec.mjs.

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { test, inVista, RETE, NEGOZIO, RIQUADRO, su, modello, rispondi, domande, stato, inGiudizio, aperte, nascosta } from './helpers/schedeGiudicate.mjs';
import { startSocks5 } from './helpers/socksFinto.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO, RIQUADRO] });

const carta = async (avvisi, host) => (await avvisi()).locator('.shell-notif.show', { hasText: `Bloccato popup da ${host}` });

// La forma di #1727: un collegamento finto con noreferrer, premuto dallo script a ogni clic e a ogni tasto.
const APRE_A_OGNI_GESTO = (dest) => `<script>function apri(){var a=document.createElement('a');a.href=${JSON.stringify(dest)};
  a.target='_blank';a.rel='noreferrer';document.body.appendChild(a);a.click();a.remove()}
  document.addEventListener('click',function(e){if(e.isTrusted)apri()});document.addEventListener('keydown',apri);</script>`;

test('la pubblicità di un riquadro non compare, «Apri» la apre e la volta dopo si apre senza chiedere', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicità');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const dentro = su(testServer.html(`<p id="t" style="height:120px;margin:0">Notizie di oggi dal riquadro</p>${APRE_A_OGNI_GESTO(ad)}`), RIQUADRO);
  const page = await openTab(testServer.html(`<title>Giornale</title><iframe src="${dentro}" width="500" height="200"></iframe>`, { pubblico: true }));
  await expect.poll(() => page.frames().some((f) => f.url() === dentro), { timeout: 8000 }).toBe(true);
  const riquadro = page.frames().find((f) => f.url() === dentro);

  await riquadro.click('#t');
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
  let s = await stato(app);
  expect(s.schede).not.toContain(ad);
  expect(s).toMatchObject({ nascoste: 0, maiNascoste: 1, nascosteViste: 0 });
  const [d] = await domande(app);
  for (const pezzo of ['sito-pubblico.test', 'Giornale', 'un testo della pagina: «Notizie di oggi dal riquadro»', RETE, `riquadro di: ${RIQUADRO}`]) expect(d).toContain(pezzo);

  await (await carta(avvisi, RETE)).locator('.shell-notif-action', { hasText: 'Apri' }).click();
  await expect.poll(() => aperte(app, ad), { timeout: 8000 }).toBe(1);

  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id);
  }, page.url());
  await page.waitForTimeout(1200);
  await riquadro.click('#t');
  await expect.poll(() => aperte(app, ad), { timeout: 8000 }).toBe(2);
  expect((await domande(app)).length, 'la coppia ora è voluta: nessuna chiamata').toBe(1);
});

test('una coppia già giudicata pubblicità si ferma senza richiedere, con l\'avviso anche dopo averlo chiuso', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(`<title>Film</title><p id="t">trama</p>${APRE_A_OGNI_GESTO(ad)}`, { pubblico: true }));
  await page.click('#t');
  const avviso = await carta(avvisi, RETE);
  await expect(avviso).toBeVisible({ timeout: 8000 });
  await avviso.locator('.shell-notif-close').click();
  await expect(avviso).toHaveCount(0);
  await page.waitForTimeout(1000);
  await page.click('#t');
  await expect(avviso, 'un clic fermato lo dice sempre').toBeVisible({ timeout: 4000 });
  expect((await domande(app)).length).toBe(1);
  expect((await stato(app)).maiNascoste, 'la seconda non nasce nemmeno').toBe(1);
});

test('la scheda voluta compare davanti e la pagina tiene il legame con la sua finestra', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  const paga = su(testServer.html('<title>PAGAMENTO</title><script>setTimeout(function(){opener.postMessage("pagato","*")},50)</script>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Carrello</title><button id="b" style="width:200px;height:60px">Paga ora</button><script>
    window.__msg=[];addEventListener('message',function(e){window.__msg.push(e.data)});
    document.getElementById('b').addEventListener('click',function(){window.__w=window.open(${JSON.stringify(paga)})})</script>`, { pubblico: true }));
  await page.click('#b');
  await inGiudizio(app);
  await rispondi(app);
  await expect.poll(() => stato(app), { timeout: 8000 }).toMatchObject({ davanti: paga, nascoste: 0, maiNascoste: 1 });
  expect((await domande(app))[0]).toContain('un clic su un pulsante: «Paga ora»');
  await expect.poll(() => page.evaluate(() => [window.__msg, window.__w && window.__w.closed]), { timeout: 5000 }).toEqual([['pagato'], false]);
  expect(await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).isAudioMuted(), paga), 'comparsa, si sente').toBe(false);
  await page.evaluate(() => window.__w.close());
  await expect.poll(() => aperte(app, paga), { timeout: 5000 }).toBe(0);
});

test('un collegamento cliccato, anche noreferrer, si apre senza giudizio; così le schede dello stesso sito', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const meta = su(testServer.html('<title>ARTICOLO</title>'), NEGOZIO);
  const stesso = testServer.html('<title>STESSO</title>', { pubblico: true });
  const page = await openTab(testServer.html(`<a id="l" href="${meta}" target="_blank" rel="noreferrer">leggi</a>
    <button id="b" style="width:200px;height:60px" onclick="window.open('${stesso}')">stampa</button>`, { pubblico: true }));
  await page.click('#l');
  await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
  await page.bringToFront();
  await page.waitForTimeout(1000);
  await page.click('#b');
  await expect.poll(() => aperte(app, stesso), { timeout: 8000 }).toBe(1);
  expect(await domande(app)).toEqual([]);
  expect((await stato(app)).maiNascoste).toBe(0);
});

const PULSANTE = (dest) => `<title>Pagina</title><button id="b" style="width:200px;height:60px" onclick="window.__t=performance.now();window.open('${dest}')">apri</button>`;

test('col modello muto la scheda compare entro un secondo e mezzo circa', async ({ app, openTab, testServer }) => {
  await modello(app, null);
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const inizia = tm._iniziaGiudizio.bind(tm); const mostra = tm._mostraGiudicata.bind(tm);
    tm._iniziaGiudizio = (...a) => { globalThis.__t0 = Date.now(); return inizia(...a); };
    tm._mostraGiudicata = (...a) => { globalThis.__t1 = Date.now(); return mostra(...a); };
  });
  await page.click('#b');
  await expect.poll(() => stato(app), { timeout: 8000 }).toMatchObject({ davanti: meta, nascoste: 0 });
  const ms = await app.evaluate(() => globalThis.__t1 - globalThis.__t0);
  expect(ms).toBeGreaterThan(1300);
  expect(ms).toBeLessThan(2200);
});

test('una finestra aperta vuota e portata dopo su un altro sito si giudica per dove va', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="var w=window.open('');w.location='${ad}'">Play</button>`, { pubblico: true }));
  await page.click('#b');
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
  expect(await stato(app)).toMatchObject({ nascoste: 0, nascosteViste: 0 });
  expect((await domande(app))[0]).toContain(RETE);
});

test('un documento che la pagina scrive da sé in una finestra vuota compare, senza chiamata', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const page = await openTab(testServer.html('<button id="b" style="width:200px;height:60px" onclick="var w=window.open(\'\');w.document.write(\'<title>RICEVUTA</title>ok\');w.document.close()">Ricevuta</button>', { pubblico: true }));
  const prima = (await stato(app)).schede.length;
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).schede.length, { timeout: 8000 }).toBe(prima + 1);
  expect(await domande(app)).toEqual([]);
});

// Tutto quello che una pagina può fare senza che la si guardi. Il file parte da un riquadro: dalla pagina, a macchina
// carica, lo annullerebbe la navigazione verso «mailto:» che viene dopo.
const INVADENTE = (scarico, altra) => `<title>INVADENTE</title><script>
  var a=new AudioContext();var o=a.createOscillator();o.connect(a.destination);o.start();
  setTimeout(function(){var f=document.createElement('iframe');f.src=${JSON.stringify(scarico)};document.body.appendChild(f)},50);
  setTimeout(function(){window.open(${JSON.stringify(altra)})},150);
  setTimeout(function(){try{navigator.geolocation.getCurrentPosition(function(){},function(){})}catch(e){}},200);
  setTimeout(function(){location.href='mailto:a@b.it'},300);
  setTimeout(function(){alert('guardami')},400);</script>`;

const spia = (app) => app.evaluate(({ shell, BrowserWindow, dialog }) => {
  globalThis.__fuori = [];
  shell.openExternal = async (u) => { globalThis.__fuori.push(`app ${u}`); };
  for (const m of ['showMessageBox', 'showMessageBoxSync']) dialog[m] = (...x) => { globalThis.__fuori.push(`dialogo ${m}`); return m.endsWith('Sync') ? 0 : Promise.resolve({ response: 0 }); };
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const registra = tm.visite.registra;
  globalThis.__visite = [];
  tm.visite.registra = (v, ...r) => { globalThis.__visite.push(v.url); return registra(v, ...r); };
  const inizia = tm._iniziaGiudizio.bind(tm);
  tm._iniziaGiudizio = (t, ...r) => {
    const esito = inizia(t, ...r);
    setImmediate(() => { const wc = t.view.webContents; globalThis.__wcNascosto = wc; wc.on('audio-state-changed', (e) => { if (e.audible && !wc.isAudioMuted()) globalThis.__fuori.push('suono'); }); });
    return esito;
  };
});
const visitata = (app, url) => app.evaluate((_e, u) => globalThis.__visite.includes(u), url);
const scaricati = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []).length;

test('nascosta non suona, non scarica, non apre altro e non lascia traccia', async ({ app, shell, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', { fermo: true });
  await spia(app);
  const scarico = testServer.asset('contenuto', 'application/x-prova');
  const altra = su(testServer.html('<title>ALTRA</title>'), NEGOZIO);
  const ad = su(testServer.html(INVADENTE(scarico, altra)), RETE);
  const page = await openTab(testServer.html(PULSANTE(ad), { pubblico: true }));
  const prima = (await stato(app)).schede;
  await page.click('#b');
  await inGiudizio(app);
  await fermi(app, 1);
  await page.waitForTimeout(800);
  const muta = await app.evaluate(() => globalThis.__wcNascosto.isAudioMuted());
  expect(muta).toBe(true);
  await rispondi(app);
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(800);
  const s = await stato(app);
  expect(s.schede).toEqual(prima);
  expect(s.nascoste).toBe(0);
  expect(await app.evaluate(() => globalThis.__fuori)).toEqual([]);
  expect(await scaricati(shell)).toBe(0);
  expect(await visitata(app, ad)).toBe(false);
  await expect((await avvisi()).locator('.shell-notif.show')).toHaveCount(1);
});

test('se era voluta, quello che aspettava parte quando compare', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  await spia(app);
  const scarico = testServer.asset('contenuto', 'application/x-prova');
  const meta = su(testServer.html(`<title>RICEVUTA</title><script>setTimeout(function(){location.href=${JSON.stringify(scarico)}},50)</script>`), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await inGiudizio(app);
  await fermi(app, 1);
  expect(await scaricati(shell)).toBe(0);
  expect((await stato(app)).nascosteViste).toBe(0);
  await rispondi(app);
  // La scheda di passaggio si richiude da sé quando parte il file, come senza giudizio (shared/downloadTabs.js).
  await expect.poll(() => scaricati(shell), { timeout: 8000 }).toBe(1);
  expect(await stato(app)).toMatchObject({ nascoste: 0, nascosteViste: 1 });
  await expect.poll(() => visitata(app, meta), { timeout: 8000 }).toBe(true);
});

test('se intanto l\'utente passa a un\'altra scheda, quella voluta compare dietro', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  const altra = testServer.html('<title>ALTRA</title>', { pubblico: true });
  await openTab(altra);
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await inGiudizio(app);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id);
  }, altra);
  await rispondi(app);
  await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
  expect((await stato(app)).davanti).toBe(altra);
});

test('quello che si scrive in un campo non arriva al modello, nemmeno il tasto', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(`<title>Cerca</title><label>Cerca un film <input id="c" value="valore gia scritto"></label>${APRE_A_OGNI_GESTO(ad)}`, { pubblico: true }));
  await page.evaluate(() => { document.getElementById('c').focus(); });
  await page.waitForTimeout(5500);
  await page.keyboard.type('zqxsegreto', { delay: 30 });
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
  const d = await domande(app);
  expect(d.length).toBe(1);
  expect(d[0]).toContain('un tasto premuto in un campo da compilare: «Cerca un film»');
  expect(d[0]).not.toMatch(/zqx|«z»|valore gia/i);
});

test('il gesto si racconta per quello che era', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ads = ['uno', 'due', 'tre', 'quattro'].map(() => testServer.html('<title>AD</title>'));
  await app.evaluate(() => { globalThis.SN_SCHEDE_GIUDIZIO.noto = () => null; });
  const page = await openTab(testServer.html(`<title>Vari</title>
    <img id="i" alt="Locandina" width="80" height="60" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">
    <div style="position:relative;width:200px;height:100px"><video id="v" width="200" height="100"></video><div id="velo" style="position:absolute;inset:0"></div></div>
    <div id="vuoto" style="width:200px;height:60px"></div><p id="p">Una   frase
    qualunque</p>
    <script>var ads=${JSON.stringify(ads.map((u) => su(u, RETE)))};document.addEventListener('click',function(){window.open(ads.shift())})</script>`, { pubblico: true }));
  const attesi = { '#i': 'un\'immagine: «Locandina»', '#velo': 'il lettore di un video', '#vuoto': 'uno spazio vuoto', '#p': 'un testo della pagina: «Una frase qualunque»' };
  let n = 0;
  for (const [sel, atteso] of Object.entries(attesi)) {
    // Col modello che risponde all'istante, una scheda chiusa troppo presto lasciava la pagina bloccata per sempre.
    await page.click(sel, { timeout: 8000 });
    // Ricordata, la coppia non si richiederebbe: qui la memoria è spenta sopra, ma resta quella di `giudica`.
    await expect.poll(async () => (await stato(app)).maiNascoste, { timeout: 6000 }).toBe(++n);
    await expect.poll(async () => (await stato(app)).nascoste, { timeout: 6000 }).toBe(0);
    await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO.dimentica());
    expect((await domande(app)).at(-1)).toContain(atteso);
    await page.waitForTimeout(700);
  }
});

async function siApreSenzaChiedere({ app, openTab, testServer }) {
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await expect.poll(() => stato(app), { timeout: 3000 }).toMatchObject({ davanti: meta, nascoste: 0 });
  expect(await domande(app)).toEqual([]);
}

test('con l\'interruttore spento la scheda si apre e al modello non va niente', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ schedePagine: { giudizio: false } }));
  await siApreSenzaChiedere({ app, openTab, testServer });
});

test('dove la privacy chiede prima la scheda si apre e al modello non va niente', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { privacy: { livello: 'sempre' } } }));
  await siApreSenzaChiedere({ app, openTab, testServer });
});

test('senza un modello la scheda si apre', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { throw Object.assign(new Error('niente'), { code: 'NO_MODEL_FOR_ACTION' }); }));
  await siApreSenzaChiedere({ app, openTab, testServer });
});

test('in incognito, al livello di serie, la scheda si apre e al modello non va niente', async ({ app, shell, testServer }) => {
  await modello(app, 'pubblicita');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15_000 }).toBe(true);
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const url = testServer.html(PULSANTE(meta), { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, url);
  await expect.poll(() => app.windows().some((w) => w.url() === url), { timeout: 8000 }).toBe(true);
  await inVista(app, url);
  await app.windows().find((w) => w.url() === url).click('#b');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.tabs
    .map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } })), { timeout: 8000 }).toContain(meta);
  expect(await domande(app)).toEqual([]);
});

test('la pagina che chiude la sua finestra ancora nascosta non lascia niente', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="var w=window.open('${meta}');setTimeout(function(){w.close()},300)">apri</button>`, { pubblico: true }));
  const prima = (await stato(app)).schede;
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).maiNascoste, { timeout: 5000 }).toBe(1);
  await inGiudizio(app, 0);
  await rispondi(app);
  await page.waitForTimeout(1000);
  expect((await stato(app)).schede).toEqual(prima);
});

// In Privacy massima ogni sito ha la sua sessione: la scheda nasce staccata dalla pagina che l'apre.
const privacyMassima = async (app) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' } } }));
  await expect.poll(() => app.evaluate(() => globalThis.__filoCookies.currentMode(false)), { timeout: 5000 }).toBe('privacy');
};
const guardaSeCopre = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  globalThis.__coperta = [];
  setInterval(() => {
    for (const t of tm.inGiudizio) {
      const b = t.view.getBounds();
      if (t.view.getVisible() && b.width > 0 && b.height > 0) globalThis.__coperta.push(t.view.webContents.getURL());
    }
  }, 20);
});
const coperta = (app) => app.evaluate(() => [...new Set(globalThis.__coperta)]);
const APERTURE = {
  'una finestra che resta della pagina': (u) => `window.open('${u}')`,
  'una finestra senza legame': (u) => `window.open('${u}','_blank','noopener')`,
  'in Privacy massima': (u) => `window.open('${u}')`,
};
for (const [nome, js] of Object.entries(APERTURE)) {
  test(`finché si giudica non copre la pagina che si sta guardando: ${nome}`, async ({ app, openTab, testServer, avvisi }) => {
    if (nome === 'in Privacy massima') await privacyMassima(app);
    await modello(app, 'pubblicita', { fermo: true });
    await guardaSeCopre(app);
    const ad = su(testServer.html('<title>PUBBLICITA</title><body style="background:red">'), RETE);
    const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="${js(ad)}">Play</button>`, { pubblico: true }));
    await page.click('#b');
    await inGiudizio(app);
    await page.waitForTimeout(500);
    await rispondi(app);
    await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
    expect((await stato(app)).maiNascoste).toBe(1);
    expect(await coperta(app)).toEqual([]);
  });
}

// Un sito che dà il file a chi lo chiede nel modo giusto, e una pagina d'errore a tutti gli altri.
async function sitoDelFile(vale) {
  const s = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      if (vale(req, corpo)) {
        res.writeHead(200, { 'Content-Type': 'application/x-prova', 'Content-Disposition': 'attachment; filename="fattura.dat"' });
        res.end('FATTURA 42');
      } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('indirizzo non valido'); }
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://${NEGOZIO}:${s.address().port}/fattura`, chiudi: () => { s.closeAllConnections?.(); return new Promise((r) => s.close(r)); } };
}
const unaVolta = () => { let n = 0; return (req) => req.url === '/fattura' && ++n === 1; };
const contenuti = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || [])
  .map((i) => { try { return `${basename(i.savePath)} ${readFileSync(i.savePath, 'utf8')}`; } catch (_) { return `${i.filename} ${i.state}`; } });
const inQuarantena = (app) => app.evaluate(({ app: a }) => {
  const { readdirSync } = process.mainModule.require('node:fs');
  const { join } = process.mainModule.require('node:path');
  try { return readdirSync(join(a.getPath('userData'), 'quarantena')); } catch (_) { return []; }
});
// Accanto al posto preso da Filo Chromium può tenere per un po' il suo «(1)».
const fermi = (app, quanti) => expect.poll(async () => new Set((await inQuarantena(app)).map((n) => n.replace(/ \(1\)/, ''))).size,
  { timeout: 15_000, message: 'i file aspettano fermi' }).toBe(quanti);

const CHE_CHIUDE = (u) => `<title>Documenti</title><button id="b" style="width:200px;height:60px" onclick="window.__w=window.open('${u}')">Scarica</button>`;
// La pagina richiude la finestra che ha aperto, quando lo dice la prova: con un tempo fisso, a macchina carica si chiudeva
// prima che i file fossero partiti.
async function richiudi(app, page) {
  await page.evaluate(() => window.__w.close());
  await expect.poll(() => nascosta(app, 'return !wc || wc.isDestroyed()'), { timeout: 8000, message: 'la finestra si è richiusa' }).toBe(true);
}

const SCARICHI = {
  'da un indirizzo che vale una volta sola': { vale: unaVolta, pagina: (u) => `<button id="b" style="width:200px;height:60px" onclick="window.open('${u}')">Scarica</button>` },
  'con un modulo che la pagina invia da sé': {
    vale: () => (req, corpo) => req.method === 'POST' && corpo === 'n=42',
    pagina: (u) => `<form id="f" method="post" target="_blank" action="${u}"><input type="hidden" name="n" value="42"></form>
      <button id="b" style="width:200px;height:60px" onclick="document.getElementById('f').submit()">Scarica</button>`,
  },
  'e la pagina intanto chiude la finestra': { vale: unaVolta, pagina: (u) => CHE_CHIUDE(u), chiude: true },
};
for (const [nome, { vale, pagina, chiude }] of Object.entries(SCARICHI)) {
  test(`il file di una scheda voluta è quello chiesto al clic: ${nome}`, async ({ app, shell, openTab, testServer }) => {
    await modello(app, 'voluta', { fermo: true });
    const sito = await sitoDelFile(vale());
    const page = await openTab(testServer.html(pagina(sito.url), { pubblico: true }));
    await page.click('#b');
    await fermi(app, 1);
    if (chiude) await richiudi(app, page);
    await rispondi(app);
    await expect.poll(() => contenuti(shell), { timeout: 8000 }).toEqual(['fattura.dat FATTURA 42']);
    expect((await domande(app)).length).toBe(1);
    expect((await stato(app)).nascoste).toBe(0);
    await sito.chiudi();
  });
}

// Una finestra che fa partire da sé i file `nomi` appena aperta; chi l'ha aperta la richiude a giudizio in corso.
async function sitoCheScarica(nomi) {
  const s = createServer((req, res) => {
    const nome = nomi[Number(/^\/f(\d+)$/.exec(req.url)?.[1] ?? NaN)];
    if (nome) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"` }); res.end(`file ${nome}`); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    // Il nome lo dice solo la risposta: un indirizzo che lo porta scritto Filo lo ferma prima ancora che il file parta.
    res.end(`<title>FILE</title><script>for(let i=0;i<${nomi.length};i++)setTimeout(function(){var f=document.createElement('iframe');f.src='/f'+i;document.body.appendChild(f)},50+50*i)</script>`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://${NEGOZIO}:${s.address().port}/`, chiudi: () => { s.closeAllConnections?.(); return new Promise((r) => s.close(r)); } };
}
const righe = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []).map((i) => i.state).sort();
// Preme «Scarica», aspetta che i file siano fermi, richiude la finestra e solo allora fa finire il giudizio; `senzaNessuno`:
// chiude anche la pagina che l'aveva aperta.
async function scaricaERichiude({ app, openTab, testServer }, nomi, { senzaNessuno = false } = {}) {
  await modello(app, 'voluta', { fermo: true });
  const sito = await sitoCheScarica(nomi);
  const page = await openTab(testServer.html(CHE_CHIUDE(sito.url), { pubblico: true }));
  const url = page.url();
  await page.click('#b');
  await fermi(app, nomi.length);
  await richiudi(app, page);
  expect(await stato(app), 'richiusa, ma il giudizio non è finito').toMatchObject({ nascoste: 1 });
  if (senzaNessuno) {
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.closeTab(tm.tabs.find((t) => t.view.webContents.getURL() === u).id);
    }, url);
    expect((await stato(app)).schede).not.toContain(url);
  }
  await rispondi(app);
  await inGiudizio(app, 0);
  return sito;
}
const SEI = [1, 2, 3, 4, 5, 6].map((n) => `pezzo-${n}.txt`);

test('più file da una finestra che si richiude durante il giudizio: il primo arriva, per gli altri si chiede su chi l\'aveva aperta', async ({ app, shell, openTab, testServer }) => {
  const sito = await scaricaERichiude({ app, openTab, testServer }, SEI);
  await expect.poll(() => righe(shell), { timeout: 8000 }).toEqual(['completed', ...Array(5).fill('pending')]);
  const domanda = shell.locator('#permesso-bar');
  await expect(domanda).toContainText('vuole scaricare più file senza un tuo clic');
  await expect(domanda, 'il nome è di chi scarica').toContainText(NEGOZIO);
  await shell.screenshot({ path: 'tests/.shots/3254-piu-file-finestra-richiusa.png' });
  await expect(domanda.locator('.permesso-si')).toBeEnabled({ timeout: 5000 });
  await domanda.locator('.permesso-si').click();
  await expect.poll(() => righe(shell), { timeout: 8000 }).toEqual(Array(6).fill('completed'));
  await sito.chiudi();
});

test('se è chiusa anche la pagina che l\'aveva aperta, i file dopo il primo restano da decidere', async ({ app, shell, openTab, testServer }) => {
  const sito = await scaricaERichiude({ app, openTab, testServer }, SEI, { senzaNessuno: true });
  await expect.poll(() => righe(shell), { timeout: 8000 }).toEqual(['completed', ...Array(5).fill('pending')]);
  await sito.chiudi();
});

const avvisiSuiSiti = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
  .filter((t) => t.sbAvviso).map((t) => [t.view.webContents.getTitle(), t.sbAvviso.level]));

test('un file col nome travestito si ferma all\'avviso anche se la sua finestra si richiude durante il giudizio', async ({ app, shell, openTab, testServer }) => {
  const sito = await scaricaERichiude({ app, openTab, testServer }, ['fattura.pdf.exe']);
  await expect.poll(() => avvisiSuiSiti(app), { timeout: 5000 }).toEqual([['Documenti', 'sospetto']]);
  expect(await righe(shell)).toEqual([]);
  await expect.poll(() => inQuarantena(app), { timeout: 5000 }).toEqual([]);
  await sito.chiudi();
});

test('senza più nessuna pagina su cui avvisare, il file travestito non scende e Filo lo dice', async ({ app, shell, openTab, testServer, avvisi }) => {
  const sito = await scaricaERichiude({ app, openTab, testServer }, ['fattura.pdf.exe'], { senzaNessuno: true });
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: 'Non ho scaricato «fattura.pdf.exe»' })).toBeVisible({ timeout: 5000 });
  expect(await righe(shell)).toEqual([]);
  await expect.poll(() => inQuarantena(app), { timeout: 5000 }).toEqual([]);
  await sito.chiudi();
});

test('il file chiesto da una pubblicità non resta da nessuna parte', async ({ app, shell, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', { fermo: true });
  const sito = await sitoDelFile(() => true);
  const page = await openTab(testServer.html(PULSANTE(sito.url), { pubblico: true }));
  await page.click('#b');
  await fermi(app, 1);
  await rispondi(app);
  await expect(await carta(avvisi, NEGOZIO)).toBeVisible({ timeout: 8000 });
  await expect.poll(() => inQuarantena(app), { timeout: 5000 }).toEqual([]);
  expect(await scaricati(shell)).toBe(0);
  await sito.chiudi();
});

for (const [nome, meta] of [['nel percorso', "'/cerca/'+encodeURIComponent(v)"], ['come parametro senza nome', "'/cerca?'+encodeURIComponent(v)"], ['come parametro', "'/cerca?q='+encodeURIComponent(v)"]]) {
  test(`quello che si è scritto non arriva al modello nemmeno dentro l'indirizzo: ${nome}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'voluta');
    const sito = new URL(su(testServer.html('x'), NEGOZIO)).origin;
    const page = await openTab(testServer.html(`<label>Cerca <input id="c"></label><button id="b" style="width:200px;height:60px">Cerca</button><script>
      document.getElementById('b').addEventListener('click',function(){var v=document.getElementById('c').value;window.open('${sito}'+${meta})})</script>`, { pubblico: true }));
    await page.fill('#c', 'mal di testa');
    await page.click('#b');
    await expect.poll(async () => (await domande(app)).length, { timeout: 6000 }).toBe(1);
    const [d] = await domande(app);
    expect(d).toContain(NEGOZIO);
    expect(d).not.toMatch(/mal.{1,3}di.{1,3}testa/i);
  });
}

test('di un campo si dice il nome che gli dà la pagina, mai quello che contiene', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta');
  const mete = [1, 2, 3].map(() => su(testServer.html('<title>META</title>'), RETE));
  await app.evaluate(() => { globalThis.SN_SCHEDE_GIUDIZIO.noto = () => null; });
  const page = await openTab(testServer.html(`<title>Modulo</title><p id="n">Indirizzo di consegna</p>
    <input id="a" aria-labelledby="n" value="via Segreta 1"><br>
    <label>Note <span contenteditable="true" id="s">appunto riservato</span><input id="c"></label>
    <div id="e" contenteditable="true" aria-labelledby="n" style="width:200px;height:60px"><p id="ep">testo riservato</p></div>
    <script>var mete=${JSON.stringify(mete)};document.addEventListener('click',function(e){if(e.isTrusted&&mete.length)window.open(mete.shift())})</script>`, { pubblico: true }));
  const url = page.url();
  let n = 0;
  for (const [sel, atteso] of [['#a', '«Indirizzo di consegna»'], ['#c', '«Note»'], ['#ep', '«Indirizzo di consegna»']]) {
    await page.click(sel);
    await expect.poll(async () => (await domande(app)).length, { timeout: 6000 }).toBe(++n);
    const d = (await domande(app)).at(-1);
    expect(d).toContain(`un campo da compilare: ${atteso}`);
    expect(d).not.toMatch(/segreta|riservato/i);
    await expect.poll(async () => (await stato(app)).nascoste, { timeout: 6000 }).toBe(0);
    await app.evaluate(({ BrowserWindow }, u) => {
      globalThis.SN_SCHEDE_GIUDIZIO.dimentica();
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id);
    }, url);
    await page.waitForTimeout(1000);
  }
});

const VUOTE = {
  'dopo mezzo secondo': "var w=window.open('about:blank');setTimeout(function(){w.location=AD},500)",
  'dopo due secondi e mezzo, quando è già comparsa': "var w=window.open('');setTimeout(function(){w.location=AD},2500)",
  'dopo averci scritto «Caricamento»': "var w=window.open('');w.document.write('<title>Attendi</title>Caricamento');w.document.close();setTimeout(function(){w.location=AD},1500)",
  'in Privacy massima, già comparsa': "var w=window.open('');setTimeout(function(){w.location=AD},2500)",
};
for (const [nome, js] of Object.entries(VUOTE)) {
  test(`una finestra vuota portata sulla pubblicità si giudica anche ${nome}`, async ({ app, openTab, testServer, avvisi }) => {
    if (nome.startsWith('in Privacy massima')) await privacyMassima(app);
    await modello(app, 'pubblicita');
    const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
    const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px">Play</button><script>var AD=${JSON.stringify(ad)};
      document.getElementById('b').onclick=function(){${js}}</script>`, { pubblico: true }));
    await page.click('#b');
    await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
    expect((await domande(app)).length).toBe(1);
    const s = await stato(app);
    expect(s.schede).not.toContain(ad);
    expect(s).toMatchObject({ davanti: page.url(), nascoste: 0 });
  });
}

test('una finestra vuota portata dopo su un sito voluto ci arriva, col legame alla pagina', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta');
  const paga = su(testServer.html('<title>PAGAMENTO</title><script>opener.postMessage("pagato","*")</script>'), NEGOZIO);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px">Paga</button><script>window.__msg=[];addEventListener('message',function(e){window.__msg.push(e.data)});
    document.getElementById('b').onclick=function(){var w=window.open('');setTimeout(function(){w.location=${JSON.stringify(paga)}},2000)}</script>`, { pubblico: true }));
  await page.click('#b');
  await expect.poll(() => stato(app), { timeout: 8000 }).toMatchObject({ davanti: paga, nascoste: 0 });
  await expect.poll(() => page.evaluate(() => window.__msg), { timeout: 5000 }).toEqual(['pagato']);
  expect((await domande(app)).length).toBe(1);
});

test('un clic dato alla finestra ancora bianca non la mette al riparo dal giudizio', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px">Play</button><script>
    document.getElementById('b').onclick=function(){var w=window.open('');setTimeout(function(){w.location=${JSON.stringify(ad)}},4000)}</script>`, { pubblico: true }));
  await page.click('#b');
  const cliccata = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    if (!t || !t._vuotaSeguita) return false;
    for (const type of ['mouseDown', 'mouseUp']) t.view.webContents.sendInputEvent({ type, x: 200, y: 200, button: 'left', clickCount: 1 });
    return true;
  });
  await expect.poll(cliccata, { timeout: 3500 }).toBe(true);
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 9000 });
  expect((await domande(app)).length).toBe(1);
  expect((await stato(app)).schede).not.toContain(ad);
});

test('una finestra già comparsa e usata dall\'utente è una scheda come le altre: dove va dopo non si giudica', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px">Apri</button><script>document.getElementById('b').onclick=function(){
    var w=window.open('');w.document.write('<title>MODULO</title><button id="v" style="width:300px;height:200px" onclick="setTimeout(function(){location.href=\\'${meta}\\'},300)">vai</button>');w.document.close()}</script>`, { pubblico: true }));
  await page.click('#b');
  let modulo = null;
  await expect.poll(async () => { for (const w of app.windows()) if (await w.title().catch(() => '') === 'MODULO') modulo = w; return !!modulo; }, { timeout: 8000 }).toBe(true);
  await modulo.click('#v');
  await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
  expect(await domande(app)).toEqual([]);
});

// Un accesso apre una finestrella vera; quella che lei apre con un clic segue le stesse regole di una scheda.
async function dallaFinestrella(app, openTab, testServer, meta) {
  const login = `${testServer.html(PULSANTE(meta), { pubblico: true })}?client_id=prova&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  const page = await openTab(testServer.html(`<title>Sito</title><button id="b" style="width:200px;height:60px" onclick='window.open(${JSON.stringify(login)},"_blank","width=480,height=600")'>Accedi con un altro account</button>`, { pubblico: true }));
  await page.click('#b');
  await expect.poll(() => app.windows().some((w) => w.url() === login), { timeout: 8000 }).toBe(true);
  const finestrella = app.windows().find((w) => w.url() === login);
  expect(await domande(app), 'l\'accesso non si giudica').toEqual([]);
  expect((await stato(app)).maiNascoste).toBe(0);
  await finestrella.waitForTimeout(1000);
  await finestrella.click('#b');
}

test('un accesso con un altro account si apre subito, e la finestra che apre lui si giudica', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  await dallaFinestrella(app, openTab, testServer, ad);
  await expect(await carta(avvisi, RETE)).toBeVisible({ timeout: 8000 });
  expect((await stato(app)).schede).not.toContain(ad);
});

const consenti = (app) => app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { popupConsentiti: ['sito-pubblico.test'] } }));

test('se l\'utente ha consentito le finestre a quel sito, anche quelle della finestrella di accesso si aprono subito', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await consenti(app);
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  await dallaFinestrella(app, openTab, testServer, meta);
  await expect.poll(() => aperte(app, meta), { timeout: 5000 }).toBe(1);
  expect(await domande(app)).toEqual([]);
});

test('un sito a cui l\'utente ha consentito le finestre le apre senza giudizio', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await consenti(app);
  await siApreSenzaChiedere({ app, openTab, testServer });
});

test('col blocco dei popup spento l\'utente le vuole tutte: niente giudizio', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { blockPopups: false } }));
  await siApreSenzaChiedere({ app, openTab, testServer });
});

test('una scheda aperta dal menu di Filo non si giudica', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Pagina</title><a id="l" href="${meta}" style="display:block;width:200px;height:60px">vai</a>`, { pubblico: true }));
  await page.click('#l', { button: 'right' });
  await menuDi(page).locator('.sn-menu-item', { hasText: /nuova (tab|scheda)/i }).first().click();
  await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
  expect(await domande(app)).toEqual([]);
  expect((await stato(app)).maiNascoste).toBe(0);
});

// La posizione si può chiedere solo da un'origine sicura: qui il loopback, che al modello non va. Il giudizio lo dà la memoria finta.
const CHIEDE = (cosa) => `<title>CHIEDE</title><script>setTimeout(function(){${cosa}},50)</script>`;
const DOMANDE_DELLA_PAGINA = {
  'il permesso della posizione': {
    cosa: 'navigator.geolocation.getCurrentPosition(function(){},function(){})',
    visto: ({ shell }) => shell.locator('#permesso-bar').isVisible(),
  },
  'un avviso della pagina': { cosa: "alert('guardami')", visto: ({ app }) => app.evaluate(() => globalThis.__fuori.some((x) => x.startsWith('dialogo'))) },
  'un\'app esterna': { cosa: "location.href='zoommtg://zoom.us/join?confno=8123456789'", visto: ({ shell }) => shell.locator('#permesso-bar').isVisible() },
};
for (const [nome, { cosa, visto }] of Object.entries(DOMANDE_DELLA_PAGINA)) {
  for (const esito of ['voluta', 'pubblicita']) {
    test(`da nascosta la pagina chiede ${nome}: ${esito === 'voluta' ? 'compare con la scheda' : 'non compare mai'}`, async ({ app, shell, openTab, testServer, avvisi }) => {
      await modello(app, esito, { fermo: true });
      await spia(app);
      const meta = testServer.html(CHIEDE(cosa));
      const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
      await page.click('#b');
      await inGiudizio(app);
      await expect.poll(() => nascosta(app, 'return t._giudizio.coda.length'), { timeout: 8000, message: 'la pagina ha chiesto' }).toBeGreaterThan(0);
      expect(await visto({ app, shell })).toBe(false);
      await rispondi(app);
      if (esito === 'voluta') await expect.poll(() => visto({ app, shell }), { timeout: 8000 }).toBe(true);
      else {
        await expect(await carta(avvisi, '127.0.0.1')).toBeVisible({ timeout: 8000 });
        await page.waitForTimeout(800);
        expect(await visto({ app, shell })).toBe(false);
      }
    });
  }
}

// Una vista rifatta (altra sessione, altro paese) è un webContents nuovo, che nasce visibile e con l'audio acceso.
const RIFATTE = {
  'il rinvio verso un altro sito in Privacy massima': async ({ app }) => { await privacyMassima(app); return { rinvio: true }; },
  'un sito che si apre sempre da un altro paese': async ({ app }) => {
    const socks = await startSocks5();
    await app.evaluate(async ({ BrowserWindow }, o) => {
      await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: o.indirizzo, bypass: '<-loopback>' } });
      return BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.setDomainProxyRule('us', { domain: o.host });
    }, { indirizzo: socks.indirizzo, host: NEGOZIO });
    return { socks };
  },
};
for (const [nome, prepara] of Object.entries(RIFATTE)) {
  test(`rifatta durante il giudizio la scheda resta nascosta e muta: ${nome}`, async ({ app, openTab, testServer }) => {
    const { rinvio, socks } = await prepara({ app });
    try {
      await modello(app, 'voluta', { fermo: true });
      await guardaSeCopre(app);
      await app.evaluate(({ BrowserWindow }) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
        const rifai = tm._recreateView.bind(tm);
        globalThis.__rifatte = 0;
        tm._recreateView = (t, ...a) => { if (t._giudizio) globalThis.__rifatte++; return rifai(t, ...a); };
      });
      const meta = su(testServer.html('<title>META</title><script>var a=new AudioContext();var o=a.createOscillator();o.connect(a.destination);o.start()</script>'), NEGOZIO);
      const prima = rinvio ? su(testServer.html(`<title>PASSAGGIO</title><script>setTimeout(function(){location.href=${JSON.stringify(meta)}},100)</script>`), RETE) : meta;
      const page = await openTab(testServer.html(PULSANTE(prima), { pubblico: true }));
      const schede = (await stato(app)).schede;
      await page.click('#b');
      await inGiudizio(app);
      await expect.poll(() => app.evaluate(() => globalThis.__rifatte), { timeout: 8000, message: 'la vista è rinata' }).toBeGreaterThan(0);
      await expect.poll(() => nascosta(app, 'return wc.getTitle()'), { timeout: 8000 }).toBe('META');
      await page.waitForTimeout(500);
      expect(await nascosta(app, 'return { muta: wc.isAudioMuted(), visibile: t.view.getVisible() }')).toEqual({ muta: true, visibile: false });
      expect(await coperta(app)).toEqual([]);
      expect(await stato(app)).toMatchObject({ schede, davanti: page.url(), nascoste: 1, nascosteViste: 0 });
      if (socks) expect(socks.nomi).toContain(NEGOZIO);
      await rispondi(app);
      await expect.poll(() => stato(app), { timeout: 8000 }).toMatchObject({ davanti: meta, nascoste: 0 });
      expect(await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).isAudioMuted(), meta)).toBe(false);
    } finally { if (socks) await socks.close(); }
  });
}

test('un sito che può mandare notifiche non ne manda finché la sua scheda è nascosta', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  // Le notifiche vogliono un'origine sicura: qui il loopback.
  const meta = testServer.html(`<title>NOTIZIE</title><button id="n" style="width:200px;height:60px" onclick="Notification.requestPermission()">Avvisami</button>
    <script>window.__n=[Notification.permission];var n=new Notification('ciao');n.onerror=function(){__n.push('fermata')}</script>`);
  const sito = await openTab(meta);
  await sito.click('#n');
  const si = shell.locator('#permesso-bar .permesso-si');
  await expect(si).toBeEnabled({ timeout: 8000 });
  await si.click();
  await expect.poll(() => sito.evaluate(() => Notification.permission), { timeout: 5000 }).toBe('granted');

  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await inGiudizio(app);
  await expect.poll(() => nascosta(app, 'return wc.executeJavaScript("window.__n")'), { timeout: 8000 }).toEqual(['default', 'fermata']);
  await rispondi(app);
  await inGiudizio(app, 0);
  const comparsa = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript('[document.title, Notification.permission]');
  });
  await expect.poll(comparsa, { timeout: 5000, message: 'comparsa, il permesso vale di nuovo' }).toEqual(['NOTIZIE', 'granted']);
});

// Un indirizzo scritto a schermo senza un collegamento vero, come nelle chat e nelle note: la pagina lo apre da sé al clic.
// `meta`: dove porta; `js`: come la pagina apre.
const INDIRIZZO_SCRITTO = (scritto, js) => `<title>Chat</title><p id="m">Ecco il sito che dicevi: ${scritto} e poi dimmi</p><script>
  document.getElementById('m').addEventListener('click',function(){${js}})</script>`;
const cliccaLaParola = async (page, parola) => {
  const [x, y] = await page.evaluate((p) => {
    const w = document.createTreeWalker(document.getElementById('m'), 4);
    while (w.nextNode()) {
      const da = w.currentNode.nodeValue.indexOf(p);
      if (da < 0) continue;
      const r = document.createRange();
      r.setStart(w.currentNode, da);
      r.setEnd(w.currentNode, da + p.length);
      const b = r.getBoundingClientRect();
      return [b.left + b.width / 2, b.top + b.height / 2];
    }
    return null;
  }, parola);
  await page.mouse.click(x, y);
};
const SCRITTI = {
  'dentro un messaggio': { scritto: (u) => u, js: (u) => `window.open('${u}')` },
  'spezzato in più elementi': { scritto: (u) => `<span>http://</span><b>${u.slice(7)}</b>`, js: (u) => `window.open('${u}')` },
  'in una finestra aperta vuota': { scritto: (u) => u, js: (u) => `var w=window.open('');w.location='${u}'` },
  'in una finestra portata lì quando è già comparsa': { scritto: (u) => u, js: (u) => `var w=window.open('');setTimeout(function(){w.location='${u}'},2000)` },
};
for (const [nome, { scritto, js }] of Object.entries(SCRITTI)) {
  test(`un indirizzo scritto come testo si apre come un collegamento cliccato: ${nome}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'pubblicita');
    const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
    const page = await openTab(testServer.html(INDIRIZZO_SCRITTO(scritto(meta), js(meta)), { pubblico: true }));
    await cliccaLaParola(page, NEGOZIO);
    await expect.poll(() => aperte(app, meta), { timeout: 8000 }).toBe(1);
    expect(await domande(app)).toEqual([]);
  });
}

for (const [nome, parola, dove] of [['se porta da un\'altra parte', NEGOZIO, RETE], ['se il clic è caduto sulle parole accanto', 'dicevi', NEGOZIO]]) {
  test(`una pagina con un indirizzo scritto non salta il giudizio: ${nome}`, async ({ app, openTab, testServer, avvisi }) => {
    await modello(app, 'pubblicita');
    const scritto = su(testServer.html('<title>META</title>'), NEGOZIO);
    const page = await openTab(testServer.html(INDIRIZZO_SCRITTO(scritto, `window.open('${su(scritto, dove)}')`), { pubblico: true }));
    await cliccaLaParola(page, parola);
    await expect(await carta(avvisi, dove)).toBeVisible({ timeout: 8000 });
    expect((await domande(app)).length).toBe(1);
  });
}

test('in incognito una scheda ancora nascosta non lascia niente fra i dati della navigazione normale', async ({ app, shell, testServer }) => {
  await modello(app, 'voluta', { fermo: true });
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { privacy: { incognito: 'anticipo' } } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  const incognito = (fai, arg) => app.evaluate(({ BrowserWindow }, o) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    return w ? new Function('tm', 'arg', o.fai)(w._filoTabs, o.arg) : null;
  }, { fai, arg });
  await expect.poll(() => incognito('return true'), { timeout: 15_000 }).toBe(true);
  // Un sito con un campo password si ricorda sul disco: da qui non deve.
  const meta = su(testServer.html('<title>META</title><form><input type="password" id="p"></form>'), NEGOZIO);
  const url = testServer.html(PULSANTE(meta), { pubblico: true });
  await incognito('tm.openTab(arg)', url);
  await expect.poll(() => app.windows().some((w) => w.url() === url), { timeout: 8000 }).toBe(true);
  await inVista(app, url);
  await app.windows().find((w) => w.url() === url).click('#b');
  await expect.poll(() => incognito('return tm.inGiudizio.length'), { timeout: 5000 }).toBe(1);
  // Quello che la pagina nascosta dice a Filo arriva dalla sua finestra, col segno dell'incognito.
  const mittente = fileURLToPath(new URL('../src/main/mittente.js', import.meta.url));
  await expect.poll(() => app.evaluate(({ webContents }, [u, file]) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
    if (!wc) return null;
    const chi = process.mainModule.require(file).senderInfo({ sender: wc, senderFrame: wc.mainFrame });
    return { incognito: chi.isIncognito, scheda: !!chi.tab, sua: !!(chi.win && chi.win._filoIncognito), nascosta: !!wc._filoInGiudizio };
  }, [meta, mittente]), { timeout: 5000 }).toEqual({ incognito: true, scheda: true, sua: true, nascosta: true });
  await rispondi(app);
  await expect.poll(() => incognito('return tm.inGiudizio.length'), { timeout: 5000 }).toBe(0);
  await expect.poll(() => incognito('return tm.tabs.some((t) => t.view.webContents.getURL() === arg)', meta), { timeout: 5000 }).toBe(true);
  expect(await app.evaluate(async () => JSON.stringify([await globalThis.SN_STORAGE.getRaw('filo_siti_con_campi', []), await globalThis.SN_STORAGE.getRaw('sn_schede_giudizi', null)]))).not.toContain('negozio-finto');
});

test('l\'interruttore sta in Preferenze, con la stima accanto, e si spegne da lì', async ({ app, openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await expect(page.locator('#precaricoVisibili')).toBeChecked({ timeout: 8000 });
  await page.locator('#precaricoVisibili').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: 'tests/.shots/schede-pubblicitarie-preferenze.png' });
  const casella = page.locator('#schedePagineGiudizio');
  await expect(casella).toBeChecked({ timeout: 8000 });
  const riga = page.locator('.sn-toggle-row', { has: casella });
  await expect(riga).toContainText('circa 0,05 $ al mese');
  await casella.click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schedePagine.giudizio), { timeout: 5000 }).toBe(false);
  expect(await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO.attivo())).toBe(false);
});
