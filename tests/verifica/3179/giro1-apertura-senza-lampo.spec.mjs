// Verifica #3179, giro 1: una pagina interna aperta in una scheda nuova nasce col colore e col tema scelti, senza
// passare da un altro (il tema la pagina lo ha già al suo primo fotogramma), e un sito senza sfondo resta leggibile.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage } from '../../helpers/copione.mjs';

const impostazioni = (app, p) => app.evaluate((_e, x) => globalThis.__filoHandlers.applySettingsUpdate(x), p);

// Prima degli script di ogni documento nuovo (protocollo del debugger): il tema della pagina a ogni cambio e al primo
// fotogramma (il primo requestAnimationFrame cade subito prima del primo disegno). Più il colore della vista alla nascita.
const SPIA = `(() => {
  if (!/^filo:/.test(location.href)) return;
  const log = []; window.__temi = log; let fotogrammi = 0;
  const segna = (perche) => log.push({ perche, fotogrammi, tema: document.documentElement ? document.documentElement.getAttribute('data-sn-theme') : null });
  const giro = () => { fotogrammi++; if (fotogrammi === 1) segna('primo fotogramma'); if (fotogrammi < 20) requestAnimationFrame(giro); };
  requestAnimationFrame(giro);
  // A questo punto <html> non c'è ancora: si guarda tutto il documento.
  new MutationObserver(() => segna('cambio')).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-sn-theme'] });
})();`;

const spia = (app) => app.evaluate(({ app: eapp, BrowserWindow }, sorgente) => {
  globalThis.__nascite = [];
  if (globalThis.__spiaAttiva) return;
  globalThis.__spiaAttiva = true;
  eapp.on('web-contents-created', (_e, wc) => {
    try {
      wc.debugger.attach('1.3');
      wc.debugger.sendCommand('Page.enable').catch(() => {});
      wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: sorgente }).catch(() => {});
    } catch (_) {}
    setImmediate(() => {
      for (const w of BrowserWindow.getAllWindows()) {
        const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.view && x.view.webContents === wc);
        if (t) globalThis.__nascite.push({ id: t.id, sfondo: t.view._filoSfondo || null });
      }
    });
  });
}, SPIA);

const temiDellaScheda = (app, re) => app.evaluate(async ({ BrowserWindow }, src) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const t = tm.tabs.find((x) => new RegExp(src).test(x.view.webContents.getURL()));
  if (!t) return null;
  const nascita = globalThis.__nascite.find((n) => n.id === t.id) || null;
  const temi = await t.view.webContents.executeJavaScript('window.__temi || null');
  return { nascita: nascita && nascita.sfondo, temi };
}, re.source);

const apri = (app, url) => app.evaluate(({ BrowserWindow }, u) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.openTab(u), url);

// La spia si registra dopo che la prima navigazione è già partita: il documento si guarda ricaricato, che rifà lo stesso
// cammino (preload, poi lo script d'avvio della pagina).
async function nasceCol(app, re, tema, sfondo) {
  await expect.poll(() => app.evaluate(({ BrowserWindow }, src) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => new RegExp(src).test(x.view.webContents.getURL()));
    if (!t || t.view.webContents.isLoading()) return false;
    t.view.webContents.reload();
    return true;
  }, re.source), { timeout: 15_000 }).toBe(true);
  let r = null;
  await expect.poll(async () => { r = await temiDellaScheda(app, re); return Boolean(r && r.temi && r.temi.some((x) => x.fotogrammi >= 1)); },
    { timeout: 15_000 }).toBe(true).catch((e) => { throw new Error(`${e.message}\nultimo: ${JSON.stringify(r)}`); });
  expect(r.nascita, 'colore della vista alla nascita').toBe(sfondo);
  expect(r.temi.find((x) => x.perche === 'primo fotogramma'), JSON.stringify(r.temi)).toMatchObject({ tema });
  expect(r.temi.filter((x) => x.tema && x.tema !== tema), `mai un altro tema: ${JSON.stringify(r.temi)}`).toEqual([]);
}

test('tema scuro col sistema chiaro: Download dalla home e Cronologia nascono scure, senza passare dal chiaro', async ({ app }) => {
  expect(await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; return nativeTheme.shouldUseDarkColors; })).toBe(false);
  await impostazioni(app, { theme: 'dark' });
  const home = await newtabPage(app);
  const tasto = home.locator('#altro .dash-altro-app[data-id="scaricamenti"]');
  await expect(tasto).toBeAttached({ timeout: 10_000 });
  await spia(app);
  await tasto.evaluate((el) => el.click());
  await nasceCol(app, /^filo:\/\/downloads\//, 'dark', '#1e1d1b');
  await apri(app, 'filo://history/history.html');
  await nasceCol(app, /^filo:\/\/history\//, 'dark', '#1e1d1b');
});

test('tema chiaro: la pagina interna nuova nasce chiara e non passa mai dallo scuro', async ({ app }) => {
  await impostazioni(app, { theme: 'light' });
  await spia(app);
  await apri(app, 'filo://downloads/downloads.html');
  await nasceCol(app, /^filo:\/\/downloads\//, 'light', '#f8f6f0');
});

test('tema scuro: un sito senza sfondo, caricato, è bianco col testo nero leggibile', async ({ app }) => {
  const server = createServer((_q, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body style="margin:0"><div style="height:100vh;font-size:200px;line-height:1">MMMM MMMM</div></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await impostazioni(app, { theme: 'dark' });
    const id = await apri(app, `http://127.0.0.1:${server.address().port}/`);
    const quote = () => app.evaluate(async ({ BrowserWindow }, idScheda) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === idScheda);
      if (t.view.webContents.isLoading()) return null;
      const img = await t.view.webContents.capturePage().catch(() => null);
      if (!img || img.isEmpty()) return null;
      // A piena risoluzione: rimpicciolita, la lettera si sfuma in grigio.
      const b = img.toBitmap();
      let bianchi = 0; let neri = 0; let tutti = 0;
      for (let i = 0; i < b.length; i += 4 * 7) {
        const l = 0.299 * b[i + 2] + 0.587 * b[i + 1] + 0.114 * b[i];
        tutti++;
        if (l > 240) bianchi++; else if (l < 60) neri++;
      }
      return { sfondoBianco: bianchi / tutti > 0.4, testoNero: neri / tutti > 0.05 };
    }, id);
    await expect.poll(quote, { timeout: 15_000 }).toEqual({ sfondoBianco: true, testoNero: true });
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
});
