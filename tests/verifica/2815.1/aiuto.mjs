// Aiuto delle prove del giro di #2815.1: siti locali con un nome, un Filo avviato e lo zoom dato dalla porta della chat.
import { expect, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HOST = ['uno.test', 'due.test'];

export async function prepara() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><title>${req.headers.host}</title><h1>${req.url}</h1><p>testo</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const userData = cartellaTemporanea('filo-2815-1-');
  const app = await electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=${HOST.map((h) => `MAP ${h} 127.0.0.1`).join(', ')}`, '.'],
    cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return {
    app, shell, userData,
    url: (h, p) => `http://${h}:${port}/${p}`,
    chiudiSiti: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

export const percentuale = (app, url) => app.evaluate(({ webContents }, u) => {
  for (const wc of webContents.getAllWebContents()) {
    let q = '';
    try { q = wc.getURL(); } catch (_) {}
    if (q === u && !wc.isLoading()) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, url);

export async function apri({ app, shell }, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.url)), { timeout: 20_000 }).toContain(url);
}

export async function zoom({ app }, url, perc) {
  await app.evaluate(({ BrowserWindow }, [u, x]) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.applicaZoom({ percentuale: x }, tm.tabs.find((t) => t.view && t.view.webContents.getURL() === u)).then(() => true);
  }, [url, perc]);
  await expect.poll(() => percentuale(app, url)).toBe(perc);
}
