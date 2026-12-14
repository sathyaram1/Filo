// Verifica #3179, giro 1: una pagina interna aperta in una scheda nuova non mostra mai un fotogramma del colore
// sbagliato (bianco o chiaro col tema scuro, scuro col tema chiaro), coi passi dell'utente e coi temi incrociati.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage } from '../../helpers/copione.mjs';

const impostazioni = (app, p) => app.evaluate((_e, x) => globalThis.__filoHandlers.applySettingsUpdate(x), p);
const temaDiSistema = (app, fonte) => app.evaluate(({ nativeTheme }, f) => { nativeTheme.themeSource = f; return nativeTheme.shouldUseDarkColors; }, fonte);

// Da adesso ogni webContents nuovo viene catturato a raffica per 4 s: per ogni fotogramma la quota di pixel chiari e scuri.
const registra = (app) => app.evaluate(({ app: eapp }) => {
  globalThis.__fot = [];
  globalThis.__fotUrl = {};
  if (globalThis.__fotAttivo) return;
  globalThis.__fotAttivo = true;
  eapp.on('web-contents-created', (_e, wc) => {
    const t0 = Date.now();
    const id = wc.id;
    wc.on('did-navigate', (_ev, u) => { globalThis.__fotUrl[id] = u; });
    (async () => {
      while (!wc.isDestroyed() && Date.now() - t0 < 4000) {
        let img = null;
        try { img = await wc.capturePage(); } catch (_) {}
        if (!img || img.isEmpty()) { await new Promise((r) => setTimeout(r, 5)); continue; }
        const b = img.resize({ width: 20, height: 20 }).toBitmap();
        let chiari = 0; let scuri = 0;
        for (let i = 0; i < b.length; i += 4) {
          const l = 0.299 * b[i + 2] + 0.587 * b[i + 1] + 0.114 * b[i];
          if (l > 200) chiari++; else if (l < 80) scuri++;
        }
        globalThis.__fot.push({ id, t: Date.now() - t0, chiari: chiari / 400, scuri: scuri / 400 });
      }
    })();
  });
});

const fotogrammi = (app, re) => app.evaluate((_e, src) => {
  const r = new RegExp(src);
  return globalThis.__fot.filter((f) => r.test(globalThis.__fotUrl[f.id] || ''));
}, re.source);

const apri = (app, url) => app.evaluate(({ BrowserWindow }, u) =>
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.openTab(u), url);

test('tema scuro col sistema chiaro: Download cliccato dalla home non ha mai un fotogramma chiaro', async ({ app }) => {
  expect(await temaDiSistema(app, 'light')).toBe(false);
  await impostazioni(app, { theme: 'dark' });
  const home = await newtabPage(app);
  const tasto = home.locator('#altro .dash-altro-app[data-id="scaricamenti"]');
  await expect(tasto).toBeAttached({ timeout: 10_000 });
  await registra(app);
  await tasto.evaluate((el) => el.click());
  await new Promise((r) => setTimeout(r, 4500));
  const f = await fotogrammi(app, /^filo:\/\/downloads\//);
  expect(f.length, 'la scheda dei download non è stata catturata').toBeGreaterThan(3);
  expect(f.filter((x) => x.chiari > 0.3), JSON.stringify(f.slice(0, 8))).toEqual([]);
  expect(f[f.length - 1].scuri).toBeGreaterThan(0.5);

  await registra(app);
  await apri(app, 'filo://history/history.html');
  await new Promise((r) => setTimeout(r, 4500));
  const g = await fotogrammi(app, /^filo:\/\/history\//);
  expect(g.length).toBeGreaterThan(3);
  expect(g.filter((x) => x.chiari > 0.3), JSON.stringify(g.slice(0, 8))).toEqual([]);
});

test('tema chiaro partendo dal sistema scuro: la pagina interna nuova non ha mai un fotogramma scuro', async ({ app }) => {
  expect(await temaDiSistema(app, 'dark')).toBe(true);
  await impostazioni(app, { theme: 'light' });
  await registra(app);
  await apri(app, 'filo://downloads/downloads.html');
  await new Promise((r) => setTimeout(r, 4500));
  const f = await fotogrammi(app, /^filo:\/\/downloads\//);
  expect(f.length).toBeGreaterThan(3);
  expect(f.filter((x) => x.scuri > 0.3), JSON.stringify(f.slice(0, 8))).toEqual([]);
  expect(f[f.length - 1].chiari).toBeGreaterThan(0.5);
});

test('tema «come il sistema»: col sistema scuro nasce scura, e la vista segue il sistema quando cambia', async ({ app }) => {
  // «Come il sistema» rimette la fonte del tema nativo a «system»: il sistema scuro si simula dopo.
  await impostazioni(app, { theme: 'system' });
  expect(await temaDiSistema(app, 'dark')).toBe(true);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).getBackgroundColor().toLowerCase().slice(0, 7))).toBe('#1e1d1b');
  await registra(app);
  const id = await apri(app, 'filo://downloads/downloads.html');
  await new Promise((r) => setTimeout(r, 4500));
  const f = await fotogrammi(app, /^filo:\/\/downloads\//);
  expect(f.length).toBeGreaterThan(3);
  expect(f.filter((x) => x.chiari > 0.3), JSON.stringify(f.slice(0, 8))).toEqual([]);
  await temaDiSistema(app, 'light');
  const colori = () => app.evaluate(({ BrowserWindow }, idScheda) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return { vista: w._filoTabs.tabs.find((t) => t.id === idScheda).view._filoSfondo, finestra: w.getBackgroundColor().toLowerCase().slice(0, 7) };
  }, id);
  await expect.poll(colori, { timeout: 5000 }).toEqual({ vista: '#f8f6f0', finestra: '#f8f6f0' });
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
