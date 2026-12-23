// #3254 — una scheda che la pagina apre col clic dell'utente resta nascosta finché un modello dice se è pubblicità.
// Il modello è finto; le regole di domanda e memoria: tests/unit/schedeGiudizio.test.mjs.

import { test, expect } from './fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
const RIQUADRO = 'riquadro-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO, RIQUADRO] });

const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

// `risposta`: quella di ogni giudizio, o null per un modello che non risponde. Le domande restano in `__domande`.
const modello = (app, risposta, { ritardo = 0 } = {}) => app.evaluate(({ BrowserWindow }, o) => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
    globalThis.__domande.push(messaggi[1].content);
    if (o.risposta === null) await new Promise(() => {});
    if (o.ritardo) await new Promise((ok) => setTimeout(ok, o.ritardo));
    return o.risposta;
  });
  // Tutto quello che la barra mostra da qui in poi, anche per un attimo.
  globalThis.__viste = new Set();
  globalThis.__nascoste = new Set();
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const vero = tm._broadcast.bind(tm);
  tm._broadcast = (...a) => { for (const t of tm.tabs) globalThis.__viste.add(t.id); return vero(...a); };
  const inizia = tm._iniziaGiudizio.bind(tm);
  tm._iniziaGiudizio = (t, ...a) => { globalThis.__nascoste.add(t.id); return inizia(t, ...a); };
}, { risposta, ritardo });
const domande = (app) => app.evaluate(() => globalThis.__domande);
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const di = (t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } };
  return {
    schede: tm.tabs.map(di),
    davanti: di(tm.tabs.find((t) => t.id === tm.activeId)),
    nascoste: tm.inGiudizio.length,
    maiNascoste: globalThis.__nascoste.size,
    nascosteViste: [...globalThis.__nascoste].filter((id) => globalThis.__viste.has(id)).length,
  };
});
const aperte = async (app, url) => (await stato(app)).schede.filter((u) => u === url).length;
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
  await modello(app, 'voluta', { ritardo: 500 });
  const paga = su(testServer.html('<title>PAGAMENTO</title><script>setTimeout(function(){opener.postMessage("pagato","*")},50)</script>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Carrello</title><button id="b" style="width:200px;height:60px">Paga ora</button><script>
    window.__msg=[];addEventListener('message',function(e){window.__msg.push(e.data)});
    document.getElementById('b').addEventListener('click',function(){window.__w=window.open(${JSON.stringify(paga)})})</script>`, { pubblico: true }));
  await page.click('#b');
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

// Tutto quello che una pagina può fare senza che la si guardi.
const INVADENTE = (scarico, altra) => `<title>INVADENTE</title><script>
  var a=new AudioContext();var o=a.createOscillator();o.connect(a.destination);o.start();
  setTimeout(function(){location.href=${JSON.stringify(scarico)}},50);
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
  await modello(app, 'pubblicita', { ritardo: 1200 });
  await spia(app);
  const scarico = testServer.asset('contenuto', 'application/x-prova');
  const altra = su(testServer.html('<title>ALTRA</title>'), NEGOZIO);
  const ad = su(testServer.html(INVADENTE(scarico, altra)), RETE);
  const page = await openTab(testServer.html(PULSANTE(ad), { pubblico: true }));
  const prima = (await stato(app)).schede;
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 5000 }).toBe(1);
  await page.waitForTimeout(800);
  const muta = await app.evaluate(() => globalThis.__wcNascosto.isAudioMuted());
  expect(muta).toBe(true);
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
  await modello(app, 'voluta', { ritardo: 900 });
  await spia(app);
  const scarico = testServer.asset('contenuto', 'application/x-prova');
  const meta = su(testServer.html(`<title>RICEVUTA</title><script>setTimeout(function(){location.href=${JSON.stringify(scarico)}},50)</script>`), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 5000 }).toBe(1);
  await page.waitForTimeout(400);
  expect(await scaricati(shell)).toBe(0);
  expect((await stato(app)).nascosteViste).toBe(0);
  // La scheda di passaggio si richiude da sé quando parte il file, come senza giudizio (shared/downloadTabs.js).
  await expect.poll(() => scaricati(shell), { timeout: 8000 }).toBe(1);
  expect(await stato(app)).toMatchObject({ nascoste: 0, nascosteViste: 1 });
  await expect.poll(() => visitata(app, meta), { timeout: 8000 }).toBe(true);
});

test('se intanto l\'utente passa a un\'altra scheda, quella voluta compare dietro', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', { ritardo: 1000 });
  const altra = testServer.html('<title>ALTRA</title>', { pubblico: true });
  await openTab(altra);
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(PULSANTE(meta), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 5000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u).id);
  }, altra);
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
    await page.evaluate(() => { if (!window.__log) { window.__log = []; for (const t of ['mousemove', 'mousedown', 'mouseup', 'click']) document.addEventListener(t, (e) => window.__log.push(`${t}@${Math.round(performance.now())}`), true); } window.__log.push('--'); });
    const c = await Promise.race([page.click(sel).then(() => 'ok'), page.waitForTimeout(6000).then(() => 'APPESO')]);
    if (c === 'APPESO') {
      const entroPoco = (p, t = 4000) => Promise.race([p.catch((e) => `err ${e.message}`), new Promise((ok) => setTimeout(() => ok('MUTO'), t))]);
      console.log('MAIN', sel, n, JSON.stringify(await entroPoco(stato(app))), JSON.stringify(await entroPoco(domande(app))));
      console.log('PROC', JSON.stringify(await entroPoco(app.evaluate(({ webContents, app: a }) => [webContents.getAllWebContents().map((w) => [w.id, w.getOSProcessId(), w.getURL().slice(0, 90), w.isCurrentlyAudible(), w.isLoading()]), a.getAppMetrics().map((m) => [m.pid, m.type, Math.round(m.cpu.percentCPUUsage)])]))));
      console.log('PAGINA', JSON.stringify(await entroPoco(page.evaluate(() => [window.__log, performance.now(), document.hasFocus(), document.visibilityState]))));
      console.log('VIAMAIN', JSON.stringify(await entroPoco(app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript('JSON.stringify(window.__log)'); }))));
      if (Date.now()) throw new Error('appeso');
      await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents; for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 30, y: 30, button: 'left', clickCount: 1 }); });
      await page.waitForTimeout(1500);
      console.log('DOPO', JSON.stringify(await page.evaluate(() => window.__log)), JSON.stringify(await stato(app)));
      throw new Error('appeso');
    }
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
  await app.windows().find((w) => w.url() === url).click('#b');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.tabs
    .map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } })), { timeout: 8000 }).toContain(meta);
  expect(await domande(app)).toEqual([]);
});

test('la pagina che chiude la sua finestra ancora nascosta non lascia niente', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', { ritardo: 1200 });
  const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="var w=window.open('${meta}');setTimeout(function(){w.close()},300)">apri</button>`, { pubblico: true }));
  const prima = (await stato(app)).schede;
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).maiNascoste, { timeout: 5000 }).toBe(1);
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 5000 }).toBe(0);
  await page.waitForTimeout(1500);
  expect((await stato(app)).schede).toEqual(prima);
});

test('l\'interruttore sta in Preferenze, con la stima accanto, e si spegne da lì', async ({ app, openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await expect(page.locator('#precaricoVisibili')).toBeChecked({ timeout: 8000 });
  await page.locator('#precaricoVisibili').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: 'tests/.shots/schede-pubblicitarie-preferenze.png' });
  const casella = page.locator('#schedePagineGiudizio');
  await expect(casella).toBeChecked({ timeout: 8000 });
  const riga = page.locator('.sn-toggle-row', { has: casella });
  await expect(riga).toContainText('circa 0,03 $ al mese');
  await casella.click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schedePagine.giudizio), { timeout: 5000 }).toBe(false);
  expect(await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO.attivo())).toBe(false);
});
