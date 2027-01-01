// #4296 giro 1: un caricamento interrotto chiudendo la sua scheda non tiene fermo l'aggiornamento per sempre.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const IMP = join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js');
const motivo = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
  return r ? r.codice : 'nessuno';
}, IMP);
test.setTimeout(150_000);

test('r5: chiusa la scheda che mandava un file, l\'aggiornamento può partire', async ({ app, openTab }) => {
  // Un sito che riceve il file pianissimo: l'invio resta a metà finché la scheda è aperta.
  const sito = createServer((q, r) => {
    if (q.method === 'POST') { q.once('data', () => q.pause()); return; }
    r.setHeader('content-type', 'text/html');
    r.end('<title>Carica</title><p>carica</p>');
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${sito.address().port}/`;
    const p = await openTab(url);
    await p.evaluate(() => { fetch('/file', { method: 'POST', body: new Blob([new Uint8Array(30e6)]) }).catch(() => {}); });
    await expect.poll(() => motivo(app)).toBe('caricamento');
    await app.evaluate(({ BrowserWindow }, x) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      t.closeTab(t.tabs.find((s) => s.url === x).id);
    }, url);
    await expect.poll(() => motivo(app), { timeout: 60_000 }).toBe('nessuno');
  } finally { sito.closeAllConnections(); sito.close(); }
});
