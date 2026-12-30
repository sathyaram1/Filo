// #2815.1 — LO ZOOM DI UN SITO RESTA DOPO AVER CHIUSO FILO, E SE NE VA CON LA SUA CRONOLOGIA.
// Tre avvii sulla stessa cartella dei dati: quello che si guarda è la dimensione a cui l'utente ritrova le pagine.
// Senza il lavoro: al secondo avvio ogni sito torna al 100%.

import { test, expect, chiudiApp, argomentiScala, aspettaFinestra } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOST = ['uno.test', 'due.test', 'tre.test', 'segreto.test'];

async function siti() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><title>${req.headers.host}</title><h1>${req.url}</h1><p>testo da leggere ingrandito</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    url: (host, p) => `http://${host}:${port}/${p}`,
    chiudi: async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=${HOST.map((h) => `MAP ${h} 127.0.0.1`).join(', ')}`, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return { app, shell };
}

const percentualeSu = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === u && !wc.isLoading()) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);
const visitate = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.url));

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => visitate(app), { timeout: 20_000 }).toContain(url);
}
// La porta della chat, la stessa dei tasti.
async function zoom(app, url, percentuale, { incognito = false } = {}) {
  await app.evaluate(({ BrowserWindow }, [u, p, inc]) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !!w._filoIncognito === inc)._filoTabs;
    return tm.applicaZoom({ percentuale: p }, tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u)).then(() => true);
  }, [url, percentuale, incognito]);
  await expect.poll(() => percentualeSu(app, url)).toBe(percentuale);
}
// Quello che resta scritto sul computer dopo la chiusura.
const sulDisco = (userData) => Object.keys(JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8')).filo_zoom_siti || {}).sort();

test('lo zoom di un sito si ritrova dopo la chiusura, e cancellare la sua cronologia lo toglie', async () => {
  test.setTimeout(240_000);
  const rete = await siti();
  const userData = cartellaTemporanea('filo-2815-zoom-');
  const u = rete.url;
  let { app, shell } = await avvia(userData);
  try {
    await apri(app, shell, u('uno.test', 'a'));
    await zoom(app, u('uno.test', 'a'), 125);
    await apri(app, shell, u('due.test', 'a'));
    await zoom(app, u('due.test', 'a'), 150);
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)), { timeout: 10_000 }).toBe(true);
    const inc = u('segreto.test', 'a');
    await app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(x, { activate: true }); }, inc);
    await expect.poll(() => percentualeSu(app, inc), { timeout: 10_000 }).toBe(100);
    await zoom(app, inc, 200, { incognito: true });
  } finally { await chiudiApp(app); }
  expect(sulDisco(userData), 'mai i siti dell\'incognito').toEqual(['due.test', 'uno.test']);
  expect(readFileSync(join(userData, 'storage.json'), 'utf8')).not.toContain('segreto.test');

  ({ app, shell } = await avvia(userData));
  try {
    await apri(app, shell, u('uno.test', 'b'));
    await expect.poll(() => percentualeSu(app, u('uno.test', 'b')), { timeout: 10_000 }).toBe(125);
    await apri(app, shell, u('due.test', 'b'));
    await expect.poll(() => percentualeSu(app, u('due.test', 'b')), { timeout: 10_000 }).toBe(150);

    // Una pagina sola tolta: il sito ha ancora cronologia, e lo zoom resta.
    await app.evaluate(async (_e, x) => {
      const p = (await globalThis.SN_IL_FILO.pagine()).find((y) => y.url === x);
      return globalThis.SN_CODA_FILO.togliPagine([p.id]);
    }, u('uno.test', 'a'));
    await apri(app, shell, u('uno.test', 'c'));
    await expect.poll(() => percentualeSu(app, u('uno.test', 'c')), { timeout: 10_000 }).toBe(125);

    // «cancella le pagine di uno.test», dopo l'OK: anche la scheda aperta torna al 100%.
    const cancella = (opz) => app.evaluate((_e, o) => globalThis.SN_EXECUTE_FILO_ACTION(
      { type: 'CANCELLA_PAGINE', sito: 'uno.test' }, { ...o, richiesta: 'cancella le pagine di uno.test' }), opz);
    expect((await cancella({})).describe).toContain('uno.test');
    expect(await percentualeSu(app, u('uno.test', 'c')), 'prima dell\'OK non cambia niente').toBe(125);
    const fatta = await cancella({ confirmed: true });
    expect(fatta.executed, JSON.stringify(fatta)).toBe(true);
    await expect.poll(() => percentualeSu(app, u('uno.test', 'c')), { timeout: 5_000 }).toBe(100);
    await apri(app, shell, u('uno.test', 'd'));
    await expect.poll(() => percentualeSu(app, u('uno.test', 'd')), { timeout: 10_000 }).toBe(100);
    expect(await percentualeSu(app, u('due.test', 'b'))).toBe(150);

    // Un altro sito in mezzo: due ritocchi di fila dello stesso, tornati al 100%, non lasciano una riga da annullare.
    await apri(app, shell, u('tre.test', 'a'));
    await zoom(app, u('tre.test', 'a'), 110);
    await zoom(app, u('due.test', 'b'), 100);
  } finally { await chiudiApp(app); }
  expect(sulDisco(userData), 'né il sito cancellato né quello riportato al 100%').toEqual(['tre.test']);

  ({ app, shell } = await avvia(userData));
  try {
    await apri(app, shell, u('uno.test', 'e'));
    await apri(app, shell, u('due.test', 'e'));
    await expect.poll(() => percentualeSu(app, u('uno.test', 'e')), { timeout: 10_000 }).toBe(100);
    await expect.poll(() => percentualeSu(app, u('due.test', 'e')), { timeout: 10_000 }).toBe(100);
    // Chiuse le schede del sito, l'«annulla» sulla riga di ieri rimette il 150%.
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      for (const t of [...tm.tabs]) if (/due\.test/.test(t.url)) tm.closeTab(t.id);
    });
    const r = await app.evaluate(async () => {
      const e = (await globalThis.SN_REGISTRO_CAMBI.lista()).filter((x) => x.tipo === 'zoom' && x.cambi[0].chiave === 'zoom:due.test').pop();
      return { cambi: e.cambi, esito: await globalThis.SN_REGISTRO_CAMBI.annulla(e.id) };
    });
    expect(r.cambi[0], JSON.stringify(r)).toMatchObject({ prima: 150, dopo: 100 });
    await apri(app, shell, u('due.test', 'f'));
    await expect.poll(() => percentualeSu(app, u('due.test', 'f')), { timeout: 10_000 }).toBe(150);
  } finally {
    await chiudiApp(app);
    await rete.chiudi();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un backup riporta lo zoom dei siti, ma non quello di un sito cancellato dalla cronologia', async () => {
  test.setTimeout(180_000);
  const rete = await siti();
  const userData = cartellaTemporanea('filo-2815-backup-');
  const zip = join(userData, 'backup.zip');
  const u = rete.url;
  const { app, shell } = await avvia(userData);
  try {
    await apri(app, shell, u('uno.test', 'a'));
    await zoom(app, u('uno.test', 'a'), 125);
    await apri(app, shell, u('due.test', 'a'));
    await zoom(app, u('due.test', 'a'), 150);
    await app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    }, zip);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), 'filo://security/security.html');
    const sec = await aspettaFinestra(app, (w) => w.url().startsWith('filo://security/'), 'la pagina Sicurezza non si è aperta');
    await sec.waitForLoadState('domcontentloaded');
    await sec.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip), { timeout: 15_000 }).toBe(true);

    await app.evaluate(async () => globalThis.SN_IL_FILO.cancellaPagine({ da: null, a: null, sito: 'uno.test' }));
    await zoom(app, u('due.test', 'a'), 100);
    await sec.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(sec), { timeout: 15_000 }).toBeTruthy();
    await clickConfirm(sec, 'ok');
    await expect(sec.locator('#sec-import-hint')).toHaveText('Dati importati', { timeout: 20_000 });

    // La scheda già aperta lo segue subito, senza aspettare il primo collegamento.
    await expect.poll(() => percentualeSu(app, u('due.test', 'a')), { timeout: 5_000 }).toBe(150);
    await apri(app, shell, u('uno.test', 'b'));
    await expect.poll(() => percentualeSu(app, u('uno.test', 'b')), { timeout: 10_000 }).toBe(100);
  } finally {
    await chiudiApp(app);
    await rete.chiudi();
  }
  expect(sulDisco(userData)).toEqual(['due.test']);
  rmSync(userData, { recursive: true, force: true });
});
