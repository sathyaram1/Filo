// #1905.2 giro 1 — prove di chi verifica: collegamenti fra file in una scheda nuova, percorsi fra virgolette.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const FOTO = join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'c2pa-ufficiale-ai.png');
const tm = 'BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs';
const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => {
    try { const u = x.view.webContents.getURL() || x.url; return /^file:/.test(u) && u.split('#')[0].endsWith(fine); } catch (_) { return false; }
  });
  return t ? t.id : null;
}, fine);
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
  .map((t) => String(t.url || '')));
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const attiva = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
void tm;

function prepara() {
  const dir = join(cartellaTemporanea('verifica-'), 'Libro di Mario');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  copyFileSync(FOTO, join(dir, 'foto.png'));
  const cap = (nome, titolo) => writeFileSync(join(dir, 'capitoli', nome), `<!doctype html><meta charset="utf-8"><title>${titolo}</title>
    <img id="i" src="../foto.png" width="40"><p><a id="avanti" href="cap%20due.html">avanti</a></p><h2 id="sez">sez</h2>`);
  cap('capitolo uno è.html', 'Uno');
  cap('cap due.html', 'Due');
  cap('tre.html', 'Tre');
  cap('quattro.html', 'Quattro');
  writeFileSync(join(dir, 'lettera.docx'), 'PK finto');
  writeFileSync(join(dir, 'riquadro.html'), `<!doctype html><meta charset="utf-8"><title>Riquadro</title>
    <a id="r" href="capitoli/quattro.html" target="_blank">quattro</a>`);
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Indice</title></head>
    <body style="font:16px sans-serif;margin:24px">
    <p><a id="accenti" href="capitoli/capitolo%20uno%20%C3%A8.html#sez" target="_blank">uno</a></p>
    <p><a id="shift" href="capitoli/tre.html">tre</a></p>
    <p><a id="doc" href="lettera.docx">lettera</a></p>
    <iframe src="riquadro.html" width="300" height="60"></iframe>
    </body></html>`);
  return { dir, file: join(dir, 'indice.html') };
}

async function apriIndice(app, file) {
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(p).toHaveTitle('Indice', { timeout: 10_000 });
  return { id, p };
}

async function capitolo(app, fine, titolo) {
  let cid = null;
  await expect.poll(async () => (cid = await schedaFile(app, fine)), { timeout: 10_000, message: `${fine} non si è aperto` }).toBeTruthy();
  let cap = null;
  await expect.poll(async () => Boolean(cap = await paginaDellaScheda(app, cid, (x) => x.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(cap).toHaveTitle(titolo, { timeout: 10_000 });
  await expect.poll(() => cap.evaluate(() => document.getElementById('i').naturalWidth)).toBeGreaterThan(0);
  return { cid, cap };
}

test('esplora: nomi con spazi e accenti, Maiusc+clic, catena da scheda nuova, riquadro, Word', async ({ app, avvisi }) => {
  test.setTimeout(120_000);
  const { file } = prepara();
  await home(app);
  const { id, p } = await apriIndice(app, file);
  const tasto = process.platform === 'darwin' ? 'Meta' : 'Control';

  await p.locator('#accenti').click();
  const uno = await capitolo(app, encodeURIComponent('capitolo uno è.html'), 'Uno');

  // Dalla scheda nuova, ancora un Ctrl+clic.
  await attiva(app, uno.cid);
  await uno.cap.locator('#avanti').click({ modifiers: [tasto] });
  await capitolo(app, 'cap%20due.html', 'Due');

  await attiva(app, id);
  await p.locator('#shift').click({ modifiers: ['Shift'] });
  await capitolo(app, 'tre.html', 'Tre');

  const v = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  const bloccati = v ? await v.locator('.shell-notif.show', { hasText: /bloccat/ }).allTextContents() : [];
  console.log('avvisi bloccati:', bloccati);

  await attiva(app, id);
  await p.locator('#doc').click({ modifiers: [tasto] });
  await new Promise((ok) => setTimeout(ok, 1500));
  const v2 = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  console.log('dopo docx:', v2 ? await v2.locator('.shell-notif.show').allTextContents() : [], await schede(app));
  void avvisi;
});

test.only('esplora: Ctrl+clic su un Word e trascinamento sulla barra delle schede', async ({ app }) => {
  test.setTimeout(90_000);
  const { file } = prepara();
  const shellP = await home(app);
  void shellP;
  const { id, p } = await apriIndice(app, file);
  const tasto = process.platform === 'darwin' ? 'Meta' : 'Control';
  await p.locator('#doc').click({ modifiers: [tasto] });
  await new Promise((ok) => setTimeout(ok, 2000));
  const v2 = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  console.log('dopo docx ctrl:', v2 ? await v2.locator('.shell-notif.show').allTextContents() : [], await schede(app));
  await attiva(app, id);
  await p.locator('#doc').click({ noWaitAfter: true });
  await new Promise((ok) => setTimeout(ok, 4000));
  console.log('url indice dopo clic:', p.url());
  const v3 = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
  console.log('dopo docx clic:', v3 ? await v3.locator('.shell-notif.show').allTextContents() : [], await schede(app));
  const scaricati = await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return Object.keys(t).filter((k) => /download|scaric/i.test(k));
  });
  console.log('chiavi', scaricati);
});

test('esplora: la scheda riaperta con Ctrl+Shift+T e la copia seguono ancora i collegamenti in una scheda nuova', async ({ app }) => {
  test.setTimeout(90_000);
  const { file } = prepara();
  await home(app);
  const { id } = await apriIndice(app, file);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), id);
  await expect.poll(async () => schedaFile(app, 'indice.html')).toBeNull();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa());
  const { p } = await apriIndice2(app);
  await p.locator('#shift').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
  await capitolo(app, 'tre.html', 'Tre');
});

async function apriIndice2(app) {
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(p).toHaveTitle('Indice', { timeout: 10_000 });
  return { id, p };
}

test('esplora: percorsi fra virgolette di ogni forma', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir } = prepara();
  await home(app);
  const f = join(dir, 'capitoli', 'tre.html');
  const forme = [`«${f}»`, `" ${f} "`, `"${pathToFileURL(f).href}"`, `"${f}`, `"${join(dir, 'capitoli', 'Tre.HTML')}"`, `"${join(dir, 'capitoli', 'capitolo uno e.html')}"`];
  for (const s of forme) {
    const r = await execAction(app, { type: 'NAVIGA', url: s }, { parole: `aprimi ${s}` });
    console.log(JSON.stringify(s), '→', JSON.stringify({ executed: r.executed, needsConfirm: r.needsConfirm, output: r.output }));
  }
  console.log(await schede(app));
});
