// Aiuti delle prove sulle schede in giudizio (#3254): il modello finto e lo stato delle schede nascoste.
// Li usano schede-pubblicitarie.spec.mjs e schede-pubblicitarie-dati.spec.mjs.

import { test as base, expect } from '../fixtures/electron.mjs';

// Il clic dato prima che la pagina abbia disegnato non è un gesto (#3423.1): una prova clicca più in fretta di chiunque.
export const inVista = (app, url) => expect.poll(() => app.evaluate(({ webContents }, u) => {
  const suoi = webContents.getAllWebContents().filter((w) => w.getURL() === u);
  return suoi.length > 0 && suoi.every((w) => (w._filoVuotaFinoA || 0) <= Date.now());
}, url), { timeout: 8000, intervals: [50], message: `${url} ha disegnato` }).toBe(true);

export const test = base.extend({
  openTab: async ({ app, openTab }, use) => {
    await use(async (url) => {
      const page = await openTab(url);
      await inVista(app, page.url());
      return page;
    });
  },
});

export const RETE = 'rete-pubblicitaria.test';
export const NEGOZIO = 'negozio-finto.test';
export const RIQUADRO = 'riquadro-finto.test';

export const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

// `risposta`: quella di ogni giudizio, o null per un modello che non risponde. Le domande restano in `__domande`.
// `fermo`: risponde solo quando la prova chiama `rispondi`. Con un tempo fisso, a macchina carica il giudizio finiva prima
// che la prova avesse guardato la scheda nascosta.
export const modello = (app, risposta, { fermo = false } = {}) => app.evaluate(({ BrowserWindow }, o) => {
  globalThis.__domande = [];
  const via = o.fermo ? new Promise((ok) => { globalThis.__rispondi = ok; }) : null;
  if (o.fermo) globalThis.SN_SCHEDE_GIUDIZIO._perProve.attendi(10 * 60_000);
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
    globalThis.__domande.push(messaggi[1].content);
    if (o.risposta === null) await new Promise(() => {});
    await via;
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
}, { risposta, fermo });

export const rispondi = (app) => app.evaluate(() => globalThis.__rispondi());
export const domande = (app) => app.evaluate(() => globalThis.__domande);

export const stato = (app) => app.evaluate(({ BrowserWindow }) => {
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
export const inGiudizio = (app, quante = 1) => expect.poll(async () => (await stato(app)).nascoste, { timeout: 8000, message: 'schede nascoste in giudizio' }).toBe(quante);
export const aperte = async (app, url) => (await stato(app)).schede.filter((u) => u === url).length;

// `fai`: il corpo di una funzione che riceve la scheda in giudizio (`t`) e il suo webContents (`wc`); null se non ce n'è.
export const nascosta = (app, fai) => app.evaluate(({ BrowserWindow }, corpo) => {
  const [t] = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.inGiudizio;
  return t ? new Function('t', 'wc', corpo)(t, t.view.webContents) : null;
}, fai);
