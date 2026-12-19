// #2871 giro 1 — verifica: file dati a Filo dal sistema (doppio clic) con nomi insoliti, risorse accanto, altri tipi,
// più file di fila, e l'avvio a freddo con schede da riaprire.

import { test, expect, aspettaFinestra, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x._filoTabs && !x._filoIncognito);
  if (!w) return { tutte: [], davanti: null };
  const url = (t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } };
  const d = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId);
  return { tutte: w._filoTabs.tabs.map(url), davanti: d ? url(d) : null };
});
const secondaApertura = (app, percorsi) => app.evaluate(({ app: a }, pp) => {
  for (const p of pp) a.emit('second-instance', {}, ['electron', '.', p], process.cwd());
}, percorsi);

test('una pagina salvata col nome insolito si apre con stili e immagini accanto', async ({ app }) => {
  const dir = cartellaTemporanea('filo-v2871-');
  mkdirSync(join(dir, 'Pagina salvata_files'));
  writeFileSync(join(dir, 'Pagina salvata_files', 'stile.css'), 'h1 { color: rgb(200, 10, 20); }');
  writeFileSync(join(dir, 'Pagina salvata_files', 'punto.png'), PNG);
  const file = join(dir, 'Prova #2 & 50% è.html');
  writeFileSync(file, '<!doctype html><title>Salvata</title><link rel="stylesheet" href="Pagina salvata_files/stile.css">'
    + '<h1 id="t">Salvata</h1><img id="i" src="Pagina salvata_files/punto.png">');
  await home(app);
  await secondaApertura(app, [file]);
  const href = pathToFileURL(file).href;
  const page = await aspettaFinestra(app, (w) => w.url() === href, 'la pagina dal nome insolito non si è aperta');
  await expect(page.locator('#t')).toHaveText('Salvata');
  await expect.poll(() => page.locator('#t').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(200, 10, 20)');
  await expect.poll(() => page.locator('#i').evaluate((e) => e.naturalWidth)).toBe(1);
  await page.screenshot({ path: 'tests/.shots/v2871-nome-insolito.png' }).catch(() => {});
});

test('PDF, SVG e immagine dati dal sistema vanno ognuno in una scheda', async ({ app }) => {
  const dir = cartellaTemporanea('filo-v2871-');
  const pdf = join(dir, 'Fattura.pdf'); writeFileSync(pdf, PDF);
  const svg = join(dir, 'logo.svg'); writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  const png = join(dir, 'FOTO.PNG'); writeFileSync(png, PNG);
  await home(app);
  await secondaApertura(app, [pdf, svg, png]);
  const attesi = [pdf, svg, png].map((p) => pathToFileURL(p).href);
  await expect.poll(async () => { const s = (await schede(app)).tutte; return attesi.filter((h) => s.includes(h)).length; }, { timeout: 20_000 }).toBe(3);
});

test('tre pagine aperte di fila (selezione multipla in Esplora file) danno tre schede, una per file', async ({ app }) => {
  const dir = cartellaTemporanea('filo-v2871-');
  const ff = ['a', 'b', 'c'].map((n) => { const p = join(dir, `${n}.html`); writeFileSync(p, `<title>${n}</title><p id="t">${n}</p>`); return p; });
  await home(app);
  const prima = (await schede(app)).tutte.length;
  await secondaApertura(app, ff);
  const attesi = ff.map((p) => pathToFileURL(p).href);
  await expect.poll(async () => { const s = (await schede(app)).tutte; return attesi.map((h) => s.filter((u) => u === h).length); }, { timeout: 20_000 }).toEqual([1, 1, 1]);
  expect((await schede(app)).tutte.length).toBe(prima + 3);
});

test('a Filo chiuso con schede da riaprire, il file del doppio clic resta quello davanti', async () => {
  const dir = cartellaTemporanea('filo-v2871-');
  const dati = join(dir, 'dati');
  const a = join(dir, 'prima.html'); writeFileSync(a, '<title>Prima</title><p id="t">Prima</p>');
  const b = join(dir, 'seconda.html'); writeFileSync(b, '<title>Seconda</title><p id="t">Seconda</p>');
  const lancia = (file) => electron.launch({
    args: [...argomentiScala, '.', file], cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: dati, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  let app = await lancia(a);
  try {
    await aspettaFinestra(app, (w) => w.url() === pathToFileURL(a).href, 'la prima pagina non si è aperta');
    await expect.poll(async () => (await schede(app)).davanti).toBe(pathToFileURL(a).href);
  } finally { await chiudiApp(app); }
  app = await lancia(b);
  try {
    const hb = pathToFileURL(b).href;
    await aspettaFinestra(app, (w) => w.url() === hb, 'la seconda pagina non si è aperta');
    // Le schede riaperte arrivano dopo: si guarda un po' più a lungo che la pagina chiesta resti davanti.
    await expect.poll(async () => (await schede(app)).davanti, { timeout: 10_000 }).toBe(hb);
    await new Promise((r) => setTimeout(r, 3000));
    expect((await schede(app)).davanti).toBe(hb);
  } finally { await chiudiApp(app); }
});
