// Esplorazione del giro 1 di #2815.1: stampa cosa succede, porta per porta.
import { test, expect, chiudiApp, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HOST = ['uno.test', 'm.uno.test', 'due.test', 'tre.test', 'quattro.test', 'cinque.test'];

async function siti() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><title>${req.headers.host}</title><h1>${req.url}</h1><p>testo</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { url: (h, p) => `http://${h}:${port}/${p}`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}
async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=${HOST.map((h) => `MAP ${h} 127.0.0.1`).join(', ')}`, '.'],
    cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return { app, shell };
}
const perc = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let q = ''; try { q = wc.getURL(); } catch (_) {}
    if (q === u && !wc.isLoading()) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);
const visitate = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.url));
async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => visitate(app), { timeout: 20_000 }).toContain(url);
}
async function zoom(app, url, p) {
  await app.evaluate(({ BrowserWindow }, [u, x]) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.applicaZoom({ percentuale: x }, tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u)).then(() => true);
  }, [url, p]);
  await expect.poll(() => perc(app, url)).toBe(p);
}
const mem = (app) => app.evaluate(() => { const n = globalThis.SN_ZOOM_PER_SITO.normale; return Object.fromEntries(n.ospiti().map((o) => [o, n.livello(o)])); });
const disco = (d) => JSON.parse(readFileSync(join(d, 'storage.json'), 'utf8')).filo_zoom_siti;
const cancellaSito = (app, sito, conf = true) => app.evaluate(async (_e, [s, c]) => {
  const fai = (o) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', sito: s }, { ...o, richiesta: `cancella le pagine di ${s}` });
  const prima = await fai({});
  return c ? fai({ confirmed: true }) : prima;
}, [sito, conf]);
const log = (...a) => console.log('ESPLORA', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));

test('esplora', async () => {
  test.setTimeout(400_000);
  const rete = await siti(); const u = rete.url;
  const userData = cartellaTemporanea('filo-2815-espl-');
  let { app, shell } = await avvia(userData);
  try {
    await apri(app, shell, u('uno.test', 'a'));
    await zoom(app, u('uno.test', 'a'), 150);
    await apri(app, shell, u('m.uno.test', 'a'));
    await zoom(app, u('m.uno.test', 'a'), 125);
    await apri(app, shell, u('due.test', 'a'));
    await zoom(app, u('due.test', 'a'), 80);
    await apri(app, shell, u('tre.test', 'a'));
    await zoom(app, u('tre.test', 'a'), 175);
    await apri(app, shell, u('quattro.test', 'a'));
    await zoom(app, u('quattro.test', 'a'), 175);
    log('memoria', await mem(app));

    // riga dello zoom nella home, poi chiudo la scheda, cancello, riapro
    const casa = async () => app.evaluate(async () => (await globalThis.SN_REGISTRO_CAMBI.lista()).filter((e) => e.tipo === 'zoom').map((e) => [e.id, e.cambi]));
    log('cambi prima', await casa());
    await app.evaluate(({ BrowserWindow }, x) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.closeTab(tm.tabs.find((t) => t.url === x).id); }, u('uno.test', 'a'));
    log('cancella uno', await cancellaSito(app, 'uno.test'));
    log('memoria dopo cancella uno (sottodominio compreso)', await mem(app), 'm.uno scheda', await perc(app, u('m.uno.test', 'a')));
    log('cambi dopo', await casa());
    const filoTxt = readFileSync(join(userData, 'filo', 'eventi.jsonl'), 'utf8').split('\n').filter((r) => r.includes('uno.test')).map((r) => r.slice(0, 260));
    log('righe del filo con uno.test', filoTxt);
    const coda = await app.evaluate(async () => (await globalThis.SN_CODA_FILO.pezzo({})).elementi.filter((e) => JSON.stringify(e).includes('uno.test')));
    log('home: elementi con uno.test', JSON.stringify(coda).slice(0, 900));
    const rid = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa());
    await new Promise((r) => setTimeout(r, 2500));
    log('riaperta', rid, 'zoom uno', await perc(app, u('uno.test', 'a')), 'memoria', await mem(app), 'pagine', (await visitate(app)).filter((x) => x.includes('uno.test')));
    // zoom rifatto con zero pagine
    if (await perc(app, u('m.uno.test', 'a')) != null) {
      await zoom(app, u('m.uno.test', 'a'), 110);
      log('zoom rifatto senza cronologia', await mem(app));
      log('cancella a parole con zero pagine: conferma', await cancellaSito(app, 'm.uno.test', false));
      log('  ed eseguita', await cancellaSito(app, 'm.uno.test', true), await mem(app));
    }
    // annullo della riga
    const c = (await casa()).find((e) => e[1][0].chiave === 'zoom:uno.test');
    if (c) log('annulla riga', await app.evaluate((_e, id) => globalThis.SN_REGISTRO_CAMBI.annulla(id), c[0]), await mem(app));
    // import con cancellazione
    log('import cancellazione', await app.evaluate(async () => {
      const E = globalThis.SN_FILO_EVENTI; const F = globalThis.SN_IL_FILO;
      const riga = JSON.stringify({ v: 1, id: `x-${Date.now()}`, ts: new Date().toISOString(), dispositivo: 'altro', autore: 'utente', tipo: E.TIPI.CANCELLAZIONE, pagine: { da: null, a: null, sito: 'tre.test' } });
      const r = await F.importa(`${riga}\n`);
      return [r, (await F.pagine()).filter((p) => p.url.includes('tre.test')).length];
    }), await mem(app));
    // togli dalla ricerca
    log('togliIndirizzo due', await app.evaluate((_e, x) => globalThis.SN_CODA_FILO.togliIndirizzo(x), u('due.test', 'a')), await mem(app), await perc(app, u('due.test', 'a')));
    // tasti veri e chiusura immediata
    await apri(app, shell, u('cinque.test', 'a'));
    const pg = app.windows().find((w) => w.url() === u('cinque.test', 'a'));
    await pg.bringToFront(); await pg.locator('body').click();
    await pg.keyboard.press('Control+='); await pg.keyboard.press('Control+='); await pg.keyboard.press('Control+=');
    await expect.poll(() => perc(app, u('cinque.test', 'a'))).toBeGreaterThan(120);
  } finally { await chiudiApp(app); }
  log('disco', disco(userData));
  ({ app, shell } = await avvia(userData));
  try {
    await expect.poll(() => perc(app, u('cinque.test', 'a')), { timeout: 20_000 }).not.toBeNull();
    await new Promise((r) => setTimeout(r, 1500));
    log('sessione ripresa: cinque', await perc(app, u('cinque.test', 'a')), 'quattro', await perc(app, u('quattro.test', 'a')));
    // tutto
    log('cancella tutto', await app.evaluate(() => globalThis.SN_IL_FILO.cancellaPeriodo({ da: null, a: null })), await mem(app), await perc(app, u('cinque.test', 'a')));
  } finally { await chiudiApp(app); }
  log('disco finale', disco(userData), readFileSync(join(userData, 'storage.json'), 'utf8').includes('cinque.test'));
  await rete.chiudi();
  rmSync(userData, { recursive: true, force: true });
});
