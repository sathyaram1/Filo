// #3179 — una scheda nuova nasce del colore del tema, non bianca: prima che la pagina arrivi, col tema scuro e col
// chiaro, coi colori personalizzati e dopo un cambio di tema. Un sito senza sfondo resta bianco e leggibile.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const SCURO = '#1e1d1b';
const CHIARO = '#f8f6f0';

// Un sito che risponde dopo `ms`: la scheda resta senza pagina abbastanza a lungo da guardarla. Senza sfondo dichiarato.
async function sitoLento(ms) {
  const server = createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>lento</title></head><body><p style="font-size:40px">Testo del sito</p></body></html>');
    }, req.url.startsWith('/lento') ? ms : 0);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, chiudi: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); } };
}

const impostazioni = (app, partial) => app.evaluate((_e, p) => globalThis.__filoHandlers.applySettingsUpdate(p), partial);

// Apre la scheda nel main e, nello stesso giro, legge il colore che la vista ha avuto alla nascita.
const apri = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const id = tm.openTab(u);
  const t = tm.tabs.find((x) => x.id === id);
  return { id, sfondo: t.view._filoSfondo, caricata: !t.view.webContents.isLoading() };
}, url);

// Il colore di un punto vuoto della scheda, come lo disegna Chromium (null finché non c'è un'immagine).
const pixel = (app, id) => app.evaluate(async ({ BrowserWindow }, idScheda) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const t = tm.tabs.find((x) => x.id === idScheda);
  if (!t) return null;
  // Prima del primo fotogramma Chromium non ha una superficie da copiare (UnknownVizError): si riprova.
  let img = null;
  try { img = await t.view.webContents.capturePage(); } catch (e) { return `senza immagine: ${e.message}`; }
  if (img.isEmpty()) return 'immagine vuota';
  const b = img.resize({ width: 21, height: 21 }).toBitmap();
  // In basso a destra: lì le pagine non hanno contenuto, e il testo del sito sta in alto a sinistra.
  const i = (18 * 21 + 17) * 4;
  return '#' + [b[i + 2], b[i + 1], b[i]].map((n) => n.toString(16).padStart(2, '0')).join('');
}, id);

const coloreVista = (app, id) => app.evaluate(({ BrowserWindow }, idScheda) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.find((x) => x.id === idScheda)?.view._filoSfondo;
}, id);

const coloreFinestra = (app) => app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).getBackgroundColor().toLowerCase().slice(0, 7));

test('tema scuro: la scheda di un sito che tarda è scura finché non arriva, poi il sito è bianco e leggibile', async ({ app }) => {
  const sito = await sitoLento(6000);
  try {
    await impostazioni(app, { theme: 'dark' });
    const t0 = Date.now();
    const { id, sfondo } = await apri(app, `${sito.url}/lento`);
    expect(sfondo).toBe(SCURO);
    // Prima che il sito risponda (Chromium non ha ancora un fotogramma da copiare) la vista resta del tema.
    expect(await attesaSenzaPagina(app, id)).toEqual({ sfondo: SCURO, inCarica: true });
    expect(Date.now() - t0, 'il controllo deve cadere prima della risposta del sito').toBeLessThan(6000);
    // Arrivato il sito: sotto torna il bianco che il sito si aspetta.
    await expect.poll(() => coloreVista(app, id), { timeout: 15000 }).toBe('#ffffff');
    // Il colore della vista diventa lo sfondo di base della pagina: un sito senza sfondo, con la vista scura, è scuro.
    await expect.poll(() => pixel(app, id), { timeout: 5000 }).toBe('#ffffff');
  } finally { await sito.chiudi(); }
});

// Un secondo e mezzo dopo l'apertura, col sito che non ha ancora risposto: colore della vista e stato del caricamento.
async function attesaSenzaPagina(app, id) {
  await new Promise((r) => setTimeout(r, 1500));
  return app.evaluate(({ BrowserWindow }, idScheda) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.id === idScheda);
    return { sfondo: t.view._filoSfondo, inCarica: t.view.webContents.isLoading() };
  }, id);
}

test('tema chiaro: la scheda che tarda è del chiaro di Filo, non del bianco puro né scura', async ({ app }) => {
  const sito = await sitoLento(6000);
  try {
    await impostazioni(app, { theme: 'light' });
    const { id, sfondo } = await apri(app, `${sito.url}/lento`);
    expect(sfondo).toBe(CHIARO);
    expect(await attesaSenzaPagina(app, id)).toEqual({ sfondo: CHIARO, inCarica: true });
  } finally { await sito.chiudi(); }
});

test('pagina interna dalla home col tema scuro: la vista nasce scura, la pagina nasce col tema e coi colori scelti', async ({ app }) => {
  await impostazioni(app, { theme: 'dark', themeTokens: { background: '#2a3b4c' } });
  for (const url of ['filo://downloads/downloads.html', 'filo://preferences/preferences.html']) {
    const { id, sfondo, caricata } = await apri(app, url);
    expect(caricata, `${url}: il colore va letto prima che la pagina finisca di caricarsi`).toBe(false);
    expect(sfondo, url).toBe('#2a3b4c');
    await expect.poll(() => pixel(app, id), { timeout: 10000 }).toBe('#2a3b4c');
  }
  // Il tema che la pagina ha ricevuto senza attesa è quello scelto, coi suoi colori.
  const iniziale = await app.evaluate(({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://preferences/'));
    return wc.executeJavaScript('window.SN_TEMA_INIZIALE');
  });
  expect(iniziale).toMatchObject({ theme: 'dark', themeTokens: { background: '#2a3b4c' } });
});

test('cambio di tema con schede aperte: le viste delle pagine di Filo e la finestra prendono il colore nuovo, il sito no', async ({ app }) => {
  const sito = await sitoLento(0);
  try {
    await impostazioni(app, { theme: 'light' });
    const interna = await apri(app, 'filo://downloads/downloads.html');
    const web = await apri(app, `${sito.url}/subito`);
    await expect.poll(() => coloreVista(app, web.id), { timeout: 10000 }).toBe('#ffffff');
    expect(await coloreVista(app, interna.id)).toBe(CHIARO);
    expect(await coloreFinestra(app)).toBe(CHIARO);

    await impostazioni(app, { theme: 'dark' });
    expect(await coloreVista(app, interna.id)).toBe(SCURO);
    expect(await coloreFinestra(app)).toBe(SCURO);
    expect(await coloreVista(app, web.id)).toBe('#ffffff');

    await impostazioni(app, { themeTokens: { background: '#334455' } });
    expect(await coloreVista(app, interna.id)).toBe('#334455');
    expect(await coloreFinestra(app)).toBe('#334455');
  } finally { await sito.chiudi(); }
});

test.describe('la home già pronta', () => {
  test.use({ riservaNuovaScheda: true });

  test('nasce del colore del tema, lo cambia col tema e la scheda che diventa lo tiene', async ({ app }) => {
    await impostazioni(app, { theme: 'dark' });
    const riserva = () => app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      return tm.riserva.vista ? tm.riserva.vista._filoSfondo : null;
    });
    await expect.poll(riserva, { timeout: 15000 }).toBe(SCURO);
    await impostazioni(app, { theme: 'light' });
    expect(await riserva()).toBe(CHIARO);
    const { id, sfondo } = await apri(app, 'filo://newtab/');
    expect(sfondo).toBe(CHIARO);
    expect(await coloreVista(app, id)).toBe(CHIARO);
  });
});
