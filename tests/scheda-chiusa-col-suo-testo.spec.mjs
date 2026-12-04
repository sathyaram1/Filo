// #1216.1, #1095, #825.5 — l'archivio delle schede chiuse. Una scheda chiusa nell'istante in cui finisce di caricarsi
// entra in archivio col suo testo e si ritrova cercando una sua parola; il testo si legge una volta per caricamento,
// senza il nascosto (un blocco geografico scritto in un elemento nascosto non scatta); «cancella le pagine di ieri»
// propone solo quelle chiuse ieri, e il giudice di una richiesta più fine vede la data di ogni scheda.

import { test, expect } from './fixtures/electron.mjs';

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

test('il testo si legge una volta per caricamento, per archivio e blocco geografico insieme', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now(), limite: limite || T.TETTO }); return leggi(wc, limite); };
  });
  const url = testServer.html(RICETTA('una'), { pubblico: true });
  await openTab(url);
  await new Promise((r) => setTimeout(r, 3000));
  const DEBUG = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return { letture: globalThis.__letture, tabs: tm.tabs.map((t) => ({ url: t.url, wc: t.view && t.view.webContents.getURL(), lt: t._letturaTesto ? t._letturaTesto.url : null, ce: (t.contentExtract || '').slice(0, 30) })) };
  }, url);
  expect(DEBUG).toEqual({ url });
  await expect.poll(() => app.evaluate((u) => globalThis.__letture.filter((l) => l.url === u).length, url), { timeout: 8_000 }).toBeGreaterThan(0);
  // Subito dopo il caricamento una lettura sola; la seconda è il campione ritardato del blocco geografico (+2 s).
  await new Promise((r) => setTimeout(r, 1200));
  expect(await app.evaluate((u) => globalThis.__letture.filter((l) => l.url === u).length, url)).toBe(1);
  await expect.poll(() => app.evaluate((u) => globalThis.__letture.filter((l) => l.url === u).length, url), { timeout: 8_000 }).toBe(2);
  const tab = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.url === u);
    return { estratto: t.contentExtract, geo: t.geoBlock || null };
  }, url);
  expect(tab.estratto).toContain('lievito madre');
  expect(tab.geo).toBe(null);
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
  expect(await app.evaluate((u) => globalThis.__geo.filter((s) => s.url === u).length, nascosta)).toBe(0);

  const visibile = testServer.html(`<!doctype html><title>Video bloccato</title><p>${FRASE}</p>`);
  await openTab(visibile);
  await expect.poll(() => app.evaluate((u) => globalThis.__geo.filter((s) => s.url === u).length, visibile), { timeout: 8_000 }).toBe(1);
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
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: 'le ricette di cucina di ieri' }));
  expect(r.ok).toBe(true);
  expect(r.results.map((x) => x.title)).toEqual(['Cucina ieri']);
  const visto = await app.evaluate(() => globalThis.__giudice.join('\n'));
  expect(visto).toMatch(/Adesso: /);
  expect(visto).toMatch(/Cucina oggi · cucina\.test · chiusa /);
});
