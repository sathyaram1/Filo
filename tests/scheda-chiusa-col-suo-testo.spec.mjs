// #1216.1, #1095, #825.5 — l'archivio delle schede chiuse. Una scheda chiusa nell'istante in cui finisce di caricarsi
// entra in archivio col suo testo e si ritrova cercando una sua parola; il testo si legge una volta per caricamento,
// senza il nascosto (un blocco geografico scritto in un elemento nascosto non scatta); «cancella le pagine di ieri»
// propone solo quelle chiuse ieri, e il giudice di una richiesta più fine vede la data di ogni scheda.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { campoRicerca } from './helpers/tastiHome.mjs';

// Un server con un'immagine che arriva dopo 6 s: la scheda resta «in caricamento» finché non la chiudi.
async function serverLento() {
  const pagine = new Map();
  const server = createServer((req, res) => {
    const id = req.url.replace(/^\//, '').split('?')[0];
    if (id === 'lenta.png') { setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(); } catch (_) {} }, 6000); return; }
    const p = pagine.get(id);
    if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(p);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  let n = 0;
  return {
    html(body) { const id = `p${++n}`; pagine.set(id, body); return `http://sito-pubblico.test:${port}/${id}`; },
    chiudi() { try { server.closeAllConnections?.(); } catch (_) {} server.close(); },
  };
}

// Apre la pagina e la chiude quando `evento` arriva, dopo `dopoMs`.
async function apriEChiudiA(app, url, evento, dopoMs = 0) {
  await app.evaluate(async ({ BrowserWindow }, { u, ev, ms }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(u);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once(ev, ok));
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    tm.closeTab(t.id, { via: 'prova' });
  }, { u: url, ev: evento, ms: dopoMs });
}

const RICETTA = (n) => `<!doctype html><html><head><title>Pane ${n}</title></head><body>`
  + '<header>Menu</header><main><h1>Il pane in casa</h1><p>Farina, acqua, lievito madre e sale: impasta e lascia lievitare.</p></main>'
  + '</body></html>';

// Apre la pagina e la chiude dentro il suo did-finish-load: prima che qualunque lettura a fine caricamento finisca.
async function apriEChiudiSubito(app, url) {
  return app.evaluate(async ({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(u);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((x) => x.id === tab);
    await new Promise((ok) => {
      t.view.webContents.once('did-finish-load', () => { tm.closeTab(t.id, { via: 'prova' }); ok(); });
    });
    return t.id;
  }, url);
}

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, snippet: e.snippet || '', closedAt: e.closedAt })));

test('dieci schede chiuse appena caricate: ognuna ha il suo testo in archivio e si ritrova cercando «lievito»', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const N = 10;
  for (let i = 0; i < N; i++) await apriEChiudiSubito(app, testServer.html(RICETTA(i), { pubblico: true }));

  await expect.poll(async () => (await voci(app)).filter((v) => /^Pane \d+$/.test(v.title) && v.snippet.includes('lievito')).length,
    { timeout: 15_000 }).toBe(N);
  for (const v of (await voci(app)).filter((x) => /^Pane \d+$/.test(x.title))) {
    expect(v.snippet).toContain('lievito madre');
    expect(v.snippet).not.toBe(v.title);
  }

  // La ricerca della home (il filo) trova le schede chiuse per una parola del loro testo, non del titolo.
  const home = await openTab('filo://newtab/');
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_cerca', q: 'lievito' }));
  const trovate = (r.pagine || []).filter((p) => /^Pane \d+$/.test(p.titolo || ''));
  expect(trovate.length).toBe(N);
  for (const p of trovate) expect(p.estratto || '').toContain('lievito');
});

test('chiusa mentre carica ancora o dopo che lo script l\'ha disegnata: in archivio c\'è la pagina com\'era alla chiusura', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const srv = await serverLento();
  try {
    for (let i = 0; i < 5; i++) {
      const u = srv.html(`<!doctype html><title>Focaccia ${i}</title><body><main><h1>Focaccia</h1><p>Farina, acqua, lievito madre e olio.</p><img src="/lenta.png"></main></body>`);
      await apriEChiudiA(app, u, 'dom-ready');
    }
    await expect.poll(async () => (await voci(app)).filter((v) => /^Focaccia \d$/.test(v.title) && v.snippet.includes('lievito')).length,
      { timeout: 15_000 }).toBe(5);
  } finally { srv.chiudi(); }

  const u = testServer.html(`<!doctype html><title>Ricettario</title><body><div id="app">Caricamento…</div>
    <script>window.addEventListener('load', () => setTimeout(() => { document.getElementById('app').innerHTML = '<main><h1>Pizza</h1><p>Impasto con lievito madre, riposo di una notte.</p></main>'; }, 300));</script></body>`, { pubblico: true });
  await apriEChiudiA(app, u, 'did-finish-load', 1000);
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Ricettario').map((v) => v.snippet).join('|'),
    { timeout: 10_000 }).toContain('lievito madre');
});

test('il testo si legge una volta per caricamento, per archivio e blocco geografico insieme', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now(), limite: limite || T.TETTO }); return leggi(wc, limite); };
  });
  const url = testServer.html(RICETTA('una'), { pubblico: true });
  await openTab(url);
  const letture = () => app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url);
  await expect.poll(letture, { timeout: 8_000 }).toBeGreaterThan(0);
  // Subito dopo il caricamento una lettura sola; la seconda è il campione ritardato del blocco geografico (+2 s).
  await new Promise((r) => setTimeout(r, 1200));
  expect(await letture()).toBe(1);
  await expect.poll(letture, { timeout: 8_000 }).toBe(2);
  const tab = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.url === u);
    return { estratto: t.contentExtract, geo: t.geoBlock || null };
  }, url);
  expect(tab.estratto).toContain('lievito madre');
  expect(tab.geo).toBe(null);

  // Un riquadro che la pagina aggiunge dopo il caricamento (pubblicità, video incorporato) non è un caricamento nuovo (#1812.1).
  const riquadro = testServer.html('<!doctype html><title>Pubblicità</title><p>Compra il forno</p>', { pubblico: true });
  const conRiquadro = testServer.html(`<!doctype html><title>Pane col riquadro</title><body><main><p>Farina, acqua, lievito madre e sale.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { const f = document.createElement('iframe'); f.src = ${JSON.stringify(riquadro)}; document.body.appendChild(f); }, 300));</script></body>`, { pubblico: true });
  await openTab(conRiquadro);
  const lettureR = () => app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, conRiquadro);
  await expect.poll(lettureR, { timeout: 8_000 }).toBeGreaterThan(0);
  // Il riquadro è arrivato e ha finito di caricare prima di contare.
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.url === u);
    return t ? t.view.webContents.mainFrame.frames.length : 0;
  }, conRiquadro), { timeout: 5_000 }).toBe(1);
  await new Promise((r) => setTimeout(r, 700));
  expect(await lettureR()).toBe(1);
});

test('il corpo della pagina in un contenitore senza riquadro suo (display: contents): la scheda chiusa ha il suo testo e si ritrova', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  // Il modello base di SvelteKit: niente parte principale marcata, tutto dentro un div «display: contents».
  const u = testServer.html(`<!doctype html><html><head><title>Ciabatta</title></head><body>
    <div style="display: contents"><h1>Ciabatta fatta in casa</h1><p>Biga, acqua e lievito madre: una notte di riposo.</p></div></body></html>`, { pubblico: true });
  await apriEChiudiA(app, u, 'did-finish-load', 500);
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Ciabatta').map((v) => v.snippet).join('|'),
    { timeout: 10_000 }).toContain('lievito madre');
  const home = await openTab('filo://newtab/');
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_cerca', q: 'biga' }));
  expect((r.pagine || []).map((p) => p.titolo)).toContain('Ciabatta');
});

test('un testo di blocco geografico nascosto non fa scattare il blocco; lo stesso testo visibile sì', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__geo = [];
    globalThis.SN_GEOBLOCK.onDetected((s) => globalThis.__geo.push(s));
  });
  const FRASE = 'This video is not available in your country';
  const nascosta = testServer.html(`<!doctype html><title>Video del giorno</title><h1>Video del giorno</h1>
    <div style="display:none">${FRASE}</div><div hidden>${FRASE}</div><template><p>${FRASE}</p></template>
    <div style="visibility:hidden">${FRASE}</div><p>Guarda il video.</p>`);
  await openTab(nascosta);
  // Due campioni (subito e a +2 s): si aspetta il secondo prima di dire che non è scattato.
  await new Promise((r) => setTimeout(r, 3000));
  const segnali = (url) => app.evaluate((_e, u) => globalThis.__geo.filter((s) => s.url === u).length, url);
  expect(await segnali(nascosta)).toBe(0);

  const visibile = testServer.html(`<!doctype html><title>Video bloccato</title><p>${FRASE}</p>`);
  await openTab(visibile);
  await expect.poll(() => segnali(visibile), { timeout: 8_000 }).toBe(1);

  // L'avviso nel lettore sopra un articolo lungo, fuori dalla parte principale: scatta anche lui.
  const lungo = Array.from({ length: 60 }, (_, i) => `<p>Paragrafo ${i}: il consiglio comunale ha discusso a lungo del bilancio, delle strade e delle scuole.</p>`).join('');
  const sopra = testServer.html(`<!doctype html><title>Il consiglio comunale</title><header><nav>Home Cronaca Sport</nav></header>
    <div class="player"><p>${FRASE}</p></div><main><h1>Il consiglio comunale</h1>${lungo}</main>`, { pubblico: true });
  await openTab(sopra);
  await expect.poll(() => segnali(sopra), { timeout: 8_000 }).toBe(1);
});

async function semina(app, schede) {
  await app.evaluate(async (_e, lista) => {
    for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s);
  }, schede);
}

const giorno = (deltaGiorni, ore) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + deltaGiorni, ore, 0).toISOString();
};

test('«cancella dall\'archivio le pagine di ieri» propone solo quelle chiuse ieri, anche col riassunto spento', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await semina(app, [
    { url: 'https://oggi-uno.test/', title: 'Oggi uno', closedAt: giorno(0, 0) },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: giorno(-1, 9) },
    { url: 'https://ieri-due.test/', title: 'Ieri due', closedAt: giorno(-1, 23) },
    { url: 'https://vecchia.test/', title: 'Due giorni fa', closedAt: giorno(-2, 12) },
  ]);
  const home = await openTab('filo://newtab/');
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: 'cancella dall\'archivio le pagine di ieri' }));
  expect(r.ok).toBe(true);
  expect(r.results.map((x) => x.title).sort()).toEqual(['Ieri due', 'Ieri uno']);
  // Le parole che dicono cosa l'utente ci ha fatto non sono l'argomento della richiesta.
  for (const q of ['cancella le pagine che ho chiuso ieri', 'cancella le pagine che ho visitato ieri', 'elimina quelle che ho visto ieri', 'togli le schede che ho aperto ieri']) {
    const x = await home.evaluate((query) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query }), q);
    expect(x.results.map((y) => y.title).sort(), q).toEqual(['Ieri due', 'Ieri uno']);
  }

  // La finestra che il modello della chat legge nella richiesta («l'altro ieri») vale allo stesso modo.
  const d = new Date();
  const g = (n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const r2 = await home.evaluate((p) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: 'le pagine dell\'altro ieri', periodo: p }), { da: g(-2), a: g(-2) });
  expect(r2.results.map((x) => x.title)).toEqual(['Due giorni fa']);
});

test('una richiesta per tempo e per argomento: il giudice vede la data di ogni scheda e quella di adesso', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      riassuntoSchede: { enabled: true },
    });
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => ({ vectors: texts.map(() => [0.5, 0.2, 0.9, 0.1]) });
    globalThis.__giudice = [];
    // Il giudice finto prende le righe di cucina chiuse nel giorno che il contesto chiama ieri.
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => {
      const testo = messages.map((m) => m.content).join('\n');
      if (!/eliminare dall'archivio/.test(testo)) return { text: '{}', provider: 'openrouter', model: 'stub', usage: {} };
      globalThis.__giudice.push(testo);
      const adesso = /Adesso: \S+ (\d+ \S+ \d+)/.exec(testo);
      const oggi = adesso ? adesso[1] : '';
      const presi = [];
      for (const m of testo.matchAll(/#(\d+) ([^\n]*) · chiusa \S+ (\d+ \S+ \d+)/g)) {
        if (/cucina/i.test(m[2]) && m[3] !== oggi) presi.push(Number(m[1]));
      }
      return { text: JSON.stringify({ pertinenti: presi }), provider: 'openrouter', model: 'stub', usage: {} };
    };
  });
  await semina(app, [
    { url: 'https://cucina.test/a', title: 'Cucina oggi', closedAt: giorno(0, 0) },
    { url: 'https://cucina.test/b', title: 'Cucina ieri', closedAt: giorno(-1, 10) },
    { url: 'https://treni.test/', title: 'Treni ieri', closedAt: giorno(-1, 11) },
  ]);
  const home = await openTab('filo://newtab/');
  // «di ieri» è una finestra: al giudice vanno solo le schede chiuse ieri.
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: 'le ricette di cucina di ieri' }));
  expect(r.ok).toBe(true);
  expect(r.results.map((x) => x.title)).toEqual(['Cucina ieri']);
  let visto = await app.evaluate(() => globalThis.__giudice.join('\n'));
  expect(visto).toMatch(/Cucina ieri · cucina\.test · chiusa /);
  expect(visto).not.toMatch(/Cucina oggi/);

  // Un giorno della settimana non diventa una finestra: il giudice le vede tutte, con la data di ognuna e quella di adesso.
  await app.evaluate(() => { globalThis.__giudice = []; });
  const d = new Date();
  const ieriNome = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).toLocaleDateString('it-IT', { weekday: 'long' });
  const r2 = await home.evaluate((q) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: q }), `le ricette di cucina di ${ieriNome}`);
  expect(r2.results.map((x) => x.title)).toEqual(['Cucina ieri']);
  visto = await app.evaluate(() => globalThis.__giudice.join('\n'));
  expect(visto).toMatch(/Adesso: /);
  expect(visto).toMatch(/Cucina oggi · cucina\.test · chiusa /);
});

test('3000 schede chiuse: nella home ce n\'è un primo schermo di righe, scorrendo arrivano le altre, la ricerca non le rifà', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const N = 3000;
  await app.evaluate(async (_e, n) => {
    const base = Date.now() - n * 60_000;
    const voci = Array.from({ length: n }, (_, i) => ({
      id: `tante-${i}`, url: `https://sito-${i}.test/pagina`, title: `Pagina ${i}`,
      openedAt: new Date(base + i * 60_000 - 30_000).toISOString(), closedAt: new Date(base + i * 60_000).toISOString(),
    }));
    await globalThis.SN_ARCHIVED_TABS.importa(voci);
    await globalThis.SN_SCHEDE_NEL_FILO({ unaVolta: false });
  }, N);
  const t0 = Date.now();
  const home = await openTab('filo://newtab/');
  await expect(home.locator('.dash-pagine').first()).toBeAttached({ timeout: 15_000 });
  const aperturaMs = Date.now() - t0;
  const conta = () => home.evaluate(() => ({
    righe: document.querySelectorAll('.dash-pagina').length,
    gruppi: document.querySelectorAll('.dash-pagine').length,
  }));
  const prima = await conta();
  expect(prima.righe).toBeLessThanOrEqual(prima.gruppi * 60);
  expect(prima.righe).toBeLessThan(400);

  // Il gruppo più grande, aperto: un primo schermo di righe; in fondo all'elenco arrivano le altre.
  const grande = await home.evaluate(() => {
    const g = [...document.querySelectorAll('.dash-pagine')].sort((a, b) => b._gruppo.pagine.length - a._gruppo.pagine.length)[0];
    g.dataset.prova = 'grande';
    return g._gruppo.pagine.length;
  });
  const gruppo = home.locator('.dash-pagine[data-prova="grande"]');
  await gruppo.locator('.dash-pagine-testa').click();
  const righe = () => gruppo.locator('.dash-pagina').count();
  expect(await righe()).toBe(Math.min(60, grande));
  await home.screenshot({ path: 'tests/.shots/home-tante-schede-chiuse.png' });
  if (grande > 60) {
    await gruppo.locator('.dash-pagine-altre').scrollIntoViewIfNeeded();
    await expect.poll(righe, { timeout: 5_000 }).toBeGreaterThan(60);
  }

  // Digitando nella ricerca le righe del filo restano gli stessi elementi, e i risultati arrivano in fretta.
  await home.evaluate(() => { for (const a of document.querySelectorAll('.dash-pagina')) a._segnata = true; });
  const campo = await campoRicerca(home);
  const t1 = Date.now();
  await campo.pressSequentially('pagina 29', { delay: 30 });
  await expect(home.locator('#cercaRisultati .dash-cerca-voce').first()).toBeVisible({ timeout: 10_000 });
  const ricercaMs = Date.now() - t1;
  const dopo = await home.evaluate(() => [...document.querySelectorAll('.dash-pagina')].every((a) => a._segnata === true));
  expect(dopo).toBe(true);
  console.log(`[misura #1095] ${N} schede: home in ${aperturaMs} ms, righe ${prima.righe} in ${prima.gruppi} gruppi, gruppo più grande ${grande}, ricerca in ${ricercaMs} ms`);
  expect(ricercaMs).toBeLessThan(5_000);
});
