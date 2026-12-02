// #1905.2 giro 1, rilievo 2 — Da un file aperto, un capitolo della stessa cartella trascinato sul «+» della fila delle
// schede si apre in una scheda nuova, come un collegamento del web (#2393) e come col Ctrl+clic.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => {
    try { const u = x.view.webContents.getURL() || x.url; return /^file:/.test(u) && u.endsWith(fine); } catch (_) { return false; }
  });
  return t ? t.id : null;
}, fine);
const attiva = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);

async function trascina(shell, url, { x, y }) {
  const s = await shell.context().newCDPSession(shell);
  const data = { items: [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/plain', data: url }], files: [], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

test('r2 un capitolo trascinato dal file aperto sul «+» si apre in una scheda nuova', async ({ app, shell, testServer }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('r2-'), 'libro');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cap1.html'), '<!doctype html><title>Capitolo 1</title><p>uno</p>');
  const file = join(dir, 'indice.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Indice</title><p><a id="c" href="cap1.html">uno</a></p>');
  await home(app);
  const r = await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { parole: `apri ${url}` }), file);
  expect(r.executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(p).toHaveTitle('Indice', { timeout: 10_000 });

  const piu = shell.getByRole('button', { name: 'Nuova scheda' });
  const b = await piu.boundingBox();
  // Lo stesso gesto con un collegamento del web apre la scheda: il trascinamento arriva.
  const web = testServer.html('<!doctype html><title>Web</title><p>w</p>');
  await trascina(shell, web, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .some((t) => t.url === u), web), { timeout: 8000 }).toBe(true);

  await attiva(app, id);
  await trascina(shell, pathToFileURL(join(dir, 'cap1.html')).href, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  let cid = null;
  await expect.poll(async () => (cid = await schedaFile(app, 'cap1.html')), { timeout: 8000, message: 'il capitolo trascinato sul «+» non si è aperto' }).toBeTruthy();
  let cap = null;
  await expect.poll(async () => Boolean(cap = await paginaDellaScheda(app, cid, (x) => x.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(cap).toHaveTitle('Capitolo 1', { timeout: 10_000 });
});
