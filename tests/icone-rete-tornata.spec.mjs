// #1273.12 — le icone delle voci senza copia e la connessione che manca: Filo aperto su un Wi-Fi che non porta fuori le
// richiede appena una scheda riceve di nuovo la sua icona, e il segnale vero della barra fa contare il guasto della
// connessione come tale. I siti sono un server locale che fa da portale d'accesso quando la prova lo accende.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['controllo-vivo.test', 'link-attesa.test', 'rete-tornata.test', 'accedi.wifi-hotel.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function rete({ iconaDelPortale = false } = {}) {
  const stato = { portale: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const porta = server.address().port;
    stato.richieste.push(`${host}${req.url}`);
    if (host === 'accedi.wifi-hotel.test') {
      if (iconaDelPortale && req.url === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Accedi al Wi-Fi</title><body>Accedi</body>');
      return;
    }
    // Il Wi-Fi dell'albergo: ogni richiesta finisce sulla pagina d'accesso.
    if (stato.portale) { res.writeHead(302, { location: `http://accedi.wifi-hotel.test:${porta}/` }); res.end(); return; }
    if (req.url === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Pagina</title><link rel="icon" href="/favicon.ico"></head><body>ok</body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

async function attrezzi(app) {
  const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
  const aggiungi = (voci) => app.evaluate(async (_e, { chiave, voci }) => {
    const r = await chrome.storage.local.get(chiave);
    await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []), ...voci] });
  }, { chiave: STORAGE_KEYS.SAVED_PAGES, voci });
  const voce = (id) => app.evaluate(async (_e, i) => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === i), id);
  return { aggiungi, voce };
}

// Un sito che ha già dato l'icona: è il controllo della connessione, e la sua copia nasce senza rete.
async function controllo(app, aggiungi, voce, p) {
  await aggiungi([{ id: 'controllo', url: `http://controllo-vivo.test:${p}/a`, title: 'Controllo', favicon: `data:image/png;base64,${PNG.toString('base64')}`, savedAt: '2026-12-01T10:00:00.000Z' }]);
  await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
  await expect.poll(async () => (await voce('controllo'))?.favicon, { timeout: 15_000 }).toMatch(/^filo:\/\/icone\//);
}

test('aperto su un Wi-Fi che non porta fuori: appena una scheda riceve la sua icona, il link rimandato prende la sua senza aspettare ore', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const s = await rete();
  const p = s.porta;
  try {
    const { aggiungi, voce } = await attrezzi(app);
    await controllo(app, aggiungi, voce, p);

    // Un link salvato già rimandato tre volte da un guasto, ora da richiedere: Filo è appena stato aperto sul portale.
    await aggiungi([{ id: 'attesa', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 3, iconaRiprova: Date.now() - 1000, savedAt: '2026-12-02T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    const dopoGuasto = await voce('attesa');
    expect(dopoGuasto.favicon).toBe('');
    expect(dopoGuasto.iconaRiprova - Date.now(), 'senza aver visto la rete il guasto conta: la voce aspetta ore').toBeGreaterThan(10 * 60 * 60 * 1000);

    // L'utente accede al Wi-Fi e apre una pagina che mostra la sua icona: senza nessun altro giro, il link prende la sua.
    s.stato.portale = false;
    const inizio = Date.now();
    await openTab(`http://rete-tornata.test:${p}/`);
    await expect.poll(async () => (await voce('attesa'))?.favicon, { timeout: 20_000, message: 'tornata la rete il link aspetta ancora le sue ore' })
      .toMatch(/^filo:\/\/icone\//);
    console.log(`icona del link arrivata ${Date.now() - inizio} ms dopo l'apertura della scheda`);
    expect(s.stato.richieste).toContain('link-attesa.test/favicon.ico');
  } finally {
    await s.close();
  }
});

const iconaScheda = (app, re) => app.evaluate(({ BrowserWindow }, src) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)
  ._filoTabs.tabs.some((t) => new RegExp(src).test(t.url) && !!t.favicon), re);

test('la pagina d’accesso del Wi-Fi con la sua icona non spende la ripartenza: dopo l’accesso il link rimandato prende la sua', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const s = await rete({ iconaDelPortale: true });
  const p = s.porta;
  try {
    const { aggiungi, voce } = await attrezzi(app);
    await controllo(app, aggiungi, voce, p);
    await aggiungi([{ id: 'attesa', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 3, iconaRiprova: Date.now() - 1000, savedAt: '2026-12-02T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    expect((await voce('attesa')).iconaRiprova - Date.now()).toBeGreaterThan(10 * 60 * 60 * 1000);

    // Per accedere l'utente apre la pagina dell'albergo, che ha la sua icona; il giro che l'icona fa partire finisce.
    s.stato.richieste.length = 0;
    await openTab(`http://accedi.wifi-hotel.test:${p}/`);
    await expect.poll(() => iconaScheda(app, 'accedi\\.wifi-hotel\\.test'), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => s.stato.richieste.includes('link-attesa.test/favicon.ico'), { timeout: 15_000 }).toBe(true);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    expect((await voce('attesa')).favicon).toBe('');

    // Accede al Wi-Fi e apre una pagina che mostra la sua icona.
    s.stato.portale = false;
    const inizio = Date.now();
    await openTab(`http://rete-tornata.test:${p}/dopo`);
    await expect.poll(async () => (await voce('attesa'))?.favicon, { timeout: 25_000, message: 'dopo l’accesso il link aspetta ancora le sue ore' })
      .toMatch(/^filo:\/\/icone\//);
    console.log(`icona del link arrivata ${Date.now() - inizio} ms dopo l'apertura della scheda`);
  } finally {
    await s.close();
  }
});

test('dopo che una scheda ha avuto la sua icona, un portale che fa fallire ogni sito non conta come guasto dei siti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const s = await rete();
  const p = s.porta;
  try {
    const { aggiungi, voce } = await attrezzi(app);
    s.stato.portale = false;
    await controllo(app, aggiungi, voce, p);

    // Con la rete una scheda riceve la sua icona dalla strada vera della barra.
    await openTab(`http://rete-tornata.test:${p}/`);
    await expect.poll(() => s.stato.richieste.includes('rete-tornata.test/favicon.ico'), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)
      ._filoTabs.tabs.some((t) => /rete-tornata\.test/.test(t.url) && t.favicon)), { timeout: 15_000 }).toBe(true);

    // Poi il portale. Il link fallito adesso (così il giro d'avvio non lo forza) torna da chiedere dieci minuti dopo.
    s.stato.portale = true;
    const riprova = Date.now() + 10 * 60 * 1000;
    await aggiungi([{ id: 'guasto', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 1, iconaRiprova: riprova, savedAt: '2026-12-02T10:00:00.000Z' }]);
    s.stato.richieste.length = 0;
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 11 * 60 * 1000 }).completa());
    expect(s.stato.richieste, 'il sito che rispondeva doveva dire se manca la connessione').toContain('controllo-vivo.test/favicon.ico');
    const v = await voce('guasto');
    expect(v.iconaTentativi, 'il guasto della connessione è contato come un guasto del sito').toBe(1);
    expect(v.iconaRiprova).toBe(riprova);
  } finally {
    await s.close();
  }
});
