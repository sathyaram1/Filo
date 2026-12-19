// #2220, #3082 — le copie del tasto destro arrivano negli appunti anche col menu nello strato, dove la pagina non ha il
// fuoco: il testo con la sua formattazione (#1434.2) e l'immagine li scrive il main, la pagina solo se il main dice no.

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo, statoDi } from './helpers/riquadri.mjs';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
const SITO = (img) => `<!doctype html><html><head><title>Appunti</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif">
  <p id="testo">Un pezzo <b>in grassetto</b> e uno normale.</p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un quadratino">
  </body></html>`;

async function apri(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, SITO(testServer.asset(PNG, 'image/png')));
  await page.waitForFunction(() => document.getElementById('foto').complete);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  return page;
}

const avviso = (app, page, testo) =>
  expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.testo || '', { timeout: 8000 }).toContain(testo);

// Il contenuto degli appunti per tipo, letto dal main: quello che trova chi incolla in un altro programma.
const negliAppunti = (app, tipo) => app.evaluate(async ({ clipboard }, t) => {
  if (!(await clipboard.has(t))) return null;
  for (const voce of await clipboard.read()) {
    if (!voce.types.includes(t)) continue;
    const blob = await voce.getType(t);
    return t.startsWith('image/') ? Buffer.from(await blob.arrayBuffer()).length : await blob.text();
  }
  return null;
}, tipo);

test('«Copia immagine» dal tasto destro mette l\'immagine negli appunti (#3082)', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#foto').click({ button: 'right' });
  const copia = menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]');
  await expect(copia).toHaveAttribute('aria-label', 'Copia immagine');
  await copia.click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.has('image/png')), { timeout: 15_000 }).toBe(true);
  expect(await negliAppunti(app, 'image/png')).toBeGreaterThan(0);
  await avviso(app, page, 'Copiato');
});

test('«Copia» di una selezione col grassetto porta negli appunti anche la formattazione (#2220)', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  const menu = menuDi(page);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('testo'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const t = await page.locator('#testo').boundingBox();
  await page.mouse.click(t.x + 30, t.y + t.height / 2, { button: 'right' });
  await menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]').click();
  await expect.poll(() => negliAppunti(app, 'text/plain'), { timeout: 15_000 }).toBe('Un pezzo in grassetto e uno normale.');
  expect(await negliAppunti(app, 'text/html')).toMatch(/<b>in grassetto<\/b>/);
  await avviso(app, page, 'Copiato');
});

// La strada del main da sola: è quella che regge quando la pagina non ha il fuoco (#1343), e non deve dire no.
test('il main scrive testo con formattazione e immagine senza passare dalla pagina', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  const r = await nelMondoDiFilo(app, page, () => chrome.runtime.sendMessage({
    type: 'copy_text_to_clipboard', text: 'riga 🙂', html: '<i>riga</i> 🙂',
  }));
  expect(r).toEqual({ ok: true });
  expect(await negliAppunti(app, 'text/plain')).toBe('riga 🙂');
  expect(await negliAppunti(app, 'text/html')).toContain('<i>riga</i>');

  const dataUrl = `data:image/png;base64,${PNG.toString('base64')}`;
  const ri = await nelMondoDiFilo(app, page, (d) => chrome.runtime.sendMessage({ type: 'copy_image_to_clipboard', dataUrl: d }), dataUrl);
  expect(ri).toEqual({ ok: true });
  expect(await negliAppunti(app, 'image/png')).toBeGreaterThan(0);
});
